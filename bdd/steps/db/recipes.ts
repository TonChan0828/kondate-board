import { expect } from "@playwright/test";
import type { HumanActor } from "@/core/actor";
import type { DishRole } from "@/core/meal-plan";
import { DuplicateLinkError, registerRecipe, searchRecipes } from "@/core/recipes";
import { recipeInput } from "@/tests/support/recipe";
import { Given, Then, When } from "./fixtures";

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

Given("リンク{quoted}のレシピが登録されている", async ({ world, scenario }, source_url: string) => {
  scenario.recipe = recipeInput({ source_url });
  scenario.recipeId = (await registerRecipe(world.person("翔"), scenario.recipe)).id;
});

When("同じリンクのレシピをもう一度登録しようとする", async ({ world, scenario }) => {
  const again = { ...scenario.recipe, title: "別の料理名" };
  scenario.failure = await registerRecipe(world.person("翔"), again).then(
    () => undefined,
    (error) => error,
  );
});

Then("登録済みのレシピが示される", async ({ scenario }) => {
  expect(scenario.failure).toBeInstanceOf(DuplicateLinkError);
  expect(scenario.failure).toMatchObject({ existingId: scenario.recipeId });
});

Then("レシピの数は増えない", async ({ world }) => {
  expect(await titlesOf(world.person("翔"))).toHaveLength(1);
});
