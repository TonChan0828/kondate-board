import { sessionCookieOptions } from "@/lib/supabase/cookie-options";

/**
 * ログインのあいだ、戻る場所を覚えておく Cookie。戻り先の URL に付けると、
 * Supabase に登録した URL と一致しなくなり、ログインから戻れない。
 */
export const RETURN_COOKIE = "kondate-return-to";
export const returnCookieOptions = {
  ...sessionCookieOptions,
  path: "/auth/callback",
  maxAge: 10 * 60,
};
