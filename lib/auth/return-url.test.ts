import { describe, expect, it } from "vitest";
import { isTrustedAiReturnUrl, safeReturnPath } from "./return-url";

describe("ログインしたあとに戻る場所", () => {
  it.each([
    ["/", "/"],
    ["/oauth/consent?authorization_id=abc", "/oauth/consent?authorization_id=abc"],
  ])("このアプリの中の %s には戻る", (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected);
  });

  it.each([
    ["外部のサイト", "https://evil.example/"],
    ["// で始まる外部のサイト", "//evil.example/"],
    ["\\ を使った外部のサイト", "/\\evil.example/"],
    ["改行で隠した外部のサイト", "/\n/evil.example/"],
    ["タブで隠した外部のサイト", "/\t/evil.example/"],
    ["整えると // で始まるもの", "/.//evil.example/"],
    ["さかのぼると // で始まるもの", "/a/..//evil.example/"],
    ["実行される文字", "javascript:alert(1)"],
    ["/ で始まらないもの", "oauth/consent"],
    ["空", ""],
    ["指定なし", undefined],
    ["2つある", ["/a", "/b"]],
  ])("%s なら、トップに戻る", (_, input) => {
    expect(safeReturnPath(input)).toBe("/");
  });
});

describe("許可したあとに AI へ戻る場所", () => {
  it.each([
    "https://claude.ai/api/mcp/auth_callback",
    "http://localhost:53682/callback",
    "http://127.0.0.1:8080/callback?code=a",
    "http://[::1]:8080/callback",
  ])("%s は使える", (url) => {
    expect(isTrustedAiReturnUrl(url)).toBe(true);
  });

  it.each([
    ["暗号化されない外部のサイト", "http://ai.example/callback"],
    ["localhost に見せかけた名前", "http://localhost.evil.example/callback"],
    ["実行される文字", "javascript:alert(1)//https://claude.ai"],
    ["埋め込みのページ", "data:text/html,<script>alert(1)</script>"],
    ["本物に見せかける利用者名つき", "https://claude.ai@evil.example/callback"],
    ["URL でない文字", "claude.ai"],
  ])("%s は使えない: %s", (_, url) => {
    expect(isTrustedAiReturnUrl(url)).toBe(false);
  });
});
