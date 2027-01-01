import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { adminDb } from "@/tests/support/admin-db";
import { TestFamilies, type Role } from "@/tests/support/family";
import { recipeInput } from "@/tests/support/recipe";
import type { HumanActor } from "./actor";
import { deleteRecipe, getRecipe, registerRecipe, searchRecipes, updateRecipe } from "./recipes";

const families = new TestFamilies();
let sho: HumanActor;

async function person(role: Role = "owner"): Promise<HumanActor> {
  return { kind: "human", ...(await families.createFamily(role)) };
}

const recipesOf = ({ householdId }: HumanActor) =>
  adminDb`select * from public.recipes where household_id = ${householdId}`;

beforeEach(async () => {
  sho = await person();
});
afterAll(() => families.removeAll());

describe("レシピを登録する", () => {
  it("材料と手順を、書いた順のまま残す", async () => {
    const { id } = await registerRecipe(sho, recipeInput());
    expect(await getRecipe(sho, id)).toEqual({
      id,
      title: "豚の生姜焼き",
      dish_role: "main",
      servings: 2,
      minutes: 25,
      tags: ["肉"],
      source_url: "https://example.com/shogayaki",
      registered_via: "screen",
      ingredients: [
        { name: "豚ロース薄切り", quantity: 250, unit: "g", raw_text: "250g" },
        { name: "玉ねぎ", quantity: 0.5, unit: "個", raw_text: "1/2個" },
        { name: "塩", quantity: null, unit: null, raw_text: "少々" },
      ],
      steps: ["しょうがをすりおろし、調味料と混ぜる。", "豚肉と玉ねぎを炒める。"],
    });
  });

  it("省ける項目は、なくても登録できる", async () => {
    const { id } = await registerRecipe(sho, {
      title: "冷ややっこ",
      dish_role: "side",
      servings: 1,
      ingredients: [],
      steps: [],
    });
    expect(await getRecipe(sho, id)).toMatchObject({
      minutes: null,
      tags: [],
      source_url: null,
      ingredients: [],
      steps: [],
    });
  });

  it("誰が登録したかを残し、同じタグの重なりは1つにする", async () => {
    await registerRecipe(sho, recipeInput({ tags: ["肉", "作り置き", "肉"] }));
    expect(await recipesOf(sho)).toMatchObject([
      { created_by: sho.userId, tags: ["肉", "作り置き"] },
    ]);
  });

  it("利用者に決めさせない項目を送られても、無視する", async () => {
    const other = await person();
    await registerRecipe(
      sho,
      recipeInput({
        household_id: other.householdId,
        created_by: other.userId,
        registered_via: "mcp",
      }),
    );
    expect(await recipesOf(other)).toHaveLength(0);
    expect(await recipesOf(sho)).toMatchObject([
      { created_by: sho.userId, registered_via: "screen" },
    ]);
  });

  it("誤りがあれば、何も保存しない", async () => {
    await expect(registerRecipe(sho, recipeInput({ servings: 0 }))).rejects.toMatchObject({
      code: "invalid",
      issues: [{ path: "servings" }],
    });
    expect(await recipesOf(sho)).toHaveLength(0);
  });

  it("「見るだけ」の人は登録できない", async () => {
    const viewer = await person("viewer");
    await expect(registerRecipe(viewer, recipeInput())).rejects.toMatchObject({ code: "42501" });
    expect(await recipesOf(viewer)).toHaveLength(0);
  });
});

describe("保存の途中で失敗したとき", () => {
  const BROKEN_STEP = `途中で失敗する手順 ${crypto.randomUUID()}`;

  it("レシピも材料も残らない", async () => {
    await adminDb.unsafe(`
      create function public.test_fail_step() returns trigger language plpgsql
        as $$ begin raise exception 'test failure'; end $$;
      create trigger test_fail_step before insert on public.recipe_steps
        for each row when (new.body = '${BROKEN_STEP}') execute function public.test_fail_step();`);
    try {
      const broken = recipeInput({ steps: ["はじめの手順", BROKEN_STEP] });
      await expect(registerRecipe(sho, broken)).rejects.toMatchObject({ code: "P0001" });
    } finally {
      await adminDb`drop function public.test_fail_step() cascade`;
    }
    expect(await recipesOf(sho)).toHaveLength(0);
  });
});

describe("元のページのリンク", () => {
  const link = (source_url?: string) => recipeInput({ source_url });

  it("同じ家族に同じリンクのレシピがあれば登録せず、そのレシピを知らせる", async () => {
    const { id } = await registerRecipe(sho, link("https://example.com/a"));
    await expect(registerRecipe(sho, link("https://example.com/a"))).rejects.toMatchObject({
      code: "invalid",
      message: "このリンクのレシピは登録済みです。",
      issues: [{ path: "source_url" }],
      existingId: id,
    });
    expect(await recipesOf(sho)).toHaveLength(1);
  });

  it("同時に2回届いても、登録するのは1つだけにする", async () => {
    const results = await Promise.allSettled([
      registerRecipe(sho, link("https://example.com/a")),
      registerRecipe(sho, link("https://example.com/a")),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await recipesOf(sho)).toHaveLength(1);
  });

  it("別の家族となら、同じリンクでも登録できる", async () => {
    const other = await person();
    await registerRecipe(sho, link("https://example.com/a"));
    await registerRecipe(other, link("https://example.com/a"));
    expect(await recipesOf(other)).toHaveLength(1);
  });

  it("リンクのないレシピは、いくつでも登録できる", async () => {
    await registerRecipe(sho, link(undefined));
    await registerRecipe(sho, link(undefined));
    expect(await recipesOf(sho)).toHaveLength(2);
  });

  it("長い日本語のリンクも登録できる", async () => {
    // 同じ字の繰り返しは DB の中で縮むので、上限を確かめられない
    const path = Array.from({ length: 1_900 }, (_, i) => String.fromCharCode(0x4e00 + i * 7));
    const source_url = `https://example.com/${path.join("")}`;
    const { id } = await registerRecipe(sho, link(source_url));
    expect(await getRecipe(sho, id)).toMatchObject({ source_url });
  });
});

describe("レシピを1件読む", () => {
  it("別の家族のレシピ、存在しない番号、番号でない文字は、どれも「ない」として扱う", async () => {
    const { id } = await registerRecipe(await person(), recipeInput());
    for (const unknown of [id, crypto.randomUUID(), "abc", ""]) {
      expect(await getRecipe(sho, unknown)).toBeNull();
    }
  });
});

describe("レシピを探す", () => {
  const add = (title: string, change: Record<string, unknown> = {}) =>
    registerRecipe(
      sho,
      recipeInput({ title, source_url: undefined, ingredients: [], tags: [], ...change }),
    );
  const find = async (query: Record<string, unknown>, actor = sho) =>
    (await searchRecipes(actor, query)).recipes.map(({ title }) => title);

  it("新しく登録したものから順に、絞り込みに使うタグと一緒に返す", async () => {
    await add("先に登録", { tags: ["魚"] });
    await add("あとで登録", { tags: ["肉", "作り置き"] });
    const { recipes } = await searchRecipes(sho, {});
    expect(recipes).toMatchObject([
      { title: "あとで登録", tags: ["肉", "作り置き"] },
      { title: "先に登録", tags: ["魚"] },
    ]);
  });

  it("料理名か材料のどちらかに言葉があれば見つかり、両方にあっても1回だけ出る", async () => {
    await add("肉じゃが", { ingredients: [{ name: "玉ねぎ" }] });
    await add("玉ねぎの丸ごと煮", { ingredients: [{ name: "玉ねぎ" }, { name: "新玉ねぎ" }] });
    await add("冷ややっこ", { ingredients: [{ name: "豆腐" }] });
    expect(await find({ q: "玉ねぎ" })).toEqual(["玉ねぎの丸ごと煮", "肉じゃが"]);
  });

  it.each([
    ["大文字と小文字の違い", "abc", ["XO醤の炒め物"]],
    ["記号の %", "%", ["ゼリー"]],
    ["記号の _", "_", []],
  ])("材料の中の%sを正しく扱う", async (_, q, expected) => {
    await add("XO醤の炒め物", { ingredients: [{ name: "ABCソース" }] });
    await add("ゼリー", { ingredients: [{ name: "100%ジュース" }] });
    expect(await find({ q })).toEqual(expected);
  });

  it("時間で絞ると、ちょうどの分まで入り、時間のわからないレシピは出ない", async () => {
    for (const minutes of [19, 20, 21, undefined]) await add(`${minutes}分`, { minutes });
    expect(await find({ max_minutes: 20 })).toEqual(["20分", "19分"]);
  });

  it("タグで絞れる", async () => {
    await add("さばの味噌煮", { tags: ["魚"] });
    await add("ぶり大根", { tags: ["作り置き", "魚"] });
    await add("豚汁", { tags: ["肉"] });
    expect(await find({ tag: "魚" })).toEqual(["ぶり大根", "さばの味噌煮"]);
  });

  it("条件を重ねると、すべてに合うものだけが見つかる", async () => {
    await add("豚の生姜焼き", { tags: ["肉"], minutes: 25 });
    await add("豚しゃぶ", { tags: ["肉"], minutes: 15 });
    await add("豚しゃぶサラダ", { tags: ["肉"], minutes: 15, dish_role: "side" });
    expect(await find({ q: "豚", tag: "肉", max_minutes: 20, dish_role: "main" })).toEqual([
      "豚しゃぶ",
    ]);
  });

  it("別の家族の材料では見つからない", async () => {
    await add("肉じゃが", { ingredients: [{ name: "玉ねぎ" }] });
    expect(await find({ q: "玉ねぎ" }, await person())).toEqual([]);
  });

  it("50件を超えたら、続きから読める", async () => {
    await adminDb`insert into public.recipes (household_id, title, dish_role, servings, created_at)
      select ${sho.householdId}, '料理' || n, 'main', 2, now() - n * interval '1 minute'
      from generate_series(1, 51) as n`;
    const first = await searchRecipes(sho, {});
    expect([first.recipes.length, first.recipes[0]!.title, first.has_more]).toEqual([
      50,
      "料理1",
      true,
    ]);
    expect(await searchRecipes(sho, { offset: 50 })).toMatchObject({
      recipes: [{ title: "料理51" }],
      has_more: false,
    });
    expect(await find({ offset: 51 })).toEqual([]);
    // 画面は、見せる件数を決めて1回で読む
    expect(await searchRecipes(sho, {}, 51)).toMatchObject({
      recipes: { length: 51 },
      has_more: false,
    });
  });

  it.each([
    ["知らない種類", { dish_role: "dessert" }, "dish_role"],
    ["知らないタグ", { tag: "お肉" }, "tag"],
    ["0分以内", { max_minutes: 0 }, "max_minutes"],
    ["数でない時間", { max_minutes: "すぐ" }, "max_minutes"],
    ["DB に入らない時間", { max_minutes: 32_768 }, "max_minutes"],
    ["負の位置", { offset: -1 }, "offset"],
  ])("%sなら、直す場所を知らせる", async (_, query, path) => {
    await expect(searchRecipes(sho, query)).rejects.toMatchObject({
      code: "invalid",
      issues: [{ path }],
    });
  });
});

/** sho と同じ家族の、別の人。 */
async function relative(role: Role): Promise<HumanActor> {
  const userId = await families.createUser();
  await families.join(sho.householdId, userId, role);
  return { kind: "human", userId, householdId: sho.householdId };
}

describe("レシピを変更する", () => {
  it("材料と手順も含めて、送った内容に置き換わる", async () => {
    const { id } = await registerRecipe(sho, recipeInput());
    const change = {
      title: "鶏の照り焼き",
      dish_role: "side",
      servings: 4,
      ingredients: [{ name: "鶏もも肉", quantity: 1, unit: "枚", raw_text: "1枚" }],
      steps: [],
    };
    await updateRecipe(sho, id, change);
    expect(await getRecipe(sho, id)).toEqual({
      ...change,
      id,
      minutes: null,
      tags: [],
      source_url: null,
      registered_via: "screen",
    });
  });

  it("変更しても、最初に登録した人は変わらず、変えた時刻が進む", async () => {
    const { id } = await registerRecipe(sho, recipeInput());
    const [before] = await recipesOf(sho);
    await updateRecipe(await relative("editor"), id, recipeInput({ title: "直した" }));
    const [after] = await recipesOf(sho);
    expect(after).toMatchObject({ title: "直した", created_by: sho.userId });
    expect(after!.created_at).toEqual(before!.created_at);
    expect(after!.updated_at.getTime()).toBeGreaterThan(before!.updated_at.getTime());
  });

  it("リンクを変えないまま直せて、ほかのレシピのリンクには変えられない", async () => {
    const first = await registerRecipe(sho, recipeInput({ source_url: "https://example.com/a" }));
    const second = await registerRecipe(sho, recipeInput({ source_url: "https://example.com/b" }));
    await updateRecipe(sho, second.id, recipeInput({ source_url: "https://example.com/b" }));
    await expect(
      updateRecipe(sho, second.id, recipeInput({ source_url: "https://example.com/a" })),
    ).rejects.toMatchObject({ existingId: first.id, issues: [{ path: "source_url" }] });
    expect(await getRecipe(sho, second.id)).toMatchObject({ source_url: "https://example.com/b" });
  });

  it("誤りがあれば、前の内容のまま残る", async () => {
    const { id } = await registerRecipe(sho, recipeInput());
    const before = await getRecipe(sho, id);
    await expect(updateRecipe(sho, id, recipeInput({ title: "" }))).rejects.toMatchObject({
      issues: [{ path: "title" }],
    });
    expect(await getRecipe(sho, id)).toEqual(before);
  });
});

describe("レシピを消す", () => {
  it("材料と手順も一緒に消え、ほかのレシピは残る", async () => {
    const { id } = await registerRecipe(sho, recipeInput());
    const other = await registerRecipe(sho, recipeInput({ source_url: undefined }));
    await deleteRecipe(sho, id);
    expect(await getRecipe(sho, id)).toBeNull();
    expect(await getRecipe(sho, other.id)).toMatchObject({ steps: [{}, {}] });
    const left = await adminDb`
      select recipe_id from public.recipe_ingredients where recipe_id = ${id}
      union all select recipe_id from public.recipe_steps where recipe_id = ${id}`;
    expect(left).toHaveLength(0);
  });
});

describe("変更や削除ができないとき", () => {
  const ATTEMPTS: [string, (actor: HumanActor, id: string) => Promise<void>][] = [
    ["変更", (actor, id) => updateRecipe(actor, id, recipeInput({ title: "書き換え" }))],
    ["削除", deleteRecipe],
  ];

  it.each(ATTEMPTS)("「見るだけ」の人の%sは、権限がないと知らせる", async (_, attempt) => {
    const { id } = await registerRecipe(sho, recipeInput());
    await expect(attempt(await relative("viewer"), id)).rejects.toMatchObject({
      code: "forbidden",
    });
    expect(await getRecipe(sho, id)).toMatchObject({ title: "豚の生姜焼き" });
  });

  it.each(ATTEMPTS)(
    "消されたレシピと別の家族のレシピの%sは、同じ案内にする",
    async (_, attempt) => {
      const gone = { code: "invalid", message: "このレシピは消されています。" };
      const { id } = await registerRecipe(sho, recipeInput());
      await expect(attempt(await person(), id)).rejects.toMatchObject(gone);
      expect(await getRecipe(sho, id)).toMatchObject({ title: "豚の生姜焼き" });
      for (const unknown of [crypto.randomUUID(), "abc"]) {
        await expect(attempt(sho, unknown)).rejects.toMatchObject(gone);
      }
    },
  );
});
