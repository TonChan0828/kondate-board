import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestFamilies } from "@/tests/support/family";
import { GET } from "./route";

const families = new TestFamilies();
let key: string;

async function search(query: Record<string, string>, apiKey: string = key) {
  const url = new URL("http://localhost/api/v1/recipes");
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  const response = await GET(new Request(url, { headers: { Authorization: `Bearer ${apiKey}` } }));
  return { status: response.status, body: await response.json() };
}

const titles = async (query: Record<string, string>) =>
  (await search(query)).body.recipes.map(({ title }: { title: string }) => title);

beforeAll(async () => {
  const [family, neighbor] = await Promise.all([families.createFamily(), families.createFamily()]);
  key = await families.issueKey(family, { access: "read" });
  for (const title of ["キーマカレー", "BLTサンド", "100%りんごゼリー", "塩_昆布和え"]) {
    await families.addRecipe(family.householdId, title);
  }
  await families.addRecipe(neighbor.householdId, "隣のカレー");
});

afterAll(() => families.removeAll());

describe("登録済みのレシピを探す", () => {
  it("料理名の一部で、自分の家族のレシピだけが見つかる", async () => {
    const { status, body } = await search({ q: "カレー" });
    expect(status).toBe(200);
    expect(body).toEqual({
      recipes: [
        {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          title: "キーマカレー",
          dish_role: "main",
          servings: 2,
          minutes: null,
          source_url: null,
          tags: [],
        },
      ],
      has_more: false,
    });
  });

  it.each([
    ["大文字と小文字の違い", "blt", ["BLTサンド"]],
    ["前後の空白", " カレー ", ["キーマカレー"]],
    ["記号の %", "%", ["100%りんごゼリー"]],
    ["記号の _", "_", ["塩_昆布和え"]],
    ["見つからない言葉", "ラーメン", []],
  ])("%s を正しく扱う", async (_, q, expected) => {
    expect(await titles({ q })).toEqual(expected);
  });

  it.each([[{}], [{ q: "" }], [{ q: "  " }]])("言葉がなければ、すべて返す: %j", async (query) => {
    expect(await titles(query)).toHaveLength(4);
  });

  it("URL に書いた条件でも絞り込める", async () => {
    expect(await titles({ dish_role: "side" })).toEqual([]);
    expect(await titles({ dish_role: "main", offset: "3" })).toHaveLength(1);
    expect((await search({ max_minutes: "20" })).body.recipes).toEqual([]);
  });

  it("長すぎる言葉や、保存できない文字は受け付けない", async () => {
    expect((await search({ q: "あ".repeat(100) })).status).toBe(200);
    for (const q of ["あ".repeat(101), "カ\u0000レー"]) {
      const { status, body } = await search({ q });
      expect(status).toBe(422);
      expect(body.error.issues[0].path).toBe("q");
    }
  });

  it("キーがなければ探せない", async () => {
    expect((await search({ q: "カレー" }, "abc")).status).toBe(401);
  });
});

describe("一度に返す数", () => {
  it.each([
    [50, 50, false],
    [51, 50, true],
  ])("%d件あるとき、%d件を返し、続きがあるかを %s で知らせる", async (count, returned, more) => {
    const family = await families.createFamily();
    const familyKey = await families.issueKey(family);
    await Promise.all(
      Array.from({ length: count }, (_, i) => families.addRecipe(family.householdId, `料理${i}`)),
    );
    const { body } = await search({ q: "料理" }, familyKey);
    expect(body.recipes).toHaveLength(returned);
    expect(body.has_more).toBe(more);
  });
});
