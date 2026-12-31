import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/core/errors";
import { errorResponse, toPublicError } from "./errors";

const withCode = (code: string) => Object.assign(new Error("password=himitsu"), { code });

describe("失敗を相手に返す形へ変える", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());

  it.each([
    ["unauthenticated", 401],
    ["forbidden", 403],
    ["invalid", 422],
  ] as const)("%s は %d で返す", async (code, status) => {
    const response = errorResponse(new AppError(code, "直してください"), "test");
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: "直してください" } });
  });

  it("直す項目があれば一緒に返す", async () => {
    const issues = [{ path: "days", message: "1日分以上にしてください" }];
    const response = errorResponse(new AppError("invalid", "内容に誤りがあります", issues), "test");
    expect((await response.json()).error.issues).toEqual(issues);
  });

  it("認証エラーでは、認証の方法を知らせる", () => {
    const response = errorResponse(new AppError("unauthenticated", "キーが必要です"), "test");
    expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
  });

  it("DBの権限で拒否されたら 403 にし、付け忘れにも気づけるよう記録する", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(toPublicError(withCode("42501"), "test").status).toBe(403);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it.each([
    "ECONNREFUSED",
    "ENOTFOUND",
    "ENETUNREACH",
    "EHOSTUNREACH",
    "QUERY_TIMEOUT",
    "QUEUE_TIMEOUT",
    "CONNECT_TIMEOUT",
    "CONNECTION_CLOSED",
    "08006",
    "53300",
    "57P01",
  ])("DBにつながらない失敗（%s）は 503 にする", (code) => {
    expect(toPublicError(withCode(code), "test").status).toBe(503);
  });

  it.each([withCode("23505"), new Error("password=himitsu"), "文字列の失敗", undefined])(
    "想定外の失敗は 500 にし、詳細を相手にもログにも出さない",
    async (error) => {
      const response = errorResponse(error, "test");
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain("himitsu");
      expect(JSON.stringify(log.mock.calls)).not.toContain("himitsu");
    },
  );
});
