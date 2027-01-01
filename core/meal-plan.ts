import { z } from "zod";
import { withActor } from "@/lib/db/with-actor";
import type { ExternalActor } from "./actor";
import { isoDate, parseInput } from "./validation";

const MAX_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;

export const mealPlanQuery = z
  .object({
    from: isoDate.describe("最初の日。例: 2026-12-28"),
    to: isoDate.describe(`最後の日。この日も含む。from から数えて${MAX_DAYS}日まで`),
  })
  .superRefine(({ from, to }, context) => {
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
    if (days < 1) {
      context.addIssue({
        code: "custom",
        path: ["to"],
        message: "from と同じ日か、後の日にしてください",
      });
    } else if (days > MAX_DAYS) {
      context.addIssue({
        code: "custom",
        path: ["to"],
        message: `期間は${MAX_DAYS}日までにしてください`,
      });
    }
  });

export const mealType = z.enum(["breakfast", "lunch", "dinner"]);
export const dishRole = z.enum(["main", "side", "soup"]);
export type DishRole = z.infer<typeof dishRole>;

export const mealPlan = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      meal_type: mealType,
      dishes: z.array(
        z.object({
          dish_role: dishRole,
          name: z.string(),
          recipe_id: z.string().nullable(),
          servings: z.number(),
        }),
      ),
    }),
  ),
});
export type MealPlan = z.infer<typeof mealPlan>;

export async function getMealPlan(actor: ExternalActor, input: unknown): Promise<MealPlan> {
  const { from, to } = parseInput(mealPlanQuery, input);
  // date 型のまま受け取ると、実行する場所の時差で前後の日にずれる
  const days = await withActor(
    actor,
    (tx) => tx<MealPlan["days"]>`
      select date::text as date, meal_type,
        jsonb_agg(
          jsonb_build_object(
            'dish_role', dish_role, 'name', dish_name,
            'recipe_id', recipe_id, 'servings', servings
          )
          order by array_position(array['main', 'side', 'soup'], dish_role), position
        ) as dishes
      from public.meal_entries
      where household_id = ${actor.householdId} and date between ${from} and ${to}
      group by date, meal_type
      order by date, array_position(array['breakfast', 'lunch', 'dinner'], meal_type)`,
  );
  return { days: [...days] };
}
