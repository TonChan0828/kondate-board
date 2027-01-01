import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { adminDb } from "@/tests/support/admin-db";
import { TestFamilies, type Role } from "@/tests/support/family";
import { recipeInput } from "@/tests/support/recipe";
import type { HumanActor } from "./actor";
import { getRecipe, registerRecipe } from "./recipes";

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
