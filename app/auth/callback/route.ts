import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { RETURN_COOKIE, returnCookieOptions } from "@/lib/auth/return-cookie";
import { safeReturnPath } from "@/lib/auth/return-url";
import { appOrigin } from "@/lib/config";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";

/** Google から戻ってきたところ。ここでログインが完了する。 */
export async function GET(request: NextRequest): Promise<Response> {
  const store = await cookies();
  const next = safeReturnPath(store.get(RETURN_COOKIE)?.value);
  const code = request.nextUrl.searchParams.get("code");

  if (code) {
    const supabase = await createSessionClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      store.set(RETURN_COOKIE, "", { ...returnCookieOptions, maxAge: 0 });
      return NextResponse.redirect(new URL(next, appOrigin()));
    }
    logFailure("/auth/callback", error);
  } else {
    // 本人が Google の画面で取り消したときも、ここに来る
    logFailure("/auth/callback without code", null, "warn");
  }
  const query = new URLSearchParams({ next, error: "1" });
  return NextResponse.redirect(new URL(`/login?${query}`, appOrigin()));
}
