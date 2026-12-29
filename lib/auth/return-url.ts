const BASE = "https://app.invalid";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** ログインのあとに戻る場所。外部のサイトへ送り出さないよう、このアプリの中だけを許す。 */
export function safeReturnPath(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || !URL.canParse(next, BASE)) return "/";
  // 文字の並びで判断すると、ブラウザが読み飛ばす改行や \ で抜けられるため、解釈した結果で見る
  const url = new URL(next, BASE);
  const path = url.pathname + url.search;
  // "/.//evil.example" は、解釈すると外部を指す "//evil.example" になる
  return url.origin === BASE && !path.startsWith("//") ? path : "/";
}

/** AI の戻り先として開いてよいか。AI は自分で戻り先を登録するので、そのまま信じない。 */
export function isTrustedAiReturnUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, username, password } = new URL(value);
  if (username || password) return false;
  return protocol === "https:" || (protocol === "http:" && LOOPBACK.has(hostname));
}
