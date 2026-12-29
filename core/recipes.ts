import { z } from "zod";
import { withActor } from "@/lib/db/with-actor";
import type { ExternalActor } from "./actor";
import { dishRole } from "./meal-plan";
import { isStorable, parseInput, STORABLE_ERROR } from "./validation";

const LIMIT = 50;

export const recipeQuery = z.object({
  q: z
    .string()
    .trim()
    .max(100, { error: "100文字までにしてください" })
    .refine(isStorable, STORABLE_ERROR)
    .default("")
    .describe("料理名に含まれる言葉。省くと、登録済みのレシピを名前の順に返す"),
});

export const recipeList = z.object({
  recipes: z.array(
    z.object({
      id: z.string().describe("献立を提案するときの recipe_id"),
      title: z.string(),
      dish_role: dishRole,
      servings: z.number(),
      minutes: z.number().nullable(),
      source_url: z.string().nullable(),
    }),
  ),
  has_more: z.boolean().describe(`${LIMIT}件を超えて見つかったか。true なら言葉を足して絞り込む`),
});
export type RecipeList = z.infer<typeof recipeList>;

export async function searchRecipes(actor: ExternalActor, input: unknown): Promise<RecipeList> {
  const { q } = parseInput(recipeQuery, input);
  // like で探すと、言葉に含まれる % や _ が「何でもよい」の意味になってしまう
  const found = await withActor(
    actor,
    (tx) => tx<RecipeList["recipes"]>`
      select id, title, dish_role, servings, minutes, source_url
      from public.recipes
      where household_id = ${actor.householdId} and strpos(lower(title), lower(${q})) > 0
      order by title, id
      limit ${LIMIT + 1}`,
  );
  return { recipes: found.slice(0, LIMIT), has_more: found.length > LIMIT };
}
