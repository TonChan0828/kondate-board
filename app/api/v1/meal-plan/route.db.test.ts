import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { generateApiKey } from "@/lib/auth/api-key";
import { adminDb } from "@/tests/support/admin-db";
import { TestFamilies } from "@/tests/support/family";
import { GET } from "./route";

const families = new TestFamilies();
let family: { householdId: string; userId: string };
let key: string;

function read(from: string | null, to: string | null, apiKey: string = key) {
  const url = new URL("http://localhost/api/v1/meal-plan");
  if (from !== null) url.searchParams.set("from", from);
  if (to !== null) url.searchParams.set("to", to);
  return GET(new Request(url, { headers: { Authorization: `Bearer ${apiKey}` } }));
}

beforeAll(async () => {
  family = await families.createFamily();
  key = await families.issueKey(family, { access: "read" });
  const recipeId = await families.addRecipe(family.householdId, "鶏の照り焼き");
  await families.addMeal(family.householdId, {
    date: "2026-12-28",
    name: "鶏の照り焼き",
    recipeId,
  });
  await families.addMeal(family.householdId, {
    date: "2026-12-28",
    name: "大根の味噌汁",
    dishRole: "soup",
  });
  await families.addMeal(family.householdId, { date: "2027-01-01", name: "お雑煮" });
});

afterAll(() => families.removeAll());

describe("使えないキーでは献立を読めない", () => {
  async function expectRejected(apiKey: string) {
    const response = await read("2026-12-28", "2026-12-28", apiKey);
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain("照り焼き");
  }

  it("存在しないキー", () => expectRejected(generateApiKey()));

  it("無効にしたキー", async () => {
    await expectRejected(await families.issueKey(family, { revoked: true }));
  });

  it("家族から外れた人のキー", async () => {
    const userId = await families.createUser();
    await families.join(family.householdId, userId, "editor");
    const formerKey = await families.issueKey({ householdId: family.householdId, userId });
    expect((await read("2026-12-28", "2026-12-28", formerKey)).status).toBe(200);

    await adminDb`delete from public.household_members where user_id = ${userId}`;
    await expectRejected(formerKey);
  });
});

describe("キーで自分の家族の献立を読む", () => {
  it("期間の両端の日を含めて、日ごとにまとめて返す", async () => {
    const response = await read("2026-12-28", "2027-01-01");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      days: [
        {
          date: "2026-12-28",
          meal_type: "dinner",
          dishes: [
            {
              dish_role: "main",
              name: "鶏の照り焼き",
              recipe_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
              servings: 2,
            },
            { dish_role: "soup", name: "大根の味噌汁", recipe_id: null, servings: 2 },
          ],
        },
        {
          date: "2027-01-01",
          meal_type: "dinner",
          dishes: [{ dish_role: "main", name: "お雑煮", recipe_id: null, servings: 2 }],
        },
      ],
    });
  });

  it("献立がない期間は、空の一覧を返す", async () => {
    expect(await (await read("2026-12-29", "2026-12-31")).json()).toEqual({ days: [] });
  });

  it("最後に使った日時が残る", async () => {
    const used = await families.issueKey(family);
    await read("2026-12-28", "2026-12-28", used);
    const [row] = await adminDb`
      select last_used_at from public.api_keys where last4 = ${used.slice(-4)}
      and household_id = ${family.householdId} order by created_at desc limit 1`;
    expect(row!.last_used_at).toBeInstanceOf(Date);
  });
});

describe("実行する場所の時差", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["Pacific/Kiritimati", -14 * 60],
    ["Pacific/Pago_Pago", 11 * 60],
  ])("%s で動かしても、日付も期間の数え方もずれない", async (timeZone, offset) => {
    vi.stubEnv("TZ", timeZone);
    expect(new Date(2026, 11, 28).getTimezoneOffset()).toBe(offset);

    const { days } = await (await read("2026-12-28", "2026-12-28")).json();
    expect(days.map(({ date }: { date: string }) => date)).toEqual(["2026-12-28"]);
    expect((await read("2026-12-01", "2026-12-31")).status).toBe(200);
    expect((await read("2026-12-01", "2027-01-01")).status).toBe(422);
    expect((await read("2026-02-30", "2026-03-01")).status).toBe(422);
  });
});

describe("期間の指定を確かめる", () => {
  it.each([
    ["1日だけ", "2026-12-28", "2026-12-28"],
    ["31日ちょうど", "2026-12-01", "2026-12-31"],
    ["うるう日", "2028-02-29", "2028-02-29"],
    ["DB で扱える最初の日", "0001-01-01", "0001-01-01"],
  ])("%s は読める", async (_, from, to) => {
    expect((await read(from, to)).status).toBe(200);
  });

  it.each([
    ["32日", "2026-12-01", "2027-01-01", "to"],
    ["終わりが始まりより前", "2026-12-28", "2026-12-27", "to"],
    ["存在しない日", "2026-02-30", "2026-03-01", "from"],
    ["DB で扱えない西暦0年", "0000-12-31", "0001-01-01", "from"],
    ["桁をそろえていない日付", "2026-2-3", "2026-02-03", "from"],
    ["始まりがない", null, "2026-12-28", "from"],
    ["終わりがない", "2026-12-28", null, "to"],
  ])("%s なら、直す項目を返す", async (_, from, to, path) => {
    const response = await read(from, to);
    expect(response.status).toBe(422);
    const { error } = await response.json();
    expect(error.code).toBe("invalid");
    expect(error.issues.map((issue: { path: string }) => issue.path)).toEqual([path]);
  });
});
