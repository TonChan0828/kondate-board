import { expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { withActor } from "@/lib/db/with-actor";
import { Given, Then, When } from "./fixtures";

Given("翔としてつないだAIがある", async ({ ai }) => {
  expect(ai.accessToken).toBeTruthy();
});

When("そのAIの認証情報で、献立に直接書き込もうとする", async ({ ai, family, scenario }) => {
  const meal = {
    household_id: family.householdId,
    date: "2026-12-29",
    dish_role: "main",
    dish_name: "AIが決めた料理",
    servings: 2,
  };

  // アプリを通さず、AI が受け取ったトークンで Supabase を直接呼ぶ
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { accessToken: async () => ai.accessToken },
  );
  const entries = () => supabase.from("meal_entries");
  const direct = await Promise.all([
    entries().insert(meal),
    entries().update({ dish_name: "書き換え" }).eq("household_id", family.householdId),
    entries().delete().eq("household_id", family.householdId),
  ]);

  // アプリの中に書き込む処理ができてしまったとしても、DB が止める
  const throughApp = await withActor(
    {
      kind: "external",
      source: "mcp",
      userId: family.userId,
      clientId: ai.clientId,
      householdId: family.householdId,
      access: "propose",
    },
    (tx) => tx`insert into public.meal_entries ${tx(meal)}`,
  ).then(
    () => null,
    (error: { code?: string }) => error,
  );

  scenario.rejections = [...direct.map(({ error }) => error), throughApp];
});

Then("拒否される", async ({ scenario }) => {
  expect(scenario.rejections).toHaveLength(4);
  for (const rejection of scenario.rejections!) expect(rejection).toMatchObject({ code: "42501" });
});
