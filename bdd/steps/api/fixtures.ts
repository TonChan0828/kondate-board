import type { APIResponse } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createBdd, test as base } from "playwright-bdd";
import { approveAs, TestAi } from "@/tests/support/ai";
import { mealsOf, TestFamilies } from "@/tests/support/family";

/** 1つのシナリオの中で、ステップどうしが受け渡す内容。 */
type Scenario = {
  response?: APIResponse;
  apiKey?: string;
  proposal?: Record<string, unknown>;
  rejections?: ({ code?: string } | null)[];
};

/** 献立が1日分登録されている、翔の家族。 */
type Family = {
  householdId: string;
  userId: string;
  session: SupabaseClient;
  registeredMeals: Awaited<ReturnType<typeof mealsOf>>;
};

type Fixtures = { scenario: Scenario; families: TestFamilies; family: Family; ai: TestAi };

export const test = base.extend<Fixtures>({
  scenario: async ({}, provide) => {
    await provide({});
  },
  families: async ({}, provide) => {
    const families = new TestFamilies();
    await provide(families);
    await families.removeAll();
  },
  family: async ({ families }, provide) => {
    const [householdId, owner] = await Promise.all([
      families.createHousehold(),
      families.createLoginUser(),
    ]);
    await families.join(householdId, owner.userId, "owner");
    await families.addMeal(householdId, { date: "2026-12-28", name: "肉じゃが" });
    await provide({ householdId, ...owner, registeredMeals: await mealsOf(householdId) });
  },
  /** 翔の承認を得てつながった AI。 */
  ai: async ({ baseURL, family }, provide) => {
    const ai = new TestAi();
    await ai.connect(`${baseURL}/api/mcp`, approveAs(family.session));
    await provide(ai);
    await ai.close();
  },
});

export const { Given, When, Then } = createBdd(test);
