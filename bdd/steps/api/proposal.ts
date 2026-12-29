import { expect } from "@playwright/test";
import { mealsOf, proposalsOf } from "@/tests/support/family";
import { proposalInput } from "@/tests/support/proposal";
import { Given, Then, When } from "./fixtures";

const ACCESS = { 読み取りだけ: "read", "提案・登録もできる": "propose" } as const;
const STATUS = { 確認待ち: "pending" } as const;

function lookup<T>(table: Record<string, T>, word: string): T {
  const value = table[word];
  if (value === undefined) throw new Error(`知らない言葉です: ${word}`);
  return value;
}

Given("{quoted}APIキーがある", async ({ families, family, scenario }, access: string) => {
  scenario.apiKey = await families.issueKey(family, { access: lookup(ACCESS, access) });
});

When("そのキーで1日分の献立の提案を送る", async ({ request, scenario }) => {
  scenario.response = await request.post("/api/v1/meal-proposals", {
    headers: { Authorization: `Bearer ${scenario.apiKey}` },
    data: proposalInput(),
  });
});

Then("提案が{quoted}で保存される", async ({ family, scenario }, status: string) => {
  expect(scenario.response?.status()).toBe(201);
  expect(await proposalsOf(family.householdId)).toEqual([
    expect.objectContaining({ status: lookup(STATUS, status), payload: proposalInput() }),
  ]);
});

Then("登録済みの献立は変わらない", async ({ family }) => {
  expect(await mealsOf(family.householdId)).toEqual(family.registeredMeals);
});
