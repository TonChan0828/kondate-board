import { expect } from "@playwright/test";
import { defineParameterType, type DataTable } from "playwright-bdd";
import { dishRoleOf } from "@/bdd/steps/shared/parameters";
import type { HumanActor } from "@/core/actor";
import { getMealPlan, type DishRole } from "@/core/meal-plan";
import {
  deleteRecipe,
  DuplicateLinkError,
  registerRecipe,
  searchRecipes,
  updateRecipe,
} from "@/core/recipes";
import { recipeInput } from "@/tests/support/recipe";
import { Given, Then, When, type World } from "./fixtures";

/** 画面の検索欄は1つなので、料理名も材料も同じ欄に入れる。 */
defineParameterType({
  name: "condition",
  regexp: /(?:料理名|材料|種類)「[^」]+」|\d+分以内/,
  transformer: (words: string): Record<string, unknown> => {
    const [, field, value = ""] = words.match(/^(.+)「(.+)」$/) ?? [];
    if (!field) return { max_minutes: Number.parseInt(words, 10) };
    return field === "種類" ? { dish_role: dishRoleOf(value) } : { q: value };
  },
});

const titlesOf = async (actor: HumanActor) =>
  (await searchRecipes(actor, {})).recipes.map(({ title }) => title);

type Listed = { 料理名: string; 種類: string; 時間: string; 材料: string };

Given("次のレシピがある", async ({ world }, table: DataTable) => {
  for (const { 料理名, 種類, 時間, 材料 } of table.hashes() as Listed[]) {
    await registerRecipe(world.person("翔"), {
      title: 料理名,
      dish_role: dishRoleOf(種類),
      servings: 2,
      minutes: Number(時間),
      ingredients: [{ name: 材料 }],
      steps: [],
    });
  }
});

When("{condition}で探す", async ({ world, scenario }, condition: Record<string, unknown>) => {
  const { recipes } = await searchRecipes(world.person("翔"), condition);
  scenario.found = recipes.map(({ title }) => title);
});

Then(/^(.+)が見つかる$/, async ({ scenario }, expected: string) => {
  // 例の並びは、登録した順とも名前の順とも決められないので、順は問わない
  expect(scenario.found!.toSorted()).toEqual(expected.split("、").toSorted());
});

When(
  "{person}が{int}人分のレシピ{quoted}を{dishRole}として登録する",
  async ({ world }, who: string, servings: number, title: string, dish_role: DishRole) => {
    const recipe = { title, dish_role, servings, ingredients: [], steps: [] };
    await registerRecipe(world.person(who), recipe);
  },
);

const idOf = async (actor: HumanActor, title: string): Promise<string> =>
  (await searchRecipes(actor, {})).recipes.find((recipe) => recipe.title === title)!.id;

async function addRecipe(world: World, title: string): Promise<string> {
  return (await registerRecipe(world.person("翔"), recipeInput({ title }))).id;
}

Given("{quoted}にレシピ{quoted}がある", async ({ world, scenario }, _: string, title: string) => {
  scenario.recipeId = await addRecipe(world, title);
});

When(
  "{person}が料理名を{quoted}に直す",
  async ({ world, scenario }, who: string, title: string) => {
    await updateRecipe(world.person(who), scenario.recipeId!, recipeInput({ title }));
  },
);

Given(
  "{date}の献立に、レシピ{quoted}を使っている",
  async ({ world, families }, date: string, title: string) => {
    const recipeId = await addRecipe(world, title);
    await families.addMeal(world.household("わが家"), { date, name: title, recipeId });
  },
);

When("{person}がレシピ{quoted}を消す", async ({ world }, who: string, title: string) => {
  const actor = world.person(who);
  await deleteRecipe(actor, await idOf(actor, title));
});

Then("{date}の献立は{quoted}のままである", async ({ world }, date: string, title: string) => {
  const { days } = await getMealPlan(world.person("翔"), { from: date, to: date });
  expect(days).toMatchObject([{ date, dishes: [{ name: title }] }]);
  expect(days[0]!.dishes).toHaveLength(1);
});

Then("レシピ一覧に{quoted}はない", async ({ world }, title: string) => {
  expect(await titlesOf(world.person("翔"))).not.toContain(title);
});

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
