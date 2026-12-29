import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { tokenIssuer } from "@/lib/config";

export type AiToken = { userId: string; clientId: string; expiresAt: number };

type Trust = {
  issuer: string;
  keys: JWTVerifyGetKey | (() => CryptoKey | Promise<CryptoKey>);
};

const aiClaims = z.object({
  sub: z.uuid(),
  // 通常のログイン用トークンにはない。受け付けると、AI の操作を人の操作と取り違える
  client_id: z.string().min(1),
  role: z.literal("authenticated"),
  exp: z.number(),
});

/** 鍵を取り寄せる側の失敗。トークンが無効なわけではない。 */
const KEY_SET_FAILURES = new Set([
  errors.JOSEError.code,
  errors.JWKSTimeout.code,
  errors.JWKSInvalid.code,
]);

let supabaseTrust: Trust | undefined;

function trustSupabase(): Trust {
  return (supabaseTrust ??= {
    issuer: tokenIssuer(),
    keys: createRemoteJWKSet(new URL(`${tokenIssuer()}/.well-known/jwks.json`)),
  });
}

/** 使えないトークンなら null を返す。 */
export async function verifyAiToken(
  token: string,
  { issuer, keys }: Trust = trustSupabase(),
): Promise<AiToken | null> {
  try {
    const { payload } = await jwtVerify(token, keys as JWTVerifyGetKey, {
      issuer,
      audience: "authenticated",
      algorithms: ["ES256", "RS256"],
    });
    const claims = aiClaims.safeParse(payload);
    if (!claims.success) return null;
    const { sub, client_id, exp } = claims.data;
    return { userId: sub, clientId: client_id, expiresAt: exp };
  } catch (error) {
    if (error instanceof errors.JOSEError && !KEY_SET_FAILURES.has(error.code)) return null;
    throw error;
  }
}
