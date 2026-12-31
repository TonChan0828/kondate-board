import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("next/headers", () => ({ cookies: async () => new Map() }));

const APP = "https://kondate.example.test";

describe("ログインに失敗して戻ってきたとき", () => {
  const logs: { level: string; args: unknown[] }[] = [];
  beforeEach(() => {
    logs.length = 0;
    vi.stubEnv("APP_ORIGIN", APP);
    for (const level of ["error", "warn"] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => void logs.push({ level, args }));
    }
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const comeBack = (query: string) => GET(new NextRequest(`${APP}/auth/callback${query}`));

  it.each([
    [
      "設定の誤り",
      "?error=server_error&error_code=unexpected_failure",
      "error",
      "unexpected_failure",
    ],
    ["番号のない失敗", "?error=server_error", "error", "server_error"],
    ["本人の取り消し", "?error=access_denied", "warn", "access_denied"],
    ["何も付いていない", "", "error", undefined],
  ])("%s だと、ログで見分けられる", async (_, query, level, code) => {
    const response = await comeBack(query);
    expect(response.headers.get("Location")).toMatch(`${APP}/login?`);
    expect(logs).toEqual([
      { level, args: ["failed: /auth/callback", expect.objectContaining({ code })] },
    ]);
  });

  it("外から渡された文は、ログに残さない", async () => {
    await comeBack(
      "?error=server_error%0Ahimitsu&error_description=himitsu&error_code=himitsu%20x",
    );
    expect(JSON.stringify(logs)).not.toContain("himitsu");
  });
});
