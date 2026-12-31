"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { RETURN_COOKIE, returnCookieOptions } from "@/lib/auth/return-cookie";
import { safeReturnPath } from "@/lib/auth/return-url";
import { appOrigin } from "@/lib/config";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";

export async function logInWithGoogle(form: FormData): Promise<void> {
  const next = safeReturnPath(form.get("next"));
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${appOrigin()}/auth/callback`, skipBrowserRedirect: true },
  });
  if (error || !data.url) {
    logFailure("/login", error);
    redirect(`/login?${new URLSearchParams({ next, error: "1" })}`);
  }

  (await cookies()).set(RETURN_COOKIE, next, returnCookieOptions);
  redirect(data.url);
}
