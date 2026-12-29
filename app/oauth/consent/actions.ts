"use server";

import { redirect } from "next/navigation";
import { isTrustedAiReturnUrl } from "@/lib/auth/return-url";
import { createSessionClient } from "@/lib/supabase/server";

export async function answerConsent(form: FormData): Promise<void> {
  const authorizationId = String(form.get("authorization_id") ?? "");
  const { oauth } = (await createSessionClient()).auth;
  const { data, error } =
    form.get("answer") === "approve"
      ? await oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });

  // 依頼の番号を付けずに戻すと、画面が「使えない依頼」として、やり直し方を示す
  if (error || !isTrustedAiReturnUrl(data.redirect_url)) redirect("/oauth/consent");
  redirect(data.redirect_url);
}
