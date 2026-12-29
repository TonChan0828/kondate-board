import { describe, expect, it } from "vitest";
import { proposalInput as valid } from "@/tests/support/proposal";
import { AppError, type Issue } from "./errors";
import { proposalInput } from "./proposals";
import { parseInput } from "./validation";

function issuesOf(input: unknown): Issue[] {
  try {
    parseInput(proposalInput, input);
    return [];
  } catch (error) {
    if (error instanceof AppError) return error.issues ?? [];
    throw error;
  }
}

const pathsOf = (input: unknown) => issuesOf(input).map(({ path }) => path);

const days = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, "0")}`,
    dishes: [{ dish_role: "main", name: "カレー" }],
  }));
const withDish = (dish: object) => valid({ days: [{ date: "2026-12-28", dishes: [dish] }] });
const withRecipe = (change: object) =>
  valid({ new_recipes: [{ ...valid().new_recipes[0], ...change }] });

describe("提案の日数", () => {
  it.each([1, 7])("%d日分は受け付ける", (count) => {
    expect(pathsOf(valid({ days: days(count) }))).toEqual([]);
  });

  it.each([0, 8])("%d日分は受け付けない", (count) => {
    expect(pathsOf(valid({ days: days(count) }))).toEqual(["days"]);
  });
});

describe("1品の指定", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it.each([
    ["登録済みのレシピ", { recipe_id: id }],
    ["新しいレシピ", { recipe_ref: "r1" }],
    ["料理名", { name: "カレー" }],
  ])("%s だけなら受け付ける", (_, reference) => {
    expect(pathsOf(withDish({ dish_role: "main", ...reference }))).toEqual([]);
  });

  it.each([
    ["どれもない", {}],
    ["レシピと料理名の両方がある", { recipe_id: id, name: "カレー" }],
    ["3つともある", { recipe_id: id, recipe_ref: "r1", name: "カレー" }],
  ])("%s なら受け付けない", (_, reference) => {
    expect(pathsOf(withDish({ dish_role: "main", ...reference }))).toEqual(["days.0.dishes.0"]);
  });

  it("料理のない日は受け付けない", () => {
    expect(pathsOf(valid({ days: [{ date: "2026-12-28", dishes: [] }] }))).toEqual([
      "days.0.dishes",
    ]);
  });
});

describe("省いた項目", () => {
  it("食事の区分を省くと夕食、新しいレシピを省くとなしになる", () => {
    const parsed = parseInput(proposalInput, {
      schema_version: 1,
      request_id: "a",
      servings: 2,
      days: days(1),
    });
    expect(parsed.days[0]!.meal_type).toBe("dinner");
    expect(parsed.new_recipes).toEqual([]);
  });
});

describe("項目ごとの誤り", () => {
  it.each([
    ["未対応の形式", valid({ schema_version: 2 }), "schema_version"],
    ["番号がない", valid({ request_id: undefined }), "request_id"],
    ["番号が空白だけ", valid({ request_id: "  " }), "request_id"],
    ["番号が101文字", valid({ request_id: "a".repeat(101) }), "request_id"],
    ["人数が0", valid({ servings: 0 }), "servings"],
    ["人数が小数", valid({ servings: 1.5 }), "servings"],
    ["人数がDBに入らない大きさ", valid({ servings: 32_768 }), "servings"],
    ["存在しない日", valid({ days: [{ ...days(1)[0], date: "2026-02-30" }] }), "days.0.date"],
    [
      "料理名が201文字",
      withDish({ dish_role: "main", name: "あ".repeat(201) }),
      "days.0.dishes.0.name",
    ],
    [
      "知らない料理の役割",
      withDish({ dish_role: "dessert", name: "プリン" }),
      "days.0.dishes.0.dish_role",
    ],
    [
      "開くと動くリンク",
      withRecipe({ source_url: "javascript:alert(1)" }),
      "new_recipes.0.source_url",
    ],
    ["リンクでない文字", withRecipe({ source_url: "レシピ本" }), "new_recipes.0.source_url"],
    [
      "DBに保存できない文字を含むリンク",
      withRecipe({ source_url: "https://example.com/\u0000" }),
      "new_recipes.0.source_url",
    ],
    [
      "壊れた絵文字を含むリンク",
      withRecipe({ source_url: "https://example.com/\ud83c" }),
      "new_recipes.0.source_url",
    ],
    ["西暦0年", valid({ days: [{ ...days(1)[0], date: "0000-01-01" }] }), "days.0.date"],
    [
      "DBに保存できない文字",
      withDish({ dish_role: "main", name: "カ\u0000レー" }),
      "days.0.dishes.0.name",
    ],
    ["壊れた絵文字", withDish({ dish_role: "main", name: "カレー\ud83c" }), "days.0.dishes.0.name"],
  ])("%s なら、その場所を知らせる", (_, input, path) => {
    expect(pathsOf(input)).toEqual([path]);
  });

  it("全体の形が違うときも、誤りとして知らせる", () => {
    for (const input of [null, "献立", [], 1]) expect(issuesOf(input)).toHaveLength(1);
  });

  it.each([
    ["番号が100文字", valid({ request_id: "a".repeat(100) })],
    ["料理名が200文字", withDish({ dish_role: "main", name: "あ".repeat(200) })],
    ["絵文字を含む料理名", withDish({ dish_role: "main", name: "カレー🍛" })],
    ["記号を含む料理名", withDish({ dish_role: "main", name: `"O'Brien" <b>\\; --` })],
  ])("%s は受け付ける", (_, input) => {
    expect(pathsOf(input)).toEqual([]);
  });
});
