import { generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { verifyAiToken } from "./oauth-token";

const issuer = "https://auth.example.test/auth/v1";
const userId = "11111111-1111-4111-8111-111111111111";
const claims = { client_id: "22222222-2222-4222-8222-222222222222", role: "authenticated" };

let ours: Awaited<ReturnType<typeof generateKeyPair>>;
let theirs: Awaited<ReturnType<typeof generateKeyPair>>;

beforeAll(async () => {
  [ours, theirs] = await Promise.all([generateKeyPair("ES256"), generateKeyPair("ES256")]);
});

type Change = {
  payload?: JWTPayload;
  issuer?: string;
  audience?: string;
  subject?: string;
  expires?: string;
  key?: CryptoKey;
};

function sign(change: Change = {}) {
  return new SignJWT(change.payload ?? claims)
    .setProtectedHeader({ alg: "ES256" })
    .setIssuer(change.issuer ?? issuer)
    .setAudience(change.audience ?? "authenticated")
    .setSubject(change.subject ?? userId)
    .setExpirationTime(change.expires ?? "1h")
    .sign(change.key ?? ours.privateKey);
}

const verify = (token: string) => verifyAiToken(token, { issuer, keys: () => ours.publicKey });

describe("AI のトークンを確かめる", () => {
  it("正しいトークンから、利用者と AI がわかる", async () => {
    expect(await verify(await sign())).toMatchObject({ userId, clientId: claims.client_id });
  });

  it.each<[string, Change]>([
    ["期限切れ", { expires: "-1s" }],
    ["発行元が違う", { issuer: "https://other.example.test/auth/v1" }],
    ["宛先が違う", { audience: "anon" }],
    ["通常のログイン用で、AI の印がない", { payload: { role: "authenticated" } }],
    ["AI の印が空", { payload: { ...claims, client_id: "" } }],
    ["AI の印が文字列でない", { payload: { ...claims, client_id: 1 } }],
    ["ログインした利用者の権限でない", { payload: { ...claims, role: "service_role" } }],
    ["利用者が UUID でない", { subject: "admin" }],
  ])("%s なら受け付けない", async (_, change) => {
    expect(await verify(await sign(change))).toBeNull();
  });

  it("別の鍵で署名されていたら受け付けない", async () => {
    expect(await verify(await sign({ key: theirs.privateKey }))).toBeNull();
  });

  it("署名がない、共有鍵で署名した、形が違うものは受け付けない", async () => {
    const [, payload] = (await sign()).split(".");
    const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${payload}.`;
    const shared = await new SignJWT(claims)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(issuer)
      .setAudience("authenticated")
      .setSubject(userId)
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("a".repeat(32)));
    for (const token of [unsigned, shared, "abc", ""]) expect(await verify(token)).toBeNull();
  });

  it("鍵を取り寄せられないときは、無効と決めつけずに失敗させる", async () => {
    const keys = () => Promise.reject(new TypeError("fetch failed"));
    await expect(verifyAiToken(await sign(), { issuer, keys })).rejects.toThrow("fetch failed");
  });
});
