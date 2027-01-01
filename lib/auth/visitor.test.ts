import {
  AuthInvalidJwtError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { DynamicServerError } from "next/dist/client/components/hooks-server-context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionClient } from "@/lib/supabase/server";
import { householdOf } from "./household";
import { identifyVisitor } from "./visitor";

vi.mock("@/lib/supabase/server", () => ({ createSessionClient: vi.fn() }));
vi.mock("./household", () => ({ householdOf: vi.fn() }));

const auth = { getUser: vi.fn(), getClaims: vi.fn() };
const claims = (extra: object = {}) => ({
  data: { claims: { sub: "u1", role: "authenticated", ...extra } },
  error: null,
});

let logs: unknown[][];
beforeEach(() => {
  logs = [];
  for (const level of ["error", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args));
  }
  vi.mocked(createSessionClient).mockResolvedValue({ auth } as never);
  auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  auth.getClaims.mockResolvedValue(claims());
  vi.mocked(householdOf).mockResolvedValue({ id: "h1", name: "わが家", canEdit: true });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("画面を開いた人を特定する", () => {
  it("ログインしていて家族に入っていれば、本人としての操作を許す", async () => {
    expect(await identifyVisitor()).toEqual({
      state: "ready",
      actor: { kind: "human", userId: "u1", householdId: "h1" },
      household: { id: "h1", name: "わが家", canEdit: true },
    });
    expect(logs).toEqual([]);
  });

  it("ログインしていなければ、家族を調べずにそう返す", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
    expect(await identifyVisitor()).toEqual({ state: "logged-out" });
    expect(householdOf).not.toHaveBeenCalled();
  });

  it("家族に入っていなければ、そう返す", async () => {
    vi.mocked(householdOf).mockResolvedValue(null);
    expect(await identifyVisitor()).toEqual({ state: "no-household" });
  });
});

describe("AI が、受け取ったトークンでログインしたように見せたとき", () => {
  // 認証サーバーは、AI のトークンでも本人として答える
  it.each([
    [
      "番号がある",
      { client_id: "33333333-3333-4333-8333-333333333333" },
      "33333333-3333-4333-8333-333333333333",
    ],
    ["番号が空", { client_id: "" }, "ai_token_as_login"],
    ["番号の形が違う", { client_id: "himitsu" }, "ai_token_as_login"],
  ])(
    "%s トークンなら、ログインしていないものとして扱い、記録を残す",
    async (_, extra, recorded) => {
      auth.getClaims.mockResolvedValue(claims(extra));
      expect(await identifyVisitor()).toEqual({ state: "logged-out" });
      expect(householdOf).not.toHaveBeenCalled();
      expect(logs).toHaveLength(1);
      expect(JSON.stringify(logs)).toContain(recorded);
      expect(JSON.stringify(logs)).not.toContain("himitsu");
    },
  );

  it("トークンの中身を確かめられなければ、本人とみなさない", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: new AuthInvalidJwtError("himitsu") });
    expect(await identifyVisitor()).toEqual({ state: "logged-out" });
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await identifyVisitor()).toEqual({ state: "logged-out" });
    expect(JSON.stringify(logs)).not.toContain("himitsu");
  });
});

describe("待てば直る失敗", () => {
  const down = new AuthRetryableFetchError("himitsu", 503);

  it.each([
    ["ログインの確認", () => auth.getUser.mockResolvedValue({ data: { user: null }, error: down })],
    ["トークンの確認", () => auth.getClaims.mockResolvedValue({ data: null, error: down })],
    ["DB", () => vi.mocked(householdOf).mockRejectedValue(new Error("himitsu"))],
  ])("%sができないときは、「未ログイン」と取り違えず、記録を残す", async (_, breakDown) => {
    breakDown();
    expect(await identifyVisitor()).toEqual({ state: "unavailable" });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain("himitsu");
  });

  it("「事前には作れない画面」という Next.js の合図は、障害として扱わずに返す", async () => {
    const signal = new DynamicServerError("cookies");
    vi.mocked(createSessionClient).mockRejectedValue(signal);
    await expect(identifyVisitor()).rejects.toBe(signal);
    expect(logs).toEqual([]);
  });
});
