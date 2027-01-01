import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type LoginUser = { userId: string; session: SupabaseClient };

/** ローカルの Supabase で、本人としてログインした状態を作る。本番のログインは Google だけ。 */
export async function signUp(): Promise<LoginUser> {
  const session = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await session.auth.signUp({
    email: `${randomUUID()}@example.test`,
    password: randomUUID(),
  });
  if (error || !data.user) throw new Error(`テスト利用者を作れません: ${error?.message}`);
  return { userId: data.user.id, session };
}

/** ブラウザでログインしたときに残る Cookie。Google の画面は自動テストで通れないため、直接作る。 */
export async function sessionCookies(session: SupabaseClient) {
  const { data } = await session.auth.getSession();
  return cookiesFor(data.session!);
}

export async function cookiesFor(tokens: {
  access_token: string;
  refresh_token: string;
}): Promise<{ name: string; value: string }[]> {
  const cookies = new Map<string, string>();
  const browser = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => [],
        setAll: (all) => all.forEach(({ name, value }) => cookies.set(name, value)),
      },
    },
  );
  const { error } = await browser.auth.setSession(tokens);
  if (error) throw error;
  return [...cookies].map(([name, value]) => ({ name, value }));
}
