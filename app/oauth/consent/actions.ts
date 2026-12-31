"use server";

import { redirect } from "next/navigation";
import { isTrustedAiReturnUrl } from "@/lib/auth/return-url";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";
import { isAuthorizationId, loadConsent, shownScope, type ConsentNotice } from "./load";

export async function answerConsent(form: FormData): Promise<void> {
  const id = String(form.get("authorization_id") ?? "");
  if (!isAuthorizationId(id)) redirect("/oauth/consent");

  const approving = form.get("answer") === "approve";
  if (approving) {
    // 開いたままの画面から、本人が見た内容と違う許可を出さない。断るほうは、いつでもできる
    const now = await loadConsent(id);
    if (now.state === "unavailable") askAgain(id, "failed");
    if (now.state !== "asking") askAgain(id);
    if (shownScope(now.household) !== form.get("shown")) askAgain(id, "changed");
  }

  const { oauth } = (await createSessionClient()).auth;
  const { data, error } = approving
    ? await oauth.approveAuthorization(id, { skipBrowserRedirect: true })
    : await oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (error) {
    logFailure("/oauth/consent answer", error);
    askAgain(id, "failed");
  }
  if (!isTrustedAiReturnUrl(data.redirect_url)) redirect("/oauth/consent");
  redirect(data.redirect_url);
}

/** 同じ画面に戻す。まだ使える依頼ならもう一度たずね、使えなければその理由が出る。 */
function askAgain(id: string, notice?: ConsentNotice): never {
  const query = new URLSearchParams({ authorization_id: id, ...(notice && { notice }) });
  redirect(`/oauth/consent?${query}`);
}
