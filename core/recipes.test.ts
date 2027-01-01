import { describe, expect, it } from "vitest";
import { recipeInput } from "@/tests/support/recipe";
import { AppError, type Issue } from "./errors";
import { recipeContent } from "./recipes";
import { parseInput } from "./validation";

function issuesOf(change: Record<string, unknown>): Issue[] {
  try {
    parseInput(recipeContent, recipeInput(change));
    return [];
  } catch (error) {
    if (error instanceof AppError) return error.issues ?? [];
    throw error;
  }
}

const ingredients = (count: number) => Array.from({ length: count }, () => ({ name: "塩" }));
const steps = (count: number) => Array.from({ length: count }, () => "混ぜる。");

describe("登録できるレシピ", () => {
  it.each([
    ["1人分", { servings: 1 }],
    ["DB に入る最大の人数", { servings: 32_767 }],
    ["時間なし", { minutes: undefined }],
    ["1分", { minutes: 1 }],
    ["DB に入る最大の時間", { minutes: 32_767 }],
    ["材料も手順もない", { ingredients: [], steps: [] }],
    ["材料が1個と手順が1個", { ingredients: ingredients(1), steps: steps(1) }],
    ["材料が100個と手順が50個", { ingredients: ingredients(100), steps: steps(50) }],
    ["料理名が200文字", { title: "あ".repeat(200) }],
    ["タグなし", { tags: undefined }],
    ["決めたタグのすべて", { tags: ["肉", "魚", "野菜", "麺", "豆腐", "行事", "作り置き"] }],
    ["リンクなし", { source_url: undefined }],
  ])("%s", (_, change) => {
    expect(issuesOf(change)).toEqual([]);
  });
});

describe("登録できないレシピは、直す場所がわかる", () => {
  it.each<[string, Record<string, unknown>, string]>([
    ["0人分", { servings: 0 }, "servings"],
    ["小数の人数", { servings: 1.5 }, "servings"],
    ["DB に入らない人数", { servings: 32_768 }, "servings"],
    ["0分", { minutes: 0 }, "minutes"],
    ["DB に入らない時間", { minutes: 32_768 }, "minutes"],
    ["材料が101個", { ingredients: ingredients(101) }, "ingredients"],
    ["手順が51個", { steps: steps(51) }, "steps"],
    ["材料の名前がない", { ingredients: [{ name: " " }] }, "ingredients.0.name"],
    ["料理名が空白だけ", { title: " " }, "title"],
    ["料理名が201文字", { title: "あ".repeat(201) }, "title"],
    ["保存できない文字", { title: "カ\u0000レー" }, "title"],
    ["決めていないタグ", { tags: ["お肉"] }, "tags.0"],
    ["開くと動くリンク", { source_url: "javascript:alert(1)" }, "source_url"],
  ])("%s", (_, change, path) => {
    expect(issuesOf(change).map((issue) => issue.path)).toEqual([path]);
  });

  it("人数や時間の誤りは、直し方を日本語の文で伝える", () => {
    const messageOf = (change: Record<string, unknown>) => issuesOf(change)[0]!.message;
    expect(messageOf({ servings: undefined })).toBe("何人分かを入れてください");
    expect(messageOf({ servings: 1.5 })).toBe("整数にしてください");
    expect(messageOf({ minutes: 0 })).toBe("1以上にしてください");
    expect(messageOf({ minutes: 32_768 })).toBe("32767以下にしてください");
  });
});
