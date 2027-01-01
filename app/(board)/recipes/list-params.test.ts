import { describe, expect, it } from "vitest";
import { listHref, readListParams } from "./list-params";

describe("URL に残した一覧の条件", () => {
  it("知っている条件だけを読み、空の条件と、2つ書かれた条件は無視する", () => {
    expect(
      readListParams({ q: "豚", tag: "", dish_role: ["main", "side"], other: "x", pages: "2" }),
    ).toEqual({ query: { q: "豚" }, pages: 2 });
  });

  it.each([undefined, "", "0", "-1", "1.5", "abc"])("ページ数が %j なら1にする", (pages) => {
    expect(readListParams({ pages }).pages).toBe(1);
  });

  it.each(["20", "21", "999"])("ページ数が %s なら、見せられる上限の20にする", (pages) => {
    expect(readListParams({ pages }).pages).toBe(20);
  });

  it("条件を変えると、見ていたページ数は最初に戻る", () => {
    const now = { query: { q: "豚", tag: "肉" }, pages: 3 };
    expect(listHref(now, { tag: "魚" })).toBe("/recipes?q=%E8%B1%9A&tag=%E9%AD%9A");
    expect(listHref(now, { q: undefined, tag: undefined })).toBe("/recipes");
  });

  it("レシピを開いても、条件とページ数を保つ", () => {
    expect(listHref({ query: { tag: "肉" }, pages: 2 }, {}, "/recipes/1")).toBe(
      "/recipes/1?tag=%E8%82%89&pages=2",
    );
  });
});
