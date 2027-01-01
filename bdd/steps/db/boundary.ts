import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { defineParameterType } from "playwright-bdd";
import { withActor, type Tx } from "@/lib/db/with-actor";
import { adminDb } from "@/tests/support/admin-db";
import { Given, Then, When } from "./fixtures";

type Row = Record<string, string | number | Record<string, never>>;
type Ids = { userId: string; recipeId: string };
type Table = { table: string; row: (ids: Ids) => Row; change: Row };

/** 利用者が足すときと同じ項目だけを書く。許していない項目を混ぜると、家族の境界を試す前に断られる。 */
const DATA: Record<string, Table[]> = {
  レシピ: [
    {
      table: "recipes",
      row: ({ userId }) => ({
        title: "豚の生姜焼き",
        dish_role: "main",
        servings: 2,
        created_by: userId,
      }),
      change: { title: "書き換え" },
    },
    {
      table: "recipe_ingredients",
      row: ({ recipeId }) => ({ recipe_id: recipeId, position: 0, name: "玉ねぎ" }),
      change: { name: "書き換え" },
    },
    {
      table: "recipe_steps",
      row: ({ recipeId }) => ({ recipe_id: recipeId, position: 0, body: "炒める。" }),
      change: { body: "書き換え" },
    },
  ],
  献立: [
    {
      table: "meal_entries",
      row: () => ({
        date: "2026-12-28",
        dish_role: "main",
        dish_name: "豚の生姜焼き",
        servings: 2,
      }),
      change: { dish_name: "書き換え" },
    },
  ],
  献立の提案: [
    {
      table: "meal_proposals",
      row: ({ userId }) => ({
        source: "paste",
        created_by: userId,
        request_id: "a",
        schema_version: 1,
        payload: {},
      }),
      change: { status: "accepted" },
    },
  ],
  買い物リスト: [
    {
      table: "shopping_lists",
      row: () => ({ start_date: "2026-12-28", end_date: "2026-12-30" }),
      change: { end_date: "2027-01-03" },
    },
  ],
};

defineParameterType({
  name: "data",
  regexp: /献立の提案|献立|レシピ|買い物リスト/,
  transformer: (name: string) => DATA[name]!,
});
type Data = (typeof DATA)[string];

const rowsOf = (table: string, householdId: string) =>
  adminDb`select * from public.${adminDb(table)} where household_id = ${householdId}`;

Given(
  "{person}は{quoted}、{person}は{quoted}に入っている",
  async ({ world }, one: string, oneHome: string, other: string, otherHome: string) => {
    await Promise.all([world.addOwner(one, oneHome), world.addOwner(other, otherHome)]);
  },
);

Given("{quoted}に{data}がある", async ({ world, scenario }, home: string, data: Data) => {
  const recipeId = randomUUID();
  scenario.recipeId = recipeId;
  for (const { table, row } of data) {
    const added = {
      household_id: world.household(home),
      ...row({ userId: world.person("翔").userId, recipeId }),
      ...(table === "recipes" && { id: recipeId }),
    };
    await adminDb`insert into public.${adminDb(table)} ${adminDb(added)}`;
  }
});

When(
  "{person}が{quoted}の{data}を読み書きしようとする",
  async ({ world, scenario }, who: string, home: string, data: Data) => {
    const [actor, householdId] = [world.person(who), world.household(home)];
    const ids = { userId: actor.userId, recipeId: scenario.recipeId! };
    scenario.attempts = [];
    for (const { table, row, change } of data) {
      const before = await rowsOf(table, householdId);
      const as = <T>(run: (tx: Tx) => Promise<T>) => withActor(actor, run);

      const seen = await as((tx) => tx`select * from public.${tx(table)}`);
      const added = { household_id: householdId, ...row(ids) };
      const writes = [
        (tx: Tx) => tx`insert into public.${tx(table)} ${tx(added)}`,
        (tx: Tx) =>
          tx`update public.${tx(table)} set ${tx(change)} where household_id = ${householdId}`,
        (tx: Tx) => tx`delete from public.${tx(table)} where household_id = ${householdId}`,
      ];
      const changed = [];
      for (const write of writes) changed.push(await as(write).then(countOf, zeroIfRefused));
      scenario.attempts.push({ table, before, seen, changed });
    }
  },
);

const countOf = ({ count }: { count: number }) => count;

function zeroIfRefused(error: { code?: string }): number {
  if (error.code === "42501") return 0;
  throw error;
}

Then("内容は見えず、変更もできない", async ({ world, scenario }) => {
  expect(scenario.attempts).not.toHaveLength(0);
  for (const { table, before, seen, changed } of scenario.attempts!) {
    expect(seen, table).toEqual([]);
    expect(changed, table).toEqual([0, 0, 0]);
    expect(before, table).toHaveLength(1);
    expect(await rowsOf(table, world.household("わが家")), table).toEqual(before);

    // 誰にも見えないだけなら、境界を確かめたことにならない
    const own = await withActor(world.person("翔"), (tx) => tx`select * from public.${tx(table)}`);
    expect(own, table).toHaveLength(1);
  }
});
