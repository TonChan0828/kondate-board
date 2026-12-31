import type { AuthError } from "@supabase/supabase-js";
import { householdForAi, type AiHousehold } from "@/lib/auth/ai-actor";
import { isTrustedAiReturnUrl } from "@/lib/auth/return-url";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";

export type Consent =
  | { state: "logged-out" }
  | { state: "unusable" }
  | { state: "untrusted-return" }
  | { state: "unavailable" }
  | { state: "no-household" }
  | { state: "approved"; returnUrl: string }
  | { state: "asking"; aiName: string; returnHost: string; email: string; household: AiHousehold };

/** 答えを受け付けずに、同じ画面でたずね直す理由。 */
export type ConsentNotice = "failed" | "changed";

/** 本人に見せた許可の範囲。送信のときに比べて、開いているあいだに変わっていないかを確かめる。 */
export function shownScope({ id, canPropose }: AiHousehold): string {
  return `${id}:${canPropose ? "propose" : "read"}`;
}

/** Supabase のライブラリは番号を URL にそのままつなぐので、"../" などで別の場所を呼べないようにする。 */
export function isAuthorizationId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export async function loadConsent(authorizationId: string): Promise<Consent> {
  if (!isAuthorizationId(authorizationId)) return { state: "unusable" };
  const { auth } = await createSessionClient();
  const { data: login, error: loginError } = await auth.getUser();
  if (loginError && isTemporary(loginError)) return unavailable(loginError);
  if (!login.user) return { state: "logged-out" };

  const { data: request, error } = await auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) return isTemporary(error) ? unavailable(error) : { state: "unusable" };

  // 同じ AI を前に許可していると、Supabase は確認を求めずに戻り先を返す
  const approved = "redirect_url" in request;
  const returnUrl = approved ? request.redirect_url : request.redirect_uri;
  if (!isTrustedAiReturnUrl(returnUrl)) {
    logFailure("/oauth/consent untrusted return", { code: siteOf(returnUrl) }, "warn");
    return { state: "untrusted-return" };
  }
  if (approved) return { state: "approved", returnUrl };

  try {
    const household = await householdForAi(login.user.id);
    if (!household) return { state: "no-household" };
    return {
      state: "asking",
      aiName: request.client.name,
      returnHost: new URL(returnUrl).host,
      email: login.user.email ?? "",
      household,
    };
  } catch (error) {
    return unavailable(error);
  }
}

function unavailable(error: unknown): Consent {
  logFailure("/oauth/consent", error);
  return { state: "unavailable" };
}

/** 待てば直るか。直らない失敗と取り違えると、使える依頼を「使えない」と案内してしまう。 */
function isTemporary({ status }: AuthError): boolean {
  return !status || status === 429 || status >= 500;
}

/** どこに戻ろうとしたか。続きには、AI に渡す一度きりの番号が入ることがあるので除く。 */
function siteOf(url: string): string {
  if (!URL.canParse(url)) return "not a URL";
  const { protocol, host } = new URL(url);
  return `${protocol}//${host}`.slice(0, 200);
}
