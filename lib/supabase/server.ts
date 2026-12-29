import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { supabasePublishableKey, supabaseUrl } from "@/lib/config";
import { sessionCookieOptions } from "./cookie-options";

/** ログインしている本人としての Supabase。認証にだけ使い、データの読み書きには使わない。 */
export const createSessionClient = cache(async () => {
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll(all) {
        try {
          for (const { name, value, options } of all) store.set(name, value, options);
        } catch {
          // 画面の描画中は Cookie を書けない。期限の更新は proxy.ts が済ませている
        }
      },
    },
  });
});
