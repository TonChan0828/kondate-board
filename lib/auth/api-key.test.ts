import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey, readApiKey } from "./api-key";

const key = `kdt_${"a".repeat(43)}`;

describe("APIキーを読み取る", () => {
  it.each([`Bearer ${key}`, `bearer ${key}`, `BEARER ${key}`, `Bearer   ${key}`])(
    "Bearer の後ろのキーを取り出す: %s",
    (header) => {
      expect(readApiKey(header)).toBe(key);
    },
  );

  it.each([
    ["ヘッダーがない", null],
    ["空", ""],
    ["Bearer だけ", "Bearer "],
    ["別の方式", `Basic ${key}`],
    ["前置きがない", `Bearer ${"a".repeat(47)}`],
    ["前置きが大文字", `Bearer KDT_${"a".repeat(43)}`],
    ["1文字短い", `Bearer ${key.slice(0, -1)}`],
    ["1文字長い", `Bearer ${key}a`],
    ["使えない文字を含む", `Bearer kdt_${"a".repeat(42)}'`],
    ["2つ並んでいる", `Bearer ${key} ${key}`],
  ])("%s なら、キーがないものとして扱う", (_, header) => {
    expect(readApiKey(header)).toBeNull();
  });
});

describe("APIキーを作る", () => {
  it("読み取れる形で、毎回違うキーを作る", () => {
    const [first, second] = [generateApiKey(), generateApiKey()];
    expect(readApiKey(`Bearer ${first}`)).toBe(first);
    expect(first).not.toBe(second);
  });

  it("ハッシュは同じキーなら同じで、キーそのものを含まない", () => {
    expect(hashApiKey(key)).toBe(hashApiKey(key));
    expect(hashApiKey(key)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey(key)).not.toBe(hashApiKey(`${key.slice(0, -1)}b`));
  });
});
