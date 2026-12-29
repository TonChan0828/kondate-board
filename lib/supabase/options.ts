import { sessionCookieOptions } from "./cookie-options";

const TIMEOUT_MS = 5_000;

/** ログインを扱う Supabase の共通の設定。 */
export function sessionClientOptions(timeoutMs = TIMEOUT_MS) {
  // ライブラリには時間切れがなく、返事のない認証サーバーをいつまでも待ってしまう
  const timedFetch: typeof fetch = (input, init) => {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return fetch(input, { ...init, signal });
  };
  return { cookieOptions: sessionCookieOptions, global: { fetch: timedFetch } };
}
