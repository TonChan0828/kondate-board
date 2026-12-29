import { generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("トークンを確かめる鍵を取り寄せられないとき", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.example.test");
    vi.stubEnv("APP_ORIGIN", "https://kondate.example.test");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each<[string, () => Promise<Response>]>([
    ["つながらない", () => Promise.reject(new TypeError("fetch failed"))],
    ["時間切れ", () => Promise.reject(new DOMException("timeout", "TimeoutError"))],
    ["エラーが返る", async () => new Response("down", { status: 503 })],
    ["鍵の形をしていない", async () => Response.json({ keys: "none" })],
  ])("%s なら、「無効なトークン」とは返さず、ログインをやり直させない", async (_, answer) => {
    vi.stubGlobal("fetch", vi.fn(answer));
    const { privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({ client_id: "ai", role: "authenticated" })
      .setProtectedHeader({ alg: "ES256", kid: "1" })
      .setIssuer("https://auth.example.test/auth/v1")
      .setAudience("authenticated")
      .setExpirationTime("1h")
      .sign(privateKey);

    const { POST } = await import("./route");
    const response = await POST(
      new Request("https://kondate.example.test/api/mcp", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: "{}",
      }),
    );
    expect(response.status).toBe(500);
    expect(response.headers.get("WWW-Authenticate")).toBeNull();
    expect(fetch).toHaveBeenCalled();
  });
});
