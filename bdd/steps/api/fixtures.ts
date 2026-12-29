import type { APIResponse } from "@playwright/test";
import { createBdd, test as base } from "playwright-bdd";
import { mealsOf, TestFamilies } from "@/tests/support/family";

/** 1つのシナリオの中で、ステップどうしが受け渡す内容。 */
type Scenario = {
  response?: APIResponse;
  apiKey?: string;
};

/** 献立が1日分登録されている家族。 */
type Family = {
  householdId: string;
  userId: string;
  registeredMeals: Awaited<ReturnType<typeof mealsOf>>;
};

export const test = base.extend<{ scenario: Scenario; families: TestFamilies; family: Family }>({
  scenario: async ({}, provide) => {
    await provide({});
  },
  families: async ({}, provide) => {
    const families = new TestFamilies();
    await provide(families);
    await families.removeAll();
  },
  family: async ({ families }, provide) => {
    const family = await families.createFamily("owner");
    await families.addMeal(family.householdId, { date: "2026-12-28", name: "肉じゃが" });
    await provide({ ...family, registeredMeals: await mealsOf(family.householdId) });
  },
});

export const { Given, When, Then } = createBdd(test);
