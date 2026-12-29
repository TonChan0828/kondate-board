import { z } from "zod";
import { withActor } from "@/lib/db/with-actor";
import type { ExternalActor } from "./actor";
import { dishRole, mealType } from "./meal-plan";
import { isoDate, parseInput } from "./validation";

const servings = z.int().positive();

const newRecipe = z.object({
  ref: z.string(),
  title: z.string(),
  dish_role: dishRole,
  servings,
  minutes: z.int().positive().optional(),
  source_url: z.string().optional(),
  ingredients: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().optional(),
      unit: z.string().optional(),
      raw_text: z.string().optional(),
    }),
  ),
  steps: z.array(z.string()),
});

const dish = z.object({
  dish_role: dishRole,
  recipe_id: z.uuid().optional(),
  recipe_ref: z.string().optional(),
  name: z.string().optional(),
  servings: servings.optional(),
});

const day = z.object({
  date: isoDate,
  meal_type: mealType.default("dinner"),
  memo: z.string().optional(),
  dishes: z.array(dish),
});

export const proposalInput = z.object({
  schema_version: z.literal(1),
  request_id: z.string(),
  servings,
  new_recipes: z.array(newRecipe).default([]),
  days: z.array(day),
});

export type Proposal = { id: string; request_id: string; status: "pending"; created_at: Date };

export async function proposeMealPlan(
  actor: ExternalActor,
  input: unknown,
): Promise<{ proposal: Proposal; created: boolean }> {
  const payload = parseInput(proposalInput, input);
  const [proposal] = await withActor(
    actor,
    (tx) => tx<Proposal[]>`
      insert into public.meal_proposals
        (household_id, source, created_by, client_id, request_id, schema_version, payload)
      values (${actor.householdId}, ${actor.source}, ${actor.userId}, ${actor.clientId},
        ${payload.request_id}, ${payload.schema_version}, ${tx.json(payload)})
      returning id, request_id, status, created_at`,
  );
  return { proposal: proposal!, created: true };
}
