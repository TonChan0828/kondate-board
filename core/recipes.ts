import { z } from "zod";
import { withActor, type Tx } from "@/lib/db/with-actor";
import type { Actor, HumanActor } from "./actor";
import { AppError } from "./errors";
import { dishRole, type DishRole } from "./meal-plan";
import { RECIPE_TAGS } from "./recipe-tags";
import { count, isStorable, parseInput, SMALLINT_MAX, STORABLE_ERROR, text } from "./validation";

export const RECIPES_PER_PAGE = 50;

const recipeTag = z.enum(RECIPE_TAGS);

/** レシピ1件の中身。手入力でも AI の提案でも、同じ検査を通す。 */
export const recipeContent = z.object({
  title: text(200),
  dish_role: dishRole,
  servings: count("何人分かを入れてください").describe("この材料で何人分か"),
  minutes: count().optional().describe("作るのにかかる分"),
  // 初期値は入れない。入れると、前に届いた提案の送り直しが「違う内容」になる
  tags: z.array(recipeTag).max(10).optional(),
  source_url: z
    .url({ protocol: /^https?$/, error: "http か https のリンクにしてください" })
    .max(2000, { error: "2000文字までにしてください" })
    .refine(isStorable, STORABLE_ERROR)
    .optional()
    .describe("元のレシピのリンク。開けなかったリンクは入れない"),
  ingredients: z
    .array(
      z.object({
        name: text(200),
        quantity: z.number().positive().optional().describe("数えられない量なら省く"),
        unit: text(20).optional(),
        raw_text: text(200).optional().describe("元の書き方。例: 2個（中）"),
      }),
    )
    .max(100, { error: "材料は100個までにしてください" }),
  steps: z
    .array(text(1000))
    .max(50, { error: "手順は50個までにしてください" })
    .describe("自分の言葉で短くまとめた手順"),
});
type RecipeContent = z.infer<typeof recipeContent>;

/** URL の条件は文字で届くので、数に読み替えてから検査する。 */
const wholeNumber = () =>
  z.coerce.number({ error: "数を入れてください" }).int({ error: "整数にしてください" });

export const recipeQuery = z.object({
  q: z
    .string()
    .trim()
    .max(100, { error: "100文字までにしてください" })
    .refine(isStorable, STORABLE_ERROR)
    .default("")
    .describe("料理名か材料に含まれる言葉。省くと、登録済みのレシピを新しい順に返す"),
  dish_role: dishRole.optional().describe("main は主菜、side は副菜、soup は汁物"),
  max_minutes: wholeNumber()
    .positive({ error: "1以上にしてください" })
    .max(SMALLINT_MAX, { error: `${SMALLINT_MAX}以下にしてください` })
    .optional()
    .describe("この分数以内で作れるもの。時間のわからないレシピは出ない"),
  tag: recipeTag.optional().describe("レシピに付けた印"),
  offset: wholeNumber()
    .min(0, { error: "0以上にしてください" })
    .max(1_000_000)
    .default(0)
    .describe(`何件目から返すか。続きを読むときは、前の値に ${RECIPES_PER_PAGE} を足す`),
});

export const recipeList = z.object({
  recipes: z.array(
    z.object({
      id: z.string().describe("献立を提案するときの recipe_id"),
      title: z.string(),
      dish_role: dishRole,
      servings: z.number(),
      minutes: z.number().nullable(),
      tags: z.array(z.string()),
      source_url: z.string().nullable(),
    }),
  ),
  has_more: z
    .boolean()
    .describe(
      `続きがあるか。1回に返すのは${RECIPES_PER_PAGE}件まで。true なら条件を足すか offset を進める`,
    ),
});
export type RecipeList = z.infer<typeof recipeList>;

/** limit は画面だけが変える。API と MCP は、いつも同じ件数ずつ返す。 */
export async function searchRecipes(
  actor: Actor,
  input: unknown,
  limit = RECIPES_PER_PAGE,
): Promise<RecipeList> {
  const { q, dish_role, max_minutes, tag, offset } = parseInput(recipeQuery, input);
  const found = await withActor(actor, (tx) => {
    // like で探すと、言葉に含まれる % や _ が「何でもよい」の意味になってしまう
    const contains = (column: string) => tx`strpos(lower(${tx(column)}), lower(${q})) > 0`;
    return tx<RecipeList["recipes"]>`
      select id, title, dish_role, servings, minutes, tags, source_url
      from public.recipes r
      where household_id = ${actor.householdId}
        and (${contains("r.title")} or exists (
          select 1 from public.recipe_ingredients i
          where i.recipe_id = r.id and ${contains("i.name")}
        ))
        ${dish_role ? tx`and dish_role = ${dish_role}` : tx``}
        ${max_minutes ? tx`and minutes <= ${max_minutes}` : tx``}
        ${tag ? tx`and ${tag} = any(tags)` : tx``}
      order by created_at desc, id
      limit ${limit + 1} offset ${offset}`;
  });
  return { recipes: found.slice(0, limit), has_more: found.length > limit };
}

export type Recipe = {
  id: string;
  title: string;
  dish_role: DishRole;
  servings: number;
  minutes: number | null;
  tags: string[];
  source_url: string | null;
  registered_via: "screen";
  ingredients: {
    name: string;
    quantity: number | null;
    unit: string | null;
    raw_text: string | null;
  }[];
  steps: string[];
};

/** 別の家族のレシピも、存在しないレシピと同じく null にする。あるかどうかも知らせない。 */
export async function getRecipe(actor: Actor, id: string): Promise<Recipe | null> {
  if (!isRecipeId(id)) return null;
  const [recipe] = await withActor(
    actor,
    (tx) => tx<Recipe[]>`
      select id, title, dish_role, servings, minutes, tags, source_url, registered_via,
        (
          select coalesce(jsonb_agg(
            jsonb_build_object(
              'name', i.name, 'quantity', i.quantity, 'unit', i.unit, 'raw_text', i.raw_text
            ) order by i.position
          ), '[]')
          from public.recipe_ingredients i where i.recipe_id = r.id
        ) as ingredients,
        (
          select coalesce(jsonb_agg(s.body order by s.position), '[]')
          from public.recipe_steps s where s.recipe_id = r.id
        ) as steps
      from public.recipes r
      where household_id = ${actor.householdId} and id = ${id}`,
  );
  return recipe ?? null;
}

/** 同じ家族に、同じリンクのレシピがすでにある。 */
export class DuplicateLinkError extends AppError {
  constructor(readonly existingId: string | undefined) {
    super("invalid", "このリンクのレシピは登録済みです。", [
      { path: "source_url", message: "このリンクのレシピは登録済みです" },
    ]);
  }
}

export async function registerRecipe(actor: HumanActor, input: unknown): Promise<{ id: string }> {
  const recipe = parseInput(recipeContent, input);
  return reportDuplicateLink(actor, recipe.source_url, async (tx) => {
    const columns = {
      household_id: actor.householdId,
      created_by: actor.userId,
      ...columnsOf(recipe),
    };
    const [added] = await tx<{ id: string }[]>`
      insert into public.recipes ${tx(columns)} returning id`;
    await addDetails(tx, actor.householdId, added!.id, recipe);
    return { id: added!.id };
  });
}

const columnsOf = ({ title, dish_role, servings, minutes, tags, source_url }: RecipeContent) => ({
  title,
  dish_role,
  servings,
  minutes: minutes ?? null,
  tags: [...new Set(tags)],
  source_url: source_url ?? null,
});

async function addDetails(
  tx: Tx,
  household_id: string,
  recipe_id: string,
  { ingredients, steps }: RecipeContent,
): Promise<void> {
  const ingredientRows = ingredients.map(({ name, quantity, unit, raw_text }, position) => ({
    household_id,
    recipe_id,
    position,
    name,
    quantity: quantity ?? null,
    unit: unit ?? null,
    raw_text: raw_text ?? null,
  }));
  const stepRows = steps.map((body, position) => ({ household_id, recipe_id, position, body }));
  // 0行の insert は、文として成り立たない
  if (ingredientRows.length > 0) {
    await tx`insert into public.recipe_ingredients ${tx(ingredientRows)}`;
  }
  if (stepRows.length > 0) await tx`insert into public.recipe_steps ${tx(stepRows)}`;
}

/** 先に探してから書くと、同時に届いた2つがどちらも通ってしまう。DB の制約に任せ、失敗を読み替える。 */
async function reportDuplicateLink<T>(
  actor: HumanActor,
  link: string | undefined,
  write: (tx: Tx) => Promise<T>,
): Promise<T> {
  try {
    return await withActor(actor, write);
  } catch (error) {
    if (!link || !isDuplicateLink(error)) throw error;
    const [existing] = await withActor(
      actor,
      (tx) => tx<{ id: string }[]>`
        select id from public.recipes
        where household_id = ${actor.householdId} and source_url = ${link}`,
    );
    throw new DuplicateLinkError(existing?.id);
  }
}

function isDuplicateLink(error: unknown): boolean {
  const { code, constraint_name } = error as { code?: string; constraint_name?: string };
  return code === "23505" && constraint_name === "recipes_source_url_key";
}

export async function updateRecipe(actor: HumanActor, id: string, input: unknown): Promise<void> {
  const recipe = parseInput(recipeContent, input);
  await writeTo(actor, id, () =>
    reportDuplicateLink(actor, recipe.source_url, async (tx) => {
      const { count } = await tx`
        update public.recipes set ${tx(columnsOf(recipe))}, updated_at = now()
        where household_id = ${actor.householdId} and id = ${id}`;
      if (count === 0) return 0;
      await tx`delete from public.recipe_ingredients where recipe_id = ${id}`;
      await tx`delete from public.recipe_steps where recipe_id = ${id}`;
      await addDetails(tx, actor.householdId, id, recipe);
      return count;
    }),
  );
}

export async function deleteRecipe(actor: HumanActor, id: string): Promise<void> {
  await writeTo(actor, id, () =>
    withActor(actor, async (tx) => {
      const { count } = await tx`
        delete from public.recipes where household_id = ${actor.householdId} and id = ${id}`;
      return count;
    }),
  );
}

/** write は、変えた件数を返す。RLS が断ったときも0件になるので、あとから読んで理由を分ける。 */
async function writeTo(actor: HumanActor, id: string, write: () => Promise<number>): Promise<void> {
  if (isRecipeId(id) && (await write()) > 0) return;
  throw (await getRecipe(actor, id))
    ? new AppError("forbidden", "この操作は許可されていません。")
    : new AppError("invalid", "このレシピは消されています。");
}

/** 番号の形でない文字を DB に渡すと、「ない」ではなく失敗になる。 */
const isRecipeId = (id: string) => z.uuid().safeParse(id).success;
