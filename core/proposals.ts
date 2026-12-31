import { z } from "zod";
import { withActor } from "@/lib/db/with-actor";
import type { ExternalActor } from "./actor";
import { AppError } from "./errors";
import { dishRole, mealType } from "./meal-plan";
import { isoDate, isStorable, parseInput, STORABLE_ERROR, text } from "./validation";

const SMALLINT_MAX = 32_767;
const count = z.int().positive().max(SMALLINT_MAX);
const title = text(200);

const newRecipe = z.object({
  ref: text(50).describe("days の recipe_ref から指すための、この提案の中だけの名前。例: r1"),
  title,
  dish_role: dishRole,
  servings: count.describe("この材料で何人分か"),
  minutes: count.optional().describe("作るのにかかる分"),
  source_url: z
    .url({ protocol: /^https?$/, error: "http か https のリンクにしてください" })
    .max(2000)
    .refine(isStorable, STORABLE_ERROR)
    .optional()
    .describe("元のレシピのリンク。開けなかったリンクは入れない"),
  ingredients: z
    .array(
      z.object({
        name: title,
        quantity: z.number().positive().optional().describe("数えられない量なら省く"),
        unit: text(20).optional(),
        raw_text: title.optional().describe("元の書き方。例: 2個（中）"),
      }),
    )
    .max(100),
  steps: z.array(text(1000)).max(50).describe("自分の言葉で短くまとめた手順"),
});

/** 1品の書き方。このうち1つだけを使う。 */
const REFERENCES = ["recipe_id", "recipe_ref", "name"] as const;

const dish = z
  .object({
    dish_role: dishRole.describe("main は主菜、side は副菜、soup は汁物"),
    recipe_id: z.uuid().optional().describe("登録済みレシピのID"),
    recipe_ref: text(50).optional().describe("new_recipes の ref"),
    name: title.optional().describe("レシピがないときの料理名"),
    servings: count.optional().describe("全体の servings と違うときだけ書く"),
  })
  .refine((value) => REFERENCES.filter((field) => value[field] !== undefined).length === 1, {
    error: "recipe_id・recipe_ref・name のうち、どれか1つだけを書いてください",
  })
  // refine の条件は、AI に渡す仕様書には出ない
  .meta({ oneOf: REFERENCES.map((field) => ({ required: [field] })) });

const day = z.object({
  date: isoDate,
  meal_type: mealType.default("dinner").describe("省くと夕食"),
  memo: text(500).optional(),
  dishes: z.array(dish).min(1, { error: "料理を1品以上入れてください" }).max(20),
});

export const proposalInput = z.object({
  schema_version: z.literal(1),
  request_id: text(100).describe(
    "提案ごとに変える番号。同じ番号で送り直すと、新しく作らずに前の結果を返す",
  ),
  servings: count.describe("基本の人数"),
  new_recipes: z.array(newRecipe).max(50).default([]).describe("まだ登録されていないレシピ"),
  days: z
    .array(day)
    .min(1, { error: "1日分以上にしてください" })
    .max(7, { error: "7日分までにしてください" }),
});

const proposal = z.object({
  id: z.string(),
  request_id: z.string(),
  status: z.enum(["pending", "accepted", "dismissed"]).describe("pending は、本人の確認待ち"),
  created_at: z.iso.datetime(),
});
export const proposalResult = z.object({ proposal });
export type Proposal = z.infer<typeof proposal>;

type ProposalRow = Omit<Proposal, "created_at"> & { created_at: Date };

const toProposal = ({ id, request_id, status, created_at }: ProposalRow): Proposal => ({
  id,
  request_id,
  status,
  created_at: created_at.toISOString(),
});

export async function proposeMealPlan(
  actor: ExternalActor,
  input: unknown,
): Promise<{ proposal: Proposal; created: boolean }> {
  const payload = parseInput(proposalInput, input);
  return withActor(actor, async (tx) => {
    // 先に探してから追加すると、同時に届いた2つがどちらも「まだない」と判断してしまう
    const [added] = await tx<ProposalRow[]>`
      insert into public.meal_proposals
        (household_id, source, created_by, client_id, request_id, schema_version, payload)
      values (${actor.householdId}, ${actor.source}, ${actor.userId}, ${actor.clientId},
        ${payload.request_id}, ${payload.schema_version}, ${tx.json(payload)})
      on conflict (household_id, created_by, client_id, request_id) do nothing
      returning id, request_id, status, created_at`;
    if (added) return { proposal: toProposal(added), created: true };

    const [previous] = await tx<(ProposalRow & { is_same: boolean })[]>`
      select id, request_id, status, created_at, payload = ${tx.json(payload)} as is_same
      from public.meal_proposals
      where household_id = ${actor.householdId} and created_by = ${actor.userId}
        and client_id = ${actor.clientId} and request_id = ${payload.request_id}`;
    if (!previous) throw new Error("the conflicting proposal is not readable");
    if (!previous.is_same) {
      throw new AppError("invalid", "この番号は、別の内容の提案で使われています。", [
        { path: "request_id", message: "別の番号に変えて送り直してください" },
      ]);
    }
    return { proposal: toProposal(previous), created: false };
  });
}
