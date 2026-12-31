import { expect } from "@playwright/test";
import { Then, When } from "./fixtures";

When("キーなしで献立を読もうとする", async ({ request, scenario }) => {
  scenario.response = await request.get("/api/v1/meal-plan?from=2026-12-28&to=2026-12-28");
});

Then("認証エラーになる", async ({ scenario }) => {
  expect(scenario.response?.status()).toBe(401);
  expect(await scenario.response?.json()).toMatchObject({ error: { code: "unauthenticated" } });
});

Then("献立の内容は返らない", async ({ scenario }) => {
  expect(Object.keys(await scenario.response?.json())).toEqual(["error"]);
});
