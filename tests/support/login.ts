import { randomUUID } from "node:crypto";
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
