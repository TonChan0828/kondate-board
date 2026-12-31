import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { householdForAi } from "@/lib/auth/ai-actor";
import { createSessionClient } from "@/lib/supabase/server";
import { answerConsent } from "./actions";
import { loadConsent, shownScope } from "./load";

vi.mock("@/lib/supabase/server", () => ({ createSessionClient: vi.fn() }));
vi.mock("@/lib/auth/ai-actor", () => ({ householdForAi: vi.fn() }));

const auth = {
  getUser: vi.fn(),
  oauth: {
    getAuthorizationDetails: vi.fn(),
    approveAuthorization: vi.fn(),
    denyAuthorization: vi.fn(),
  },
};
const failWith = (error: Error) => ({ data: { user: null }, error });
const request = (redirect_uri: string) => ({
  data: { client: { name: "献立くん" }, redirect_uri },
  error: null,
});

const HOUSEHOLD = { id: "h1", name: "翔の家族", canPropose: true };
const ANSWERED = { data: { redirect_url: "https://ai.example.test/callback?code=1" }, error: null };

let logs: unknown[][];
beforeEach(() => {
  logs = [];
  for (const level of ["error", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args));
  }
  vi.mocked(createSessionClient).mockResolvedValue({ auth } as never);
  auth.getUser.mockResolvedValue({
    data: { user: { id: "u1", email: "sho@example.test" } },
    error: null,
  });
  auth.oauth.getAuthorizationDetails.mockResolvedValue(request("https://ai.example.test/callback"));
  vi.mocked(householdForAi).mockResolvedValue(HOUSEHOLD);
  auth.oauth.approveAuthorization.mockResolvedValue(ANSWERED);
  auth.oauth.denyAuthorization.mockResolvedValue(ANSWERED);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const DOWN = [
  ["つながらない", new AuthRetryableFetchError("fetch failed", 0)],
  ["サーバー側の失敗", new AuthRetryableFetchError("down", 503)],
  ["混み合っている", new AuthApiError("slow down", 429, "over_request_rate_limit")],
] as const;

describe("許可の依頼を読み込む", () => {
  it("確かめられたら、AI、戻り先、本人、家族をたずねる画面に渡す", async () => {
    expect(await loadConsent("abc123")).toEqual({
      state: "asking",
      aiName: "献立くん",
      returnHost: "ai.example.test",
      email: "sho@example.test",
      household: HOUSEHOLD,
    });
    expect(logs).toEqual([]);
  });

  it.each(DOWN)("ログインの確認が %s なら、「未ログイン」と取り違えない", async (_, error) => {
    auth.getUser.mockResolvedValue(failWith(error));
    expect(await loadConsent("abc123")).toEqual({ state: "unavailable" });
    expect(logs).toHaveLength(1);
  });

  it.each(DOWN)("依頼の取得が %s なら、「使えない依頼」と取り違えない", async (_, error) => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error });
    expect(await loadConsent("abc123")).toEqual({ state: "unavailable" });
    expect(logs).toHaveLength(1);
  });

  it("DB につながらなければ、「使えない依頼」と取り違えない", async () => {
    vi.mocked(householdForAi).mockRejectedValue(new Error("himitsu"));
    expect(await loadConsent("abc123")).toEqual({ state: "unavailable" });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain("himitsu");
  });

  it("ログインしていなければ、ログインに進む", async () => {
    auth.getUser.mockResolvedValue(failWith(new AuthSessionMissingError()));
    expect(await loadConsent("abc123")).toEqual({ state: "logged-out" });
  });

  it.each([
    ["見つからない", new AuthApiError("not found", 404, "oauth_authorization_not_found")],
    ["番号の形が違う", new AuthApiError("bad", 400, "validation_failed")],
  ])("依頼が %s なら、使えないと伝える", async (_, error) => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error });
    expect(await loadConsent("abc123")).toEqual({ state: "unusable" });
  });
});

describe("家族に入っていない人", () => {
  // Supabase は、前に許可した AI の依頼だと、内容を取り寄せただけで許可を済ませてしまう
  it("依頼の内容を取り寄せる前に断る", async () => {
    vi.mocked(householdForAi).mockResolvedValue(null);
    expect(await loadConsent("abc123")).toEqual({ state: "no-household" });
    expect(auth.oauth.getAuthorizationDetails).not.toHaveBeenCalled();
  });
});

describe("戻り先を信頼できない AI", () => {
  it.each([
    ["これから許可する", request("cursor://callback/path?code=himitsu")],
    [
      "前に許可した",
      { data: { redirect_url: "cursor://callback/path?code=himitsu" }, error: null },
    ],
  ])("%s ときも断り、やり直しても直らない理由だとわかるように残す", async (_, answer) => {
    auth.oauth.getAuthorizationDetails.mockResolvedValue(answer);
    expect(await loadConsent("abc123")).toEqual({ state: "untrusted-return" });
    expect(JSON.stringify(logs)).toContain("cursor://callback");
    expect(JSON.stringify(logs)).not.toContain("himitsu");
  });
});

describe("許可の画面で選んだあと", () => {
  /** 画面を開いたときの内容で答える。戻り値は、次に移る先。 */
  async function answer(choice: "approve" | "deny", shown = HOUSEHOLD): Promise<string> {
    const form = new FormData();
    form.set("authorization_id", "abc123");
    form.set("shown", shownScope(shown));
    form.set("answer", choice);
    const moved: { digest?: string } = await answerConsent(form).then(
      () => ({}),
      (error) => error,
    );
    return moved.digest?.split(";")[2] ?? "移らなかった";
  }
  const consentPage = (notice: string) => `/oauth/consent?authorization_id=abc123&notice=${notice}`;

  it.each(["approve", "deny"] as const)("%s なら、AI の戻り先に移る", async (choice) => {
    expect(await answer(choice)).toBe(ANSWERED.data.redirect_url);
  });

  it("開いたあとで家族から外れていたら、許可しない", async () => {
    vi.mocked(householdForAi).mockResolvedValue(null);
    expect(await answer("approve")).toMatch(/^\/oauth\/consent\?authorization_id=abc123/);
    expect(auth.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it.each([
    ["対象の家族", { ...HOUSEHOLD, id: "h2" }],
    ["できること", { ...HOUSEHOLD, canPropose: false }],
  ])("開いたあとで%sが変わっていたら、許可せずにたずね直す", async (_, now) => {
    vi.mocked(householdForAi).mockResolvedValue(now);
    expect(await answer("approve")).toBe(consentPage("changed"));
    expect(auth.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it.each(["approve", "deny"] as const)("%s を送れなかったら、画面で知らせる", async (choice) => {
    const failed = { data: null, error: new AuthRetryableFetchError("down", 503) };
    auth.oauth.approveAuthorization.mockResolvedValue(failed);
    auth.oauth.denyAuthorization.mockResolvedValue(failed);
    expect(await answer(choice)).toBe(consentPage("failed"));
    expect(logs).toHaveLength(1);
  });

  it("許可の前の確認ができなかったら、許可せずに知らせる", async () => {
    vi.mocked(householdForAi).mockRejectedValue(new Error("down"));
    expect(await answer("approve")).toBe(consentPage("failed"));
    expect(auth.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("家族から外れていても、断ることはできる", async () => {
    vi.mocked(householdForAi).mockResolvedValue(null);
    expect(await answer("deny")).toBe(ANSWERED.data.redirect_url);
  });
});

describe("依頼の番号の形を確かめる", () => {
  const BROKEN = [
    "../../user",
    "a/b",
    "a?b",
    "a#b",
    "%2e%2e",
    ".",
    "",
    " a",
    "a\n",
    "a".repeat(129),
  ];

  // そのまま渡すと、本人のログインを使って、認証サーバーの別の場所を呼んでしまう
  it.each(BROKEN)("%j は、認証サーバーに渡さない", async (id) => {
    expect(await loadConsent(id)).toEqual({ state: "unusable" });

    const form = new FormData();
    form.set("authorization_id", id);
    form.set("answer", "approve");
    await expect(answerConsent(form)).rejects.toMatchObject({
      digest: expect.stringContaining(";/oauth/consent;"),
    });
    expect(createSessionClient).not.toHaveBeenCalled();
  });
});
