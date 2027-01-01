/** 手入力で登録する、正しいレシピ。変えたいところだけを上書きして使う。 */
export function recipeInput(overrides: Record<string, unknown> = {}) {
  return {
    title: "豚の生姜焼き",
    dish_role: "main",
    servings: 2,
    minutes: 25,
    tags: ["肉"],
    source_url: "https://example.com/shogayaki",
    ingredients: [
      { name: "豚ロース薄切り", quantity: 250, unit: "g", raw_text: "250g" },
      { name: "玉ねぎ", quantity: 0.5, unit: "個", raw_text: "1/2個" },
      { name: "塩", raw_text: "少々" },
    ],
    steps: ["しょうがをすりおろし、調味料と混ぜる。", "豚肉と玉ねぎを炒める。"],
    ...overrides,
  };
}
