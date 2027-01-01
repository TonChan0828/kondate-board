import { describe, expect, it } from "vitest";
import { draftOf, EMPTY_DRAFT, toRecipeInput } from "./draft";

const draft = (change = {}) => ({ ...EMPTY_DRAFT, title: "カレー", servings: "2", ...change });

describe("入力欄の内容を、登録の形に変える", () => {
  it("分量は数と単位に分け、何も書いていない任意の項目は省く", () => {
    const ingredients = [
      { name: "玉ねぎ", amount: "1/2個" },
      { name: "塩", amount: "少々" },
      { name: "水", amount: "" },
    ];
    expect(toRecipeInput(draft({ ingredients, steps: ["煮る。"] }))).toEqual({
      title: "カレー",
      dish_role: "main",
      servings: 2,
      minutes: undefined,
      source_url: undefined,
      tags: [],
      ingredients: [
        { name: "玉ねぎ", quantity: 0.5, unit: "個", raw_text: "1/2個" },
        { name: "塩", raw_text: "少々" },
        { name: "水" },
      ],
      steps: ["煮る。"],
    });
  });

  it.each([
    ["２", 2],
    [" 2 ", 2],
    ["", undefined],
    ["  ", undefined],
    ["二人", Number.NaN],
  ])("人数の %j は %s になる", (servings, expected) => {
    expect(toRecipeInput(draft({ servings }))).toMatchObject({ servings: expected });
  });
});

describe("登録済みのレシピを、入力欄に戻す", () => {
  it("何も変えずに保存すれば、同じ内容になる", () => {
    const recipe = {
      id: "1",
      title: "カレー",
      dish_role: "main" as const,
      servings: 2,
      minutes: null,
      tags: ["肉"],
      source_url: null,
      registered_via: "screen" as const,
      ingredients: [{ name: "玉ねぎ", quantity: 0.5, unit: "個", raw_text: "1/2個" }],
      steps: ["煮る。"],
    };
    expect(toRecipeInput(draftOf(recipe))).toEqual({
      title: "カレー",
      dish_role: "main",
      servings: 2,
      minutes: undefined,
      source_url: undefined,
      tags: ["肉"],
      ingredients: recipe.ingredients,
      steps: ["煮る。"],
    });
  });
});
