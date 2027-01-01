import { expect } from "@playwright/test";
import type { HumanActor } from "@/core/actor";
import type { DishRole } from "@/core/meal-plan";
import { registerRecipe, searchRecipes } from "@/core/recipes";
import { Then, When } from "./fixtures";

const titlesOf = async (actor: HumanActor) =>
  (await searchRecipes(actor, {})).recipes.map(({ title }) => title);

When(
  "{person}が{int}人分のレシピ{quoted}を{dishRole}として登録する",
  async ({ world }, who: string, servings: number, title: string, dish_role: DishRole) => {
    const recipe = { title, dish_role, servings, ingredients: [], steps: [] };
    await registerRecipe(world.person(who), recipe);
  },
);

Then("レシピ一覧に{quoted}が出る", async ({ world }, title: string) => {
  expect(await titlesOf(world.person("翔"))).toContain(title);
});
