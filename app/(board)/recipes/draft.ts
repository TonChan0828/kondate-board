import { amountText, parseAmount } from "@/core/ingredient-amount";
import type { Recipe } from "@/core/recipes";

/** 入力欄の内容。どの欄も、書かれた文字のまま持つ。 */
export type RecipeDraft = {
  title: string;
  dish_role: string;
  servings: string;
  minutes: string;
  source_url: string;
  tags: string[];
  ingredients: { name: string; amount: string }[];
  steps: string[];
};

export const EMPTY_DRAFT: RecipeDraft = {
  title: "",
  dish_role: "main",
  servings: "",
  minutes: "",
  source_url: "",
  tags: [],
  ingredients: [{ name: "", amount: "" }],
  steps: [""],
};

export function draftOf(recipe: Recipe): RecipeDraft {
  return {
    title: recipe.title,
    dish_role: recipe.dish_role,
    servings: String(recipe.servings),
    minutes: recipe.minutes === null ? "" : String(recipe.minutes),
    source_url: recipe.source_url ?? "",
    tags: recipe.tags,
    ingredients: recipe.ingredients.map((ingredient) => ({
      name: ingredient.name,
      amount: amountText(ingredient),
    })),
    steps: recipe.steps,
  };
}

/** 登録の形に変える。正しいかどうかは、ほかの入口と同じ検査に任せる。 */
export function toRecipeInput(draft: RecipeDraft) {
  return {
    title: draft.title,
    dish_role: draft.dish_role,
    servings: numberIn(draft.servings),
    minutes: numberIn(draft.minutes),
    source_url: draft.source_url.trim() || undefined,
    tags: draft.tags,
    ingredients: draft.ingredients.map(({ name, amount }) => ({ name, ...parseAmount(amount) })),
    steps: draft.steps,
  };
}

/** 全角の数字も数として読む。 */
function numberIn(text: string): number | undefined {
  const plain = text.normalize("NFKC").trim();
  return plain ? Number(plain) : undefined;
}
