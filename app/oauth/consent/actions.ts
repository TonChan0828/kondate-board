"use server";

import { redirect } from "next/navigation";
import { isTrustedAiReturnUrl } from "@/lib/auth/return-url";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";
import { isAuthorizationId } from "./load";

export async function answerConsent(form: FormData): Promise<void> {
  const authorizationId = String(form.get("authorization_id") ?? "");
  if (!isAuthorizationId(authorizationId)) redirect("/oauth/consent");

  const { oauth } = (await createSessionClient()).auth;
  const { data, error } =
    form.get("answer") === "approve"
      ? await oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });

  if (error) {
    logFailure("/oauth/consent answer", error);
    // 同じ画面に戻すと、まだ使える依頼ならもう一度たずね、使えなければ理由を示す
    redirect(`/oauth/consent?${new URLSearchParams({ authorization_id: authorizationId })}`);
  }
  if (!isTrustedAiReturnUrl(data.redirect_url)) redirect("/oauth/consent");
  redirect(data.redirect_url);
}
