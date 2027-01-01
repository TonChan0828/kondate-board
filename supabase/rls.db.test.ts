import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor, ExternalActor } from "@/core/actor";
import { connection } from "@/lib/db/client";
import { withActor, type Tx } from "@/lib/db/with-actor";
import { adminDb } from "@/tests/support/admin-db";
import { mealsOf, proposalsOf, TestFamilies } from "@/tests/support/family";

const families = new TestFamilies();
let ours: string;
let theirs: string;
let ownRecipe: string;
let theirRecipe: string;
const actors = {} as Record<Who, Actor>;

type Who =
  | "管理者"
  | "編集者"
  | "見るだけの人"
  | "部外者"
  | "管理者がつないだMCP"
  | "管理者のAPIキー"
  | "読み取りだけのAPIキー"
  | "見るだけの人がつないだMCP";

beforeAll(async () => {
  const [family, neighbor] = await Promise.all([families.createFamily(), families.createFamily()]);
  ours = family.householdId;
  theirs = neighbor.householdId;
  const [editor, viewer] = await Promise.all([families.createUser(), families.createUser()]);
  await families.join(ours, editor, "editor");
  await families.join(ours, viewer, "viewer");

  const external = (userId: string, change: Partial<ExternalActor> = {}): ExternalActor => ({
    kind: "external",
    source: "mcp",
    userId,
    clientId: "33333333-3333-4333-8333-333333333333",
    householdId: ours,
    access: "propose",
    ...change,
  });
  actors["管理者"] = { kind: "human", userId: family.userId, householdId: ours };
  actors["編集者"] = { kind: "human", userId: editor, householdId: ours };
  actors["見るだけの人"] = { kind: "human", userId: viewer, householdId: ours };
  actors["部外者"] = { kind: "human", userId: neighbor.userId, householdId: theirs };
  actors["管理者がつないだMCP"] = external(family.userId);
  actors["管理者のAPIキー"] = external(family.userId, { source: "api", clientId: "api:1" });
  actors["読み取りだけのAPIキー"] = external(family.userId, {
    source: "api",
    clientId: "api:2",
    access: "read",
  });
  actors["見るだけの人がつないだMCP"] = external(viewer);

  ownRecipe = await families.addRecipe(ours, "うちのカレー");
  theirRecipe = await families.addRecipe(theirs, "隣のカレー");
});

beforeEach(async () => {
  await adminDb`delete from public.meal_entries where household_id in (${ours}, ${theirs})`;
  await adminDb`delete from public.meal_proposals where household_id in (${ours}, ${theirs})`;
  await families.addMeal(ours, { date: "2026-12-28", name: "うちのカレー", recipeId: ownRecipe });
  await families.addMeal(theirs, { date: "2026-12-28", name: "隣のカレー" });
});

afterAll(() => families.removeAll());

const as = <T>(who: Who, run: (tx: Tx) => Promise<T>) => withActor(actors[who], run);
const outcome = (work: Promise<unknown>) =>
  work.then(
    () => "できた",
    (error: { code?: string }) => (error.code === "42501" ? "拒否" : Promise.reject(error)),
  );

const insertMeal = (tx: Tx, householdId: string) => tx`
  insert into public.meal_entries (household_id, date, dish_role, dish_name, servings)
  values (${householdId}, '2026-12-29', 'main', '新しい料理', 2)`;

function insertProposal(tx: Tx, who: Who, change: Record<string, unknown> = {}) {
  const actor = actors[who];
  const row = {
    household_id: ours,
    source: actor.kind === "human" ? "paste" : actor.source,
    created_by: actor.userId,
    client_id: actor.kind === "human" ? null : actor.clientId,
    request_id: "a",
    schema_version: 1,
    payload: {},
    ...change,
  };
  return tx`insert into public.meal_proposals ${tx(row)}`;
}

describe("献立を読む", () => {
  it.each<[Who, string[]]>([
    ["管理者", ["うちのカレー"]],
    ["編集者", ["うちのカレー"]],
    ["見るだけの人", ["うちのカレー"]],
    ["管理者がつないだMCP", ["うちのカレー"]],
    ["管理者のAPIキー", ["うちのカレー"]],
    ["部外者", ["隣のカレー"]],
  ])("%s には、自分の家族の献立だけが見える", async (who, expected) => {
    const rows = await as(who, (tx) => tx`select dish_name from public.meal_entries`);
    expect(rows.map(({ dish_name }) => dish_name)).toEqual(expected);
  });
});

describe("レシピを読む", () => {
  it.each<[Who, string[]]>([
    ["管理者", ["うちのカレー"]],
    ["編集者", ["うちのカレー"]],
    ["見るだけの人", ["うちのカレー"]],
    ["管理者がつないだMCP", ["うちのカレー"]],
    ["管理者のAPIキー", ["うちのカレー"]],
    ["部外者", ["隣のカレー"]],
  ])("%s には、自分の家族のレシピだけが見える", async (who, expected) => {
    const rows = await as(who, (tx) => tx`select title from public.recipes`);
    expect(rows.map(({ title }) => title)).toEqual(expected);
  });
});

describe("家族と、入っている人を読む", () => {
  it.each<[Who, number]>([
    ["管理者", 3],
    ["見るだけの人", 3],
    ["管理者がつないだMCP", 3],
    ["管理者のAPIキー", 3],
    ["部外者", 1],
  ])("%s には、自分の家族だけが見える", async (who, members) => {
    const expected = who === "部外者" ? theirs : ours;
    const households = await as(who, (tx) => tx`select id from public.households`);
    expect(households.map(({ id }) => id)).toEqual([expected]);
    const rows = await as(who, (tx) => tx`select household_id from public.household_members`);
    expect(rows.map(({ household_id }) => household_id)).toEqual(Array(members).fill(expected));
  });
});

describe("献立を書く", () => {
  it.each<[Who, string]>([
    ["管理者", "できた"],
    ["編集者", "できた"],
    ["見るだけの人", "拒否"],
    ["部外者", "拒否"],
    ["管理者がつないだMCP", "拒否"],
    ["管理者のAPIキー", "拒否"],
  ])("%s が追加する: %s", async (who, expected) => {
    expect(await outcome(as(who, (tx) => insertMeal(tx, ours)))).toBe(expected);
    expect(await mealsOf(ours)).toHaveLength(expected === "できた" ? 2 : 1);
  });

  it.each<[Who, boolean]>([
    ["管理者", true],
    ["編集者", true],
    ["見るだけの人", false],
    ["部外者", false],
    ["管理者がつないだMCP", false],
    ["管理者のAPIキー", false],
  ])("%s が変更・削除できるか: %s", async (who, allowed) => {
    const before = await mealsOf(ours);
    const updated = await as(
      who,
      (tx) => tx`update public.meal_entries set servings = 9 where household_id = ${ours}`,
    );
    expect(updated.count).toBe(allowed ? 1 : 0);
    if (!allowed) expect(await mealsOf(ours)).toEqual(before);

    const deleted = await as(
      who,
      (tx) => tx`delete from public.meal_entries where household_id = ${ours}`,
    );
    expect(deleted.count).toBe(allowed ? 1 : 0);
    expect(await mealsOf(ours)).toHaveLength(allowed ? 0 : 1);
  });

  it("自分の家族の献立を、別の家族へ移せない", async () => {
    const move = as("管理者", (tx) => tx`update public.meal_entries set household_id = ${theirs}`);
    expect(await outcome(move)).toBe("拒否");
  });

  it("別の家族のレシピを指す献立は作れない", async () => {
    await expect(
      as(
        "管理者",
        (tx) => tx`update public.meal_entries set recipe_id = ${theirRecipe}
          where household_id = ${ours}`,
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });
});

describe("提案する", () => {
  it.each<[Who, string]>([
    ["管理者", "できた"],
    ["編集者", "できた"],
    ["見るだけの人", "拒否"],
    ["部外者", "拒否"],
    ["管理者がつないだMCP", "できた"],
    ["管理者のAPIキー", "できた"],
    ["読み取りだけのAPIキー", "拒否"],
    ["見るだけの人がつないだMCP", "拒否"],
  ])("%s が提案する: %s", async (who, expected) => {
    expect(await outcome(as(who, (tx) => insertProposal(tx, who)))).toBe(expected);
    expect(await proposalsOf(ours)).toHaveLength(expected === "できた" ? 1 : 0);
  });

  it.each<[string, () => Record<string, unknown>]>([
    ["別の家族への提案", () => ({ household_id: theirs })],
    ["「確認済み」の提案", () => ({ status: "accepted" })],
    ["ほかの人を装った提案", () => ({ created_by: actors["編集者"].userId })],
    ["ほかの AI を装った提案", () => ({ client_id: "api:1" })],
    ["人の貼り付けを装った提案", () => ({ client_id: null, source: "paste" })],
  ])("AI からの、%s は拒否する", async (_, change) => {
    const who = "管理者がつないだMCP";
    expect(await outcome(as(who, (tx) => insertProposal(tx, who, change())))).toBe("拒否");
    expect([...(await proposalsOf(ours)), ...(await proposalsOf(theirs))]).toEqual([]);
  });

  it("別の家族の提案は見えない", async () => {
    await as("管理者", (tx) => insertProposal(tx, "管理者"));
    const count = async (who: Who) =>
      (await as(who, (tx) => tx`select id from public.meal_proposals`)).length;
    expect(await count("管理者")).toBe(1);
    expect(await count("部外者")).toBe(0);
  });

  it("AI は、届いた提案の状態を変えたり、消したりできない", async () => {
    await as("管理者がつないだMCP", (tx) => insertProposal(tx, "管理者がつないだMCP"));
    for (const who of ["管理者がつないだMCP", "管理者のAPIキー"] as const) {
      const accept = as(who, (tx) => tx`update public.meal_proposals set status = 'accepted'`);
      const remove = as(who, (tx) => tx`delete from public.meal_proposals`);
      expect(await Promise.all([outcome(accept), outcome(remove)])).toEqual(["拒否", "拒否"]);
    }
  });
});

describe("レシピを書く", () => {
  let mine: string;
  beforeEach(async () => {
    mine = await families.addRecipe(ours, "書き換えるレシピ");
    await adminDb`insert into public.recipe_ingredients (household_id, recipe_id, position, name)
      values (${ours}, ${mine}, 0, '玉ねぎ')`;
    await adminDb`insert into public.recipe_steps (household_id, recipe_id, position, body)
      values (${ours}, ${mine}, 0, '炒める。')`;
  });
  afterEach(async () => {
    await adminDb`delete from public.recipes
      where household_id in (${ours}, ${theirs}) and id not in (${ownRecipe}, ${theirRecipe})`;
  });

  const recipe = (who: Who, change: Record<string, unknown> = {}) => ({
    household_id: ours,
    created_by: actors[who].userId,
    title: "新しいレシピ",
    dish_role: "main",
    servings: 2,
    ...change,
  });
  const addRecipe = (who: Who, change?: Record<string, unknown>) =>
    outcome(as(who, (tx) => tx`insert into public.recipes ${tx(recipe(who, change))}`));
  const addIngredient = (who: Who, change: Record<string, unknown> = {}) =>
    as(who, (tx) => {
      const row = { household_id: ours, recipe_id: mine, position: 1, name: "しょうが", ...change };
      return tx`insert into public.recipe_ingredients ${tx(row)}`;
    });
  const addStep = (who: Who) =>
    as(
      who,
      (tx) => tx`insert into public.recipe_steps (household_id, recipe_id, position, body)
        values (${ours}, ${mine}, 1, '盛り付ける。')`,
    );

  it.each<[Who, boolean]>([
    ["管理者", true],
    ["編集者", true],
    ["見るだけの人", false],
    ["部外者", false],
    ["管理者がつないだMCP", false],
    ["管理者のAPIキー", false],
  ])("%s が書けるか: %s", async (who, allowed) => {
    const expected = allowed ? "できた" : "拒否";
    expect(await addRecipe(who)).toBe(expected);
    expect(await outcome(addIngredient(who))).toBe(expected);
    expect(await outcome(addStep(who))).toBe(expected);

    for (const table of ["recipe_ingredients", "recipe_steps"]) {
      const removed = await as(
        who,
        (tx) => tx`delete from public.${tx(table)} where recipe_id = ${mine}`,
      );
      expect(removed.count, table).toBe(allowed ? 2 : 0);
    }
    const changed = await as(
      who,
      (tx) => tx`update public.recipes set title = '変えた' where id = ${mine}`,
    );
    expect(changed.count).toBe(allowed ? 1 : 0);
    const removed = await as(who, (tx) => tx`delete from public.recipes where id = ${mine}`);
    expect(removed.count).toBe(allowed ? 1 : 0);
  });

  it.each<[Who, number]>([
    ["見るだけの人", 1],
    ["管理者がつないだMCP", 1],
    ["管理者のAPIキー", 1],
    ["部外者", 0],
  ])("%s に見える材料と手順は%d件", async (who, count) => {
    expect(await as(who, (tx) => tx`select 1 from public.recipe_ingredients`)).toHaveLength(count);
    expect(await as(who, (tx) => tx`select 1 from public.recipe_steps`)).toHaveLength(count);
  });

  it.each<[string, () => Record<string, unknown>]>([
    ["別の家族のレシピ", () => ({ household_id: theirs })],
    ["ほかの人が登録したように見せるレシピ", () => ({ created_by: actors["編集者"].userId })],
    ["登録方法を自分で決めたレシピ", () => ({ registered_via: "screen" })],
  ])("管理者でも、%sは追加できない", async (_, change) => {
    expect(await addRecipe("管理者", change())).toBe("拒否");
  });

  it("自分の家族のレシピを、別の家族へ移せない", async () => {
    const move = as("管理者", (tx) => tx`update public.recipes set household_id = ${theirs}`);
    expect(await outcome(move)).toBe("拒否");
  });

  it("別の家族のレシピに、材料を付けられない", async () => {
    await expect(addIngredient("管理者", { recipe_id: theirRecipe })).rejects.toMatchObject({
      code: "23503",
    });
    expect(await outcome(addIngredient("管理者", { household_id: theirs }))).toBe("拒否");
  });
});

describe("買い物リスト", () => {
  const list = () => ({ household_id: ours, start_date: "2026-12-28", end_date: "2026-12-30" });

  beforeEach(async () => {
    await adminDb`delete from public.shopping_lists where household_id in (${ours}, ${theirs})`;
    await adminDb`insert into public.shopping_lists ${adminDb(list())}`;
  });

  it.each<[Who, boolean, boolean]>([
    ["管理者", true, true],
    ["編集者", true, true],
    ["見るだけの人", true, false],
    ["部外者", false, false],
    ["管理者がつないだMCP", false, false],
    ["管理者のAPIキー", false, false],
  ])("%s が見えるか: %s、書けるか: %s", async (who, visible, writable) => {
    const seen = await as(who, (tx) => tx`select id from public.shopping_lists`);
    expect(seen).toHaveLength(visible ? 1 : 0);

    const add = as(who, (tx) => tx`insert into public.shopping_lists ${tx(list())}`);
    expect(await outcome(add)).toBe(writable ? "できた" : "拒否");
    const changed = await as(
      who,
      (tx) => tx`update public.shopping_lists set end_date = '2026-12-31'`,
    );
    expect(changed.count).toBe(writable ? 2 : 0);
    const removed = await as(who, (tx) => tx`delete from public.shopping_lists`);
    expect(removed.count).toBe(writable ? 2 : 0);
  });

  it("自分の家族のリストを、別の家族へ移せない", async () => {
    const move = as(
      "管理者",
      (tx) => tx`update public.shopping_lists set household_id = ${theirs}`,
    );
    expect(await outcome(move)).toBe("拒否");
  });

  it("終わりの日が、始まりの日より前のリストは作れない", async () => {
    const reversed = { ...list(), end_date: "2026-12-27" };
    await expect(
      as("管理者", (tx) => tx`insert into public.shopping_lists ${tx(reversed)}`),
    ).rejects.toMatchObject({ code: "23514" });
  });
});

describe("1人が入れる家族は1つだけ", () => {
  it("今の家族を抜けるまで、2つ目の家族には入れない", async () => {
    const userId = await families.createUser();
    await families.join(ours, userId, "viewer");
    await expect(families.join(theirs, userId, "viewer")).rejects.toMatchObject({ code: "23505" });

    await families.leave(ours, userId);
    await families.join(theirs, userId, "viewer");
    await families.leave(theirs, userId);
  });

  it("つないだ AI やキーに決めた家族が本人の家族と違えば、何も見えない", async () => {
    const key = { ...(actors["管理者のAPIキー"] as ExternalActor), householdId: theirs };
    expect(await withActor(key, (tx) => tx`select id from public.meal_entries`)).toHaveLength(0);
  });
});

describe("あとから足す関数", () => {
  it("許可を書き忘れても、Supabase の公開 API からは実行できない", async () => {
    const undo = new Error("元に戻す");
    const check = adminDb.begin(async (tx) => {
      await tx`create function public.added_later() returns int language sql as 'select 1'`;
      const rows = await tx`
        select role from unnest(array['anon', 'authenticated']) as role
        where has_function_privilege(role, 'public.added_later()', 'execute')`;
      expect(rows).toEqual([]);
      throw undo;
    });
    await expect(check).rejects.toBe(undo);
  });
});

describe("相手を決める前の接続", () => {
  it.each([
    "meal_entries",
    "recipes",
    "recipe_ingredients",
    "recipe_steps",
    "meal_proposals",
    "shopping_lists",
    "api_keys",
    "household_members",
  ])("%s を読めない", async (table) => {
    const sql = connection();
    expect(await outcome(sql`select 1 from ${sql(`public.${table}`)}`.execute())).toBe("拒否");
  });

  it("相手の権限は、次の処理に残らない", async () => {
    await as("管理者", (tx) => tx`select 1`);
    const [row] = await connection()`
      select current_user as name, current_setting('request.jwt.claims', true) as claims`;
    expect(row!.name).toBe("kondate_app");
    expect(row!.claims ?? "").toBe("");
  });

  it("APIキーのハッシュは、利用者の権限でも読めない", async () => {
    expect(await outcome(as("管理者", (tx) => tx`select key_hash from public.api_keys`))).toBe(
      "拒否",
    );
  });
});
