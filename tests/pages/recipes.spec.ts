import { expect, type Page } from "@playwright/test";
import { registerRecipe } from "@/core/recipes";
import { adminDb } from "../support/admin-db";
import { approveAs, TestAi } from "../support/ai";
import { cookiesFor, sessionCookies } from "../support/login";
import { recipeInput } from "../support/recipe";
import { logIn, recipesIn, test, setCookies } from "./fixtures";

const PHONE = { width: 390, height: 844 };
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const list = (page: Page) => page.getByRole("list", { name: "レシピの一覧" });
/** PC では一覧も並ぶので、料理名は詳細の中から探す。 */
const detail = (page: Page) => page.getByRole("article");
const save = (page: Page) => page.getByRole("button", { name: "レシピを登録する" });

const add = (member: { userId: string; householdId: string }, change = {}) =>
  registerRecipe(
    { kind: "human", userId: member.userId, householdId: member.householdId },
    recipeInput({ source_url: undefined, ...change }),
  );

test("手で入力したレシピを登録すると、詳細が出て、一覧からも見つかる", async ({
  page,
  families,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  await page.goto("/");
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByText("まだレシピがありません")).toBeVisible();

  await page.getByRole("link", { name: "レシピを登録", exact: true }).click();
  await field(page, "料理名").fill("鶏むね肉の照り焼き");
  await page.getByRole("radio", { name: "主菜" }).check();
  await field(page, "調理時間（分）").fill("２０");
  await field(page, "何人分").fill("2");
  await page.getByRole("checkbox", { name: "肉", exact: true }).check();
  await field(page, "材料1の名前").fill("鶏むね肉");
  await field(page, "材料1の分量").fill("1/2枚");
  await page.getByRole("button", { name: "材料を足す" }).click();
  await field(page, "材料2の名前").fill("塩");
  await field(page, "材料2の分量").fill("少々");
  await expect(page.getByText("量を計算できない材料として保存します")).toHaveCount(1);
  await field(page, "手順1").fill("鶏肉を焼く。");
  await save(page).click();

  await expect(detail(page).getByRole("heading", { name: "鶏むね肉の照り焼き" })).toBeVisible();
  await expect(detail(page).getByText("20分・主菜・肉")).toBeVisible();
  await expect(detail(page).getByText("自分で登録・元のレシピは2人分")).toBeVisible();
  await expect(page.getByRole("row", { name: "鶏むね肉 1/2枚" })).toBeVisible();
  await expect(page.getByText("鶏肉を焼く。")).toBeVisible();

  await page.goto("/recipes");
  await field(page, "料理名・材料で探す").fill("鶏むね");
  await field(page, "料理名・材料で探す").press("Enter");
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
});

test("誤りがあれば、直す欄を示し、入力した内容は残す", async ({ page, families, baseURL }) => {
  const { householdId } = await logIn(page, families, baseURL!);
  await page.goto("/add?tab=recipe");
  await field(page, "材料1の名前").fill("豆腐");
  await field(page, "手順1").fill("切る。");
  await save(page).click();

  await expect(field(page, "料理名")).toHaveAccessibleDescription("空にはできません");
  await expect(field(page, "何人分")).toHaveAccessibleDescription("何人分かを入れてください");
  await expect(field(page, "料理名")).toBeFocused();
  await expect(field(page, "材料1の名前")).toHaveValue("豆腐");
  await expect(field(page, "手順1")).toHaveValue("切る。");
  expect(await recipesIn(householdId)).toHaveLength(0);

  await field(page, "料理名").fill("冷ややっこ");
  await expect(field(page, "料理名")).toHaveAccessibleDescription("");
  await field(page, "何人分").fill("2");
  await save(page).click();
  await expect(detail(page).getByRole("heading", { name: "冷ややっこ" })).toBeVisible();
  expect(await recipesIn(householdId)).toMatchObject([{ title: "冷ややっこ", servings: 2 }]);
});

test("誤りがほかの欄に残っていても、打った文字は打った欄に入る", async ({
  page,
  families,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  await page.goto("/add?tab=recipe");
  await field(page, "手順1").fill("切る。");
  await save(page).click();
  await expect(field(page, "料理名")).toBeFocused();

  await page.keyboard.type("curry");
  await expect(field(page, "料理名")).toHaveValue("curry");
  await field(page, "手順1").press("End");
  await page.keyboard.type("bake");
  await expect(field(page, "手順1")).toHaveValue("切る。bake");
  await expect(field(page, "何人分")).toHaveValue("");
});

test("登録済みのリンクなら、そのレシピへ案内する", async ({ page, families, baseURL }) => {
  const member = await logIn(page, families, baseURL!);
  const { id } = await add(member, { title: "元のレシピ", source_url: "https://example.com/r1" });
  await page.goto("/add?tab=recipe");
  await field(page, "料理名").fill("同じページのレシピ");
  await field(page, "何人分").fill("2");
  await field(page, "元のページのリンク（任意）").fill("https://example.com/r1");
  await save(page).click();

  await page.getByRole("link", { name: "登録済みのレシピを見る" }).click();
  await expect(page).toHaveURL(`/recipes/${id}`);
  await expect(detail(page).getByRole("heading", { name: "元のレシピ" })).toBeVisible();
});

test("送っているあいだは、もう一度押しても登録は1つだけ", async ({ page, families, baseURL }) => {
  const { householdId } = await logIn(page, families, baseURL!);
  await page.goto("/add?tab=recipe");
  await field(page, "料理名").fill("カレー");
  await field(page, "何人分").fill("2");
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/add**", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  // 送ったあとに書き直せると、その分は保存されないまま画面が移ってしまう
  await expect(field(page, "料理名")).toBeDisabled();
  await expect(page.getByRole("button", { name: "材料を足す" })).toBeDisabled();
  await field(page, "料理名").press("Enter");
  release();
  await expect(detail(page).getByRole("heading", { name: "カレー" })).toBeVisible();
  expect(await recipesIn(householdId)).toHaveLength(1);
});

test("通信が切れたら、登録できたかわからないと伝える。入力した内容は残り、もう一度送れる", async ({
  page,
  families,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  await page.goto("/add?tab=recipe");
  await field(page, "料理名").fill("カレー");
  await field(page, "何人分").fill("2");
  await page.route("**/add**", (route) => route.abort());
  await save(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "保存できたかどうかを確かめられませんでした" }),
  ).toBeFocused();
  await expect(field(page, "料理名")).toHaveValue("カレー");
  await expect(field(page, "料理名")).toBeEnabled();

  await page.unroute("**/add**");
  await save(page).click();
  await expect(detail(page).getByRole("heading", { name: "カレー" })).toBeVisible();
});

for (const [situation, expire] of [
  ["Cookie ごとなくなった", (page: Page) => page.context().clearCookies()],
  [
    "Cookie は残り、ログインだけが無効になった",
    (_: Page, userId: string) => adminDb`delete from auth.sessions where user_id = ${userId}`,
  ],
] as const) {
  test(`開いているあいだにログインが切れても、入力を残したまま案内する（${situation}）`, async ({
    page,
    families,
    baseURL,
  }) => {
    const { userId } = await logIn(page, families, baseURL!);
    await page.goto("/add?tab=recipe");
    await field(page, "料理名").fill("カレー");
    await field(page, "何人分").fill("2");
    await expire(page, userId);
    await save(page).click();
    await expect(page.getByRole("link", { name: "別のタブでログインする" })).toBeVisible();
    await expect(page).toHaveURL("/add?tab=recipe");
    await expect(field(page, "料理名")).toHaveValue("カレー");
  });
}

test("開いたあとで別の家族の人がログインし直しても、その家族には登録しない", async ({
  page,
  families,
  baseURL,
}) => {
  const first = await logIn(page, families, baseURL!);
  await page.goto("/add?tab=recipe");
  await field(page, "料理名").fill("わが家のカレー");
  await field(page, "何人分").fill("2");

  const second = await logIn(page, families, baseURL!);
  await save(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "別の家族でログインしています" }),
  ).toBeVisible();
  await expect(field(page, "料理名")).toHaveValue("わが家のカレー");
  expect(await recipesIn(second.householdId)).toHaveLength(0);
  expect(await recipesIn(first.householdId)).toHaveLength(0);
});

test("種類や時間やタグで絞り込み、まとめて解除できる", async ({ page, families, baseURL }) => {
  const member = await logIn(page, families, baseURL!);
  await add(member, { title: "豚の生姜焼き", minutes: 25, tags: ["肉"] });
  await add(member, { title: "豚しゃぶ", minutes: 15, tags: ["肉"] });
  await add(member, { title: "ごま和え", minutes: 10, tags: ["野菜"], dish_role: "side" });
  const titles = () => list(page).getByRole("heading").allInnerTexts();
  const filter = (name: string) =>
    page.getByRole("navigation", { name: "絞り込み" }).getByRole("link", { name, exact: true });

  await page.goto("/recipes");
  expect(await titles()).toEqual(["ごま和え", "豚しゃぶ", "豚の生姜焼き"]);
  await filter("肉").click();
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await filter("20分以内").click();
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  expect(await titles()).toEqual(["豚しゃぶ"]);

  await filter("副菜").click();
  await expect(page.getByText("見つかりませんでした")).toBeVisible();
  await page.getByRole("link", { name: "条件を消す" }).click();
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
});

test("50件を超えたら、続きを足して見られる", async ({ page, families, baseURL }) => {
  const { householdId } = await logIn(page, families, baseURL!);
  await Promise.all(
    Array.from({ length: 51 }, (_, n) => families.addRecipe(householdId, `料理${n}`)),
  );
  await page.goto("/recipes");
  await expect(list(page).getByRole("listitem")).toHaveCount(50);
  await page.getByRole("link", { name: "もっと見る" }).click();
  await expect(list(page).getByRole("listitem")).toHaveCount(51);
  await expect(page.getByRole("link", { name: "もっと見る" })).toHaveCount(0);
});

test("見せられる上限まで出したら、続きの代わりに絞り込みを勧める", async ({
  page,
  families,
  baseURL,
}) => {
  const { householdId } = await logIn(page, families, baseURL!);
  await adminDb`
    insert into public.recipes (household_id, title, dish_role, servings)
    select ${householdId}, '料理' || n, 'main', 2 from generate_series(1, 1001) as n`;
  await page.goto("/recipes?pages=20");
  await expect(list(page).getByRole("listitem")).toHaveCount(1000);
  await expect(page.getByText("条件を足して絞り込んでください")).toBeVisible();
  await expect(page.getByRole("link", { name: "もっと見る" })).toHaveCount(0);
});

test("スマホで、直す欄が下のボタンに隠れない", async ({ page, families, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await logIn(page, families, baseURL!);
  await page.goto("/add?tab=recipe");
  await field(page, "料理名").fill("カレー");
  await field(page, "何人分").fill("2");
  await field(page, "材料1の分量").fill("少々");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.keyboard.press("Enter");
  await expect(field(page, "材料1の名前")).toBeFocused();
  await expect(async () => {
    const isOnTop = await field(page, "材料1の名前").evaluate((input) => {
      const { left, top, width, height } = input.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2) === input;
    });
    expect(isOnTop).toBe(true);
  }).toPass({ timeout: 3_000 });
});

test("キーボードで消す確認を開いて閉じても、行を外しても、操作の続きから始められる", async ({
  page,
  families,
  baseURL,
}) => {
  const member = await logIn(page, families, baseURL!);
  const { id } = await add(member, { ingredients: [{ name: "塩" }], steps: [] });
  await page.goto(`/recipes/${id}/edit`);
  const remove = page.getByRole("button", { name: "このレシピを消す" });
  await remove.press("Enter");
  const question = page.getByRole("group", { name: /このレシピを消しますか/ });
  await expect(question.getByRole("button", { name: "やめる" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(remove).toBeFocused();

  await page.getByRole("button", { name: "材料1を外す" }).press("Enter");
  await expect(page.getByRole("button", { name: "材料を足す" })).toBeFocused();
});

test("消す途中で通信が切れたら、消えたかどうかわからないと伝える", async ({
  page,
  families,
  baseURL,
}) => {
  const member = await logIn(page, families, baseURL!);
  const { id } = await add(member);
  await page.goto(`/recipes/${id}/edit`);
  await page.route("**/edit**", (route) => route.abort());
  await page.getByRole("button", { name: "このレシピを消す" }).click();
  await page.getByRole("button", { name: "消す", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "消せたかどうかを確かめられませんでした" }),
  ).toBeFocused();
});

test("レシピを直して、消せる", async ({ page, families, baseURL }) => {
  const member = await logIn(page, families, baseURL!);
  const { id } = await add(member);
  await page.goto(`/recipes/${id}`);
  await page.getByRole("link", { name: "直す" }).click();
  await expect(field(page, "材料2の分量")).toHaveValue("1/2個");
  await field(page, "料理名").fill("鶏の生姜焼き");
  await page.getByRole("button", { name: "材料1を外す" }).click();
  await page.getByRole("button", { name: "変更を保存する" }).click();
  await expect(detail(page).getByRole("heading", { name: "鶏の生姜焼き" })).toBeVisible();
  await expect(page.getByText("豚ロース薄切り")).toHaveCount(0);
  await expect(page.getByRole("row", { name: "玉ねぎ 1/2個" })).toBeVisible();

  await page.getByRole("link", { name: "直す" }).click();
  await page.getByRole("button", { name: "このレシピを消す" }).click();
  await page.getByRole("button", { name: "やめる" }).click();
  expect(await recipesIn(member.householdId)).toHaveLength(1);
  await page.getByRole("button", { name: "このレシピを消す" }).click();
  await page.getByRole("button", { name: "消す", exact: true }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByText("まだレシピがありません")).toBeVisible();
  expect(await recipesIn(member.householdId)).toHaveLength(0);
});

test("「見るだけ」の人には、登録も変更も出さない", async ({ page, families, baseURL }) => {
  const { householdId } = await logIn(page, families, baseURL!, "viewer");
  const id = await families.addRecipe(householdId, "カレー");
  await page.goto(`/recipes/${id}`);
  await expect(detail(page).getByRole("heading", { name: "カレー" })).toBeVisible();
  await expect(page.getByRole("link", { name: /登録|直す/ })).toHaveCount(0);
  for (const path of ["/add?tab=recipe", `/recipes/${id}/edit`]) {
    await page.goto(path);
    await expect(page.getByText("「見るだけ」の権限では")).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
  }
});

test("別の家族のレシピと、存在しないレシピは、同じ「見つかりません」になる", async ({
  page,
  families,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  const neighbor = await families.createFamily();
  const id = await families.addRecipe(neighbor.householdId, "隣のカレー");
  for (const unknown of [id, crypto.randomUUID(), "abc"]) {
    for (const path of [`/recipes/${unknown}`, `/recipes/${unknown}/edit`]) {
      await page.goto(path);
      await expect(page.getByText("このレシピは見つかりません")).toBeVisible();
      await expect(page.getByText("隣のカレー")).toHaveCount(0);
    }
  }
});

test("ログインしていなければ、ログインのあとで同じ画面に戻る", async ({
  page,
  families,
  baseURL,
}) => {
  await page.goto("/recipes?q=%E8%B1%9A&tag=%E8%82%89");
  await expect(page.getByRole("button", { name: "Googleでログイン" })).toBeVisible();
  const next = new URL(page.url()).searchParams.get("next")!;
  expect(new URL(next, baseURL).searchParams.get("q")).toBe("豚");

  await logIn(page, families, baseURL!);
  await page.goto(next);
  await expect(field(page, "料理名・材料で探す")).toHaveValue("豚");
});

test("家族に入っていない人には、そのことを知らせる", async ({ page, families, baseURL }) => {
  const user = await families.createLoginUser();
  await setCookies(page, baseURL!, await sessionCookies(user.session));
  for (const path of ["/recipes", "/add?tab=recipe"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "まだ家族に入っていません" })).toBeVisible();
  }
});

test("AI が受け取ったトークンでは、本人として画面を開けない", async ({
  page,
  families,
  baseURL,
}) => {
  const member = await logIn(page, families, baseURL!);
  const { id } = await add(member);
  const ai = new TestAi();
  await ai.connect(`${baseURL}/api/mcp`, approveAs(member.session));
  await page.context().clearCookies();
  await setCookies(
    page,
    baseURL!,
    await cookiesFor({ access_token: ai.accessToken, refresh_token: "none" }),
  );
  for (const path of ["/recipes", "/add?tab=recipe", `/recipes/${id}/edit`]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Googleでログイン" })).toBeVisible();
  }
  await ai.close();
});

test("スマホの幅で、長い料理名やリンクがあっても、横にはみ出さない", async ({
  page,
  families,
  baseURL,
}) => {
  await page.setViewportSize(PHONE);
  const member = await logIn(page, families, baseURL!);
  const { id } = await add(member, {
    title: "W".repeat(200),
    ingredients: [{ name: "x".repeat(200), raw_text: "y".repeat(200) }],
    steps: ["z".repeat(1000)],
  });
  const title = "W".repeat(200);
  for (const [path, shown] of [
    ["/recipes", list(page).getByRole("heading", { name: title })],
    [`/recipes/${id}`, detail(page).getByRole("heading", { name: title })],
    [`/recipes/${id}/edit`, page.getByRole("button", { name: "変更を保存する" })],
    ["/add?tab=recipe", save(page)],
  ] as const) {
    await page.goto(path);
    await expect(shown).toBeVisible();
    // 枠の外に出た文字は切り取られるので、ページの幅だけを見ても気づけない
    const clipped = await page.evaluate(() => {
      const hasText = ({ childNodes }: Element) =>
        [...childNodes].some((node) => node.nodeType === Node.TEXT_NODE);
      return [...document.querySelectorAll("main *:not(input, textarea, svg *)")]
        .filter(
          (element) =>
            element.getBoundingClientRect().right > window.innerWidth ||
            (hasText(element) &&
              element.clientWidth > 0 &&
              element.scrollWidth > element.clientWidth),
        )
        .map((element) => `${element.tagName} ${element.textContent?.slice(0, 20)}`);
    });
    expect(clipped, path).toEqual([]);
  }
});
