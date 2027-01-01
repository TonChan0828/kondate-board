import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { config } from "./proxy";

const isCovered = (url: string, headers = {}) =>
  unstable_doesMiddlewareMatch({ config, nextConfig: {}, url, headers });

describe("ログインの期限を延ばす画面", () => {
  it.each([
    "/",
    "/recipes",
    "/recipes/1",
    "/recipes/1/edit?q=a",
    "/add?tab=recipe",
    "/oauth/consent",
  ])("%s を開くときは延ばし、先読みだけでは認証サーバーに問い合わせない", (url) => {
    expect(isCovered(url)).toBe(true);
    // 一覧では、見えているレシピの数だけ先読みが走る
    expect(isCovered(url, { "next-router-prefetch": "1" })).toBe(false);
  });

  it.each(["/api/mcp", "/login", "/recipesx", "/additional"])("%s は対象にしない", (url) => {
    expect(isCovered(url)).toBe(false);
  });
});
