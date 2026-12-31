import { createHash, randomBytes } from "node:crypto";

const PREFIX = "kdt_";
// 方式の名前は大文字と小文字を区別せず、後ろの空白は1つ以上でよい（RFC 9110）。キーは区別するので、i を付けずに書く
const BEARER_API_KEY = /^[Bb][Ee][Aa][Rr][Ee][Rr] +(kdt_[A-Za-z0-9_-]{43})$/;

export function readApiKey(authorization: string | null): string | null {
  return authorization?.match(BEARER_API_KEY)?.[1] ?? null;
}

export function generateApiKey(): string {
  return PREFIX + randomBytes(32).toString("base64url");
}

/**
 * パスワード用の遅いハッシュは使わない。キーは256ビットの乱数で総当たりできず、
 * 呼び出しのたびに照合するため、遅いと全部の要求が遅くなる。
 */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
