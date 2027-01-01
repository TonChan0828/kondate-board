import { expect } from "@playwright/test";
import { defineParameterType } from "playwright-bdd";
import { withActor, type Tx } from "@/lib/db/with-actor";
import { adminDb } from "@/tests/support/admin-db";
import { Given, Then, When } from "./fixtures";

type Row = Record<string, string | number | Record<string, never>>;

/** 利用者が足すときと同じ項目だけを書く。許していない項目を混ぜると、家族の境界を試す前に断られる。 */
const DATA: Record<string, { table: string; row: (userId: string) => Row; change: Row }> = {
  レシピ: {
    table: "recipes",
    row: () => ({ title: "豚の生姜焼き", dish_role: "main", servings: 2 }),
    change: { title: "書き換え" },
  },
  献立: {
    table: "meal_entries",
    row: () => ({ date: "2026-12-28", dish_role: "main", dish_name: "豚の生姜焼き", servings: 2 }),
    change: { dish_name: "書き換え" },
  },
  献立の提案: {
    table: "meal_proposals",
    row: (userId) => ({
      source: "paste",
      created_by: userId,
      request_id: "a",
      schema_version: 1,
      payload: {},
    }),
    change: { status: "accepted" },
  },
  買い物リスト: {
    table: "shopping_lists",
    row: () => ({ start_date: "2026-12-28", end_date: "2026-12-30" }),
    change: { end_date: "2027-01-03" },
  },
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

Given("{quoted}に{data}がある", async ({ world }, home: string, { table, row }: Data) => {
  const { userId } = world.person("翔");
  const added = { household_id: world.household(home), ...row(userId) };
  await adminDb`insert into public.${adminDb(table)} ${adminDb(added)}`;
});

When(
  "{person}が{quoted}の{data}を読み書きしようとする",
  async ({ world, scenario }, who: string, home: string, { table, row, change }: Data) => {
    const [actor, householdId] = [world.person(who), world.household(home)];
    const before = await rowsOf(table, householdId);
    const as = <T>(run: (tx: Tx) => Promise<T>) => withActor(actor, run);

    const seen = await as((tx) => tx`select * from public.${tx(table)}`);
    const added = { household_id: householdId, ...row(actor.userId) };
    const writes = [
      (tx: Tx) => tx`insert into public.${tx(table)} ${tx(added)}`,
      (tx: Tx) =>
        tx`update public.${tx(table)} set ${tx(change)} where household_id = ${householdId}`,
      (tx: Tx) => tx`delete from public.${tx(table)} where household_id = ${householdId}`,
    ];
    const changed = await Promise.all(
      writes.map((write) => as(write).then(countOf, zeroIfRefused)),
    );
    scenario.attempt = { table, before, seen, changed };
  },
);

const countOf = ({ count }: { count: number }) => count;

function zeroIfRefused(error: { code?: string }): number {
  if (error.code === "42501") return 0;
  throw error;
}

Then("内容は見えず、変更もできない", async ({ world, scenario }) => {
  const { table, before, seen, changed } = scenario.attempt!;
  expect(seen).toEqual([]);
  expect(changed).toEqual([0, 0, 0]);
  expect(before).toHaveLength(1);
  expect(await rowsOf(table, world.household("わが家"))).toEqual(before);

  // 誰にも見えないだけなら、境界を確かめたことにならない
  const own = await withActor(world.person("翔"), (tx) => tx`select * from public.${tx(table)}`);
  expect(own).toHaveLength(1);
});
