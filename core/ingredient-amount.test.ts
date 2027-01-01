import { describe, expect, it } from "vitest";
import { amountText, parseAmount } from "./ingredient-amount";

describe("分量の書き方から、数と単位を読み取る", () => {
  it.each<[string, number, string | undefined]>([
    ["250g", 250, "g"],
    ["0.5本", 0.5, "本"],
    ["1/2個", 0.5, "個"],
    ["1と1/2本", 1.5, "本"],
    ["1 1/2本", 1.5, "本"],
    ["½個", 0.5, "個"],
    ["２個", 2, "個"],
    ["１／２個", 0.5, "個"],
    ["1,000g", 1000, "g"],
    ["200㎖", 200, "ml"],
    ["3 枚", 3, "枚"],
    ["2", 2, undefined],
    ["大さじ2", 2, "大さじ"],
    ["大さじ1と1/2", 1.5, "大さじ"],
    ["小さじ 1/2", 0.5, "小さじ"],
    ["大さじ2杯", 2, "大さじ"],
    ["カップ1", 1, "カップ"],
    ["2カップ", 2, "カップ"],
    ["2個（中）", 2, "個"],
    ["1袋(200g)", 1, "袋"],
  ])("%s", (text, quantity, unit) => {
    expect(parseAmount(text)).toEqual({ quantity, unit, raw_text: text });
  });

  it("前後の空白は、元の書き方にも残さない", () => {
    expect(parseAmount("  250g ")).toEqual({ quantity: 250, unit: "g", raw_text: "250g" });
  });
});

describe("量がはっきりしない書き方は、数にせず、元の書き方だけを残す", () => {
  it.each([
    "少々",
    "適量",
    "半分",
    "2〜3個",
    "2～3個",
    "2-3個",
    "約100g",
    "100gくらい",
    "1本弱",
    "1/0個",
    "0個",
    "0/2個",
    "-1個",
    "大さじ2と小さじ1",
    "1個と1/2",
    "1個半",
    "10²",
    "1₂本",
    "½2本",
    "1①個",
    "1カップ半",
    "大さじ2個",
    "1,00g",
    "9".repeat(400),
    `1${"個".repeat(21)}`,
  ])("%s", (text) => {
    expect(parseAmount(text)).toEqual({ raw_text: text });
  });

  it.each(["", "  "])("何も書かれていなければ、何も残さない: %j", (text) => {
    expect(parseAmount(text)).toEqual({});
  });
});

describe("整数のすぐあとに分数の文字が続くとき", () => {
  it.each([
    ["1½本", 1.5, "本"],
    ["１½個", 1.5, "個"],
    ["2¼カップ", 2.25, "カップ"],
    ["大さじ1½", 1.5, "大さじ"],
    ["1 ⅓個", 1 + 1 / 3, "個"],
    ["1¹⁄₂本", 1.5, "本"],
    ["1⅟₂本", 1.5, "本"],
  ])("%s は %f", (text, quantity, unit) => {
    expect(parseAmount(text)).toEqual({ quantity, unit, raw_text: text });
  });
});

describe("保存できる長さ", () => {
  it.each([
    [200, { quantity: 1, unit: "個" }],
    [201, {}],
  ])("%d 文字なら、数として読むのは保存できる長さまで", (length, expected) => {
    const raw_text = `1${" ".repeat(length - 2)}個`;
    expect(parseAmount(raw_text)).toEqual({ ...expected, raw_text });
  });
});

describe("分量を表示する", () => {
  it.each([
    [{ quantity: 0.5, unit: "個", raw_text: "1/2個" }, "1/2個"],
    [{ quantity: 250, unit: "g", raw_text: null }, "250g"],
    [{ quantity: 2, unit: "大さじ", raw_text: null }, "大さじ2"],
    [{ quantity: 2, unit: null, raw_text: null }, "2"],
    [{ quantity: null, unit: null, raw_text: null }, ""],
  ])("%j は「%s」", (amount, text) => {
    expect(amountText(amount)).toBe(text);
  });
});
