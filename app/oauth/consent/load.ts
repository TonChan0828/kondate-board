import type { AuthError } from "@supabase/supabase-js";
import { householdForAi } from "@/lib/auth/ai-actor";
import { isTrustedAiReturnUrl } from "@/lib/auth/return-url";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";

export type Consent =
  | { state: "logged-out" }
  | { state: "unusable" }
  | { state: "unavailable" }
  | { state: "no-household" }
  | { state: "approved"; returnUrl: string }
  | { state: "asking"; aiName: string; returnHost: string; email: string; household: string };

export async function loadConsent(authorizationId: string): Promise<Consent> {
  const { auth } = await createSessionClient();
  const { data: login, error: loginError } = await auth.getUser();
  if (loginError && isTemporary(loginError)) return unavailable(loginError);
  if (!login.user) return { state: "logged-out" };

  const { data: request, error } = await auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) return isTemporary(error) ? unavailable(error) : { state: "unusable" };

  // 同じ AI を前に許可していると、Supabase は確認を求めずに戻り先を返す
  const approved = "redirect_url" in request;
  const returnUrl = approved ? request.redirect_url : request.redirect_uri;
  if (!isTrustedAiReturnUrl(returnUrl)) return { state: "unusable" };
  if (approved) return { state: "approved", returnUrl };

  try {
    const household = await householdForAi(login.user.id);
    if (!household) return { state: "no-household" };
    return {
      state: "asking",
      aiName: request.client.name,
      returnHost: new URL(returnUrl).host,
      email: login.user.email ?? "",
      household: household.name,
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
export function isTemporary({ status }: AuthError): boolean {
  return !status || status === 429 || status >= 500;
}
