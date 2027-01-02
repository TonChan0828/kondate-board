import { fromJsonSchema } from "@modelcontextprotocol/client";
import { expect } from "vitest";

type Sample = { answer: object; broken: object };

const day = { date: "2026-12-28", meal_type: "dinner" };
const dish = { dish_role: "main", name: "肉じゃが", recipe_id: null, servings: 2 };
const untitled = {
  id: "recipe-1",
  dish_role: "main",
  servings: 2,
  minutes: null,
  tags: ["肉"],
  source_url: null,
};
const unnumbered = {
  request_id: "request-1",
  status: "pending",
  created_at: "2026-12-28T00:00:00.000Z",
};

/** 外に返すものの見本。broken は、あるはずの項目が1つ欠けている。 */
export const samples = {
  mealPlan: { answer: { days: [{ ...day, dishes: [dish] }] }, broken: { days: [day] } },
  recipes: {
    answer: { recipes: [{ ...untitled, title: "キーマカレー" }], has_more: false },
    broken: { recipes: [untitled], has_more: false },
  },
  proposal: {
    answer: { proposal: { ...unnumbered, id: "proposal-1" } },
    broken: { proposal: unnumbered },
  },
  error: {
    answer: {
      error: { code: "invalid", message: "誤り", issues: [{ path: "days", message: "空" }] },
    },
    broken: { error: { code: "invalid" } },
  },
} satisfies Record<string, Sample>;

function withAddedFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withAddedFields);
  if (typeof value !== "object" || value === null) return value;
  const fields = Object.entries(value).map(([key, item]) => [key, withAddedFields(item)]);
  return { ...Object.fromEntries(fields), added_later: "あとから増えた項目" };
}

/** この定義を覚えている相手が、項目の増えた返事を読めて、欠けた返事は誤りとわかること。 */
export async function expectToAllowOnlyAdditions(
  schema: Parameters<typeof fromJsonSchema>[0],
  { answer, broken }: Sample,
): Promise<void> {
  const check = fromJsonSchema(schema)["~standard"];
  expect(await check.validate(answer)).not.toHaveProperty("issues");
  expect(await check.validate(withAddedFields(answer))).not.toHaveProperty("issues");
  expect(await check.validate(broken)).toHaveProperty("issues");
}
