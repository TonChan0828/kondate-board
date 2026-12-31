/** 1日分の正しい提案。変えたいところだけを上書きして使う。 */
export function proposalInput(overrides: Record<string, unknown> = {}) {
  return {
    schema_version: 1,
    request_id: "2026-12-28-a1",
    servings: 2,
    new_recipes: [
      {
        ref: "r1",
        title: "トマトの塩昆布和え",
        dish_role: "side",
        servings: 2,
        minutes: 5,
        source_url: "https://example.com/recipe",
        ingredients: [{ name: "トマト", quantity: 2, unit: "個", raw_text: "2個（中）" }],
        steps: ["トマトを切る。", "塩昆布とごま油で和える。"],
      },
    ],
    days: [
      {
        date: "2026-12-28",
        meal_type: "dinner",
        memo: "残ったキャベツは水曜に使い切ります。",
        dishes: [
          { dish_role: "main", name: "ぶりの照り焼き" },
          { dish_role: "side", recipe_ref: "r1" },
          { dish_role: "soup", name: "大根の味噌汁" },
        ],
      },
    ],
    ...overrides,
  };
}
