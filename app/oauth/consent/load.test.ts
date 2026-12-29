import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { isTemporary } from "./load";

describe("認証サーバーの失敗を見分ける", () => {
  it.each([
    ["つながらない", new AuthRetryableFetchError("fetch failed", 0)],
    ["サーバー側の失敗", new AuthApiError("down", 500, undefined)],
    ["混み合っている", new AuthApiError("slow down", 429, "over_request_rate_limit")],
  ])("%s なら、待てば直る失敗とみなす", (_, error) => {
    expect(isTemporary(error)).toBe(true);
  });

  it.each([
    ["ログインしていない", new AuthSessionMissingError()],
    ["依頼が見つからない", new AuthApiError("not found", 404, "oauth_authorization_not_found")],
    ["依頼の番号の形が違う", new AuthApiError("bad", 400, "validation_failed")],
  ])("%s なら、待っても直らない失敗とみなす", (_, error) => {
    expect(isTemporary(error)).toBe(false);
  });
});
