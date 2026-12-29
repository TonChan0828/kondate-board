import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigError } from "./config";
import { logFailure } from "./log";

describe("失敗をログに残す", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());

  const logged = () => log.mock.calls[0] as [string, Record<string, unknown>];

  it("どこで、どの種類の失敗が起きたかがわかる", () => {
    logFailure(
      "GET /api/v1/recipes",
      Object.assign(new TypeError("x"), { code: "E1", status: 502 }),
    );
    expect(logged()).toEqual([
      "failed: GET /api/v1/recipes",
      { name: "TypeError", code: "E1", status: 502, at: expect.stringContaining("log.test.ts") },
    ]);
  });

  it("失敗の文言には秘密や個人情報が混ざりうるので、残さない", () => {
    logFailure("a", new Error("password=himitsu\n    at himitsu"));
    logFailure("b", { message: "himitsu" });
    logFailure("c", "himitsu");
    expect(JSON.stringify(log.mock.calls)).not.toContain("himitsu");
  });

  it("設定の不足は、変数の名前がわかる", () => {
    logFailure("a", new ConfigError("DATABASE_URL is not set"));
    expect(logged()[1]).toMatchObject({ detail: "DATABASE_URL is not set" });
  });
});
