import { expect, test as base, type Page } from "@playwright/test";
import { AI_NAME, CALLBACK, codeIn, TestAi } from "../support/ai";
import { TestFamilies } from "../support/family";
import { sessionCookies } from "../support/login";

const test = base.extend<{ families: TestFamilies; ai: TestAi }>({
  families: async ({}, provide) => {
    const families = new TestFamilies();
    await provide(families);
    await families.removeAll();
  },
  ai: async ({}, provide) => {
    const ai = new TestAi();
    await provide(ai);
    await ai.close();
  },
});

/** ログインした家族の管理者。Google の画面の代わりに、ログイン後の Cookie を渡す。 */
async function logIn(page: Page, families: TestFamilies, origin: string) {
  const [householdId, user] = [
    await families.createHousehold("翔の家族"),
    await families.createLoginUser(),
  ];
  await families.join(householdId, user.userId);
  await families.addMeal(householdId, { date: "2026-12-28", name: "肉じゃが" });
  const cookies = await sessionCookies(user.session);
  await page.context().addCookies(cookies.map((cookie) => ({ ...cookie, url: origin })));
  return { householdId, userId: user.userId };
}

/** AI の戻り先へ移ろうとしたときの URL。外部には接続しない。 */
async function returnedUrl(page: Page, act: () => Promise<void>): Promise<string> {
  await page.route(`${CALLBACK}**`, (route) => route.fulfill({ body: "戻りました" }));
  const returning = page.waitForRequest((request) => request.url().startsWith(CALLBACK));
  await act();
  return (await returning).url();
}

test("ログインしていなければ、ログインのあとで許可画面に戻る", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  await ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    await expect(page).toHaveURL(/\/login\?next=/);
    await expect(page.getByRole("button", { name: "Googleでログイン" })).toBeVisible();
    const next = new URL(page.url()).searchParams.get("next")!;

    await logIn(page, families, baseURL!);
    await page.goto(next);
    await expect(page.getByRole("heading", { name: new RegExp(AI_NAME) })).toBeVisible();
    await expect(page.getByText("ai.example.test")).toBeVisible();
    await expect(page.getByText("翔の家族", { exact: true })).toBeVisible();

    return codeIn(
      await returnedUrl(page, () => page.getByRole("button", { name: "許可する" }).click()),
    );
  });

  const result = await ai.callTool("get_meal_plan", { from: "2026-12-28", to: "2026-12-28" });
  expect(JSON.stringify(result.structuredContent)).toContain("肉じゃが");
});

test("許可しなければ、AI はつながらない", async ({ page, families, ai, baseURL }) => {
  await logIn(page, families, baseURL!);
  let returned = "";
  const connecting = ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    returned = await returnedUrl(page, () =>
      page.getByRole("button", { name: "許可しない" }).click(),
    );
    return codeIn(returned);
  });
  await expect(connecting).rejects.toThrow("認可コードがありません");
  expect(new URL(returned).searchParams.get("error")).toBe("access_denied");
});

test("前に許可した AI がつなぎ直すときは、もう一度たずねずに戻る", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  await ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    return codeIn(
      await returnedUrl(page, () => page.getByRole("button", { name: "許可する" }).click()),
    );
  });
  await ai.forgetTokens();
  await ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) =>
    codeIn(
      // サーバーからの転送先は差し替えられないので、存在しない戻り先への移動は失敗する
      await returnedUrl(
        page,
        async () => void (await page.goto(authorizationUrl.href).catch(() => {})),
      ),
    ),
  );
  expect((await ai.listTools()).tools).toHaveLength(3);
});

test("前に許可した AI でも、家族から外れたあとはつなぎ直せない", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  const { householdId, userId } = await logIn(page, families, baseURL!);
  await ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    return codeIn(
      await returnedUrl(page, () => page.getByRole("button", { name: "許可する" }).click()),
    );
  });
  await families.leave(householdId, userId);
  await ai.forgetTokens();
  const connecting = ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.unroute(`${CALLBACK}**`);
    await page.goto(authorizationUrl.href);
    await expect(page.getByRole("heading", { name: "まだ家族に入っていません" })).toBeVisible();
    throw new Error("ここまで");
  });
  await expect(connecting).rejects.toThrow("ここまで");
});

test("送っているあいだは、ボタンをもう一度押せない", async ({ page, families, ai, baseURL }) => {
  await logIn(page, families, baseURL!);
  await ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/oauth/consent**", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    return codeIn(
      await returnedUrl(page, async () => {
        await page.getByRole("button", { name: "許可する" }).click();
        await expect(page.getByRole("button", { name: "許可する" })).toBeDisabled();
        await expect(page.getByRole("button", { name: "許可しない" })).toBeDisabled();
        release();
      }),
    );
  });
});

test("開いているあいだに権限が変わったら、新しい内容でたずね直す", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  const { householdId, userId } = await logIn(page, families, baseURL!);
  await ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    await expect(page.getByText("献立を提案する")).toBeVisible();

    await families.changeRole(householdId, userId, "viewer");
    await page.getByRole("button", { name: "許可する" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "変わりました" })).toBeVisible();
    await expect(page.getByText("献立を提案する")).toHaveCount(0);
    await expect(page.getByText("AIは献立を提案できません")).toBeVisible();

    return codeIn(
      await returnedUrl(page, () => page.getByRole("button", { name: "許可する" }).click()),
    );
  });
  expect((await ai.listTools()).tools).toHaveLength(3);
});

test("開いているあいだに家族から外れたら、許可できない", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  const { householdId, userId } = await logIn(page, families, baseURL!);
  const connecting = ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    await families.leave(householdId, userId);
    await page.getByRole("button", { name: "許可する" }).click();
    await expect(page.getByRole("heading", { name: "まだ家族に入っていません" })).toBeVisible();
    throw new Error("ここまで");
  });
  await expect(connecting).rejects.toThrow("ここまで");
});

test("答えを送れなかったら、もう一度選べることを知らせる", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  const { householdId, userId } = await logIn(page, families, baseURL!);
  const connecting = ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    await expect(page.getByRole("button", { name: "許可する" })).toBeVisible();
    await page.goto(`${page.url()}&notice=failed`);
    await expect(page.getByRole("alert").filter({ hasText: "送れませんでした" })).toBeVisible();
    await expect(page.getByRole("button", { name: "許可する" })).toBeEnabled();

    await families.leave(householdId, userId);
    await page.reload();
    await expect(page.getByRole("heading", { name: "まだ家族に入っていません" })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "届かなかった" })).toBeVisible();
    throw new Error("ここまで");
  });
  await expect(connecting).rejects.toThrow("ここまで");
});

test("まだ家族に入っていなければ、つなぐ前にそう知らせる", async ({
  page,
  families,
  ai,
  baseURL,
}) => {
  const user = await families.createLoginUser();
  const cookies = await sessionCookies(user.session);
  await page.context().addCookies(cookies.map((cookie) => ({ ...cookie, url: baseURL! })));
  const connecting = ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    await expect(page.getByText("まだ家族に入っていません")).toBeVisible();
    await expect(page.getByRole("button", { name: "許可する" })).toHaveCount(0);
    throw new Error("ここまで");
  });
  await expect(connecting).rejects.toThrow("ここまで");
});

test("戻り先が確かめられない AI には、許可のボタンを出さない", async ({
  page,
  families,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  const ai = new TestAi("cursor://callback");
  const connecting = ai.connect(`${baseURL}/api/mcp`, async (authorizationUrl) => {
    await page.goto(authorizationUrl.href);
    await expect(page.getByText("このAIの戻り先には対応していません")).toBeVisible();
    await expect(page.getByRole("button", { name: /許可/ })).toHaveCount(0);
    throw new Error("ここまで");
  });
  await expect(connecting).rejects.toThrow("ここまで");
  await ai.close();
});

test("使えない許可の依頼なら、やり直し方を示し、許可のボタンを出さない", async ({
  page,
  families,
  baseURL,
}) => {
  await logIn(page, families, baseURL!);
  for (const query of ["", "?authorization_id=unknown"]) {
    await page.goto(`/oauth/consent${query}`);
    await expect(page.getByText("もう一度、AIの画面から")).toBeVisible();
    await expect(page.getByRole("button", { name: /許可/ })).toHaveCount(0);
  }
});

test("Googleでログインを選ぶと、Google のログインに進む", async ({ page }) => {
  const requested = page.waitForRequest((request) => request.url().includes("/auth/v1/authorize"));
  await page.goto("/login?next=/oauth/consent");
  await page.getByRole("button", { name: "Googleでログイン" }).click();
  const url = new URL((await requested).url());
  expect(url.searchParams.get("provider")).toBe("google");
  expect(url.searchParams.get("redirect_to")).toBe("http://127.0.0.1:3210/auth/callback");
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
});

test("ログインに失敗したら、理由とやり直す方法を示す", async ({ page }) => {
  for (const query of ["", "?code=invalid", "?error=access_denied"]) {
    await page.goto(`/auth/callback${query}`);
    await expect(page).toHaveURL(/\/login\?/);
    await expect(
      page.getByRole("alert").filter({ hasText: "ログインできませんでした" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Googleでログイン" })).toBeVisible();
  }
});
