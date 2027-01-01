import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "@/lib/config";
import { sessionClientOptions } from "@/lib/supabase/options";

/** ログインの期限を延ばす。描画中は Cookie を書けず、更新した期限が失われるため、先に行う。 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl(), supabasePublishableKey(), {
    ...sessionClientOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(all) {
        for (const { name, value } of all) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of all) response.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getUser();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/oauth/consent", "/", "/recipes/:path*", "/add"],
};
