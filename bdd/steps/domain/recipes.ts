import { expect } from "@playwright/test";
import { createBdd, test as base } from "playwright-bdd";
import { AppError } from "@/core/errors";
import { recipeContent } from "@/core/recipes";
import { parseInput } from "@/core/validation";
import { recipeInput } from "@/tests/support/recipe";

export const test = base.extend<{ scenario: { failure?: unknown } }>({
  scenario: async ({}, provide) => {
    await provide({});
  },
});
const { Given, When, Then } = createBdd(test);

// 入力の検査は、誰の操作でも同じ
Given("{person}は{quoted}の管理者である", () => {});

When("人数のないレシピを登録しようとする", ({ scenario }) => {
  try {
    parseInput(recipeContent, recipeInput({ servings: undefined }));
  } catch (error) {
    scenario.failure = error;
  }
});

Then("{quoted}が必要だとわかる", ({ scenario }, missing: string) => {
  expect(scenario.failure).toBeInstanceOf(AppError);
  expect((scenario.failure as AppError).issues).toEqual([
    { path: "servings", message: expect.stringContaining(missing) },
  ]);
});
