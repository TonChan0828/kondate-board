import type { AuthError } from "@supabase/supabase-js";

/** 待てば直る失敗か。直らない失敗と取り違えると、ログインしている人に「ログインしていない」と案内してしまう。 */
export function isTemporary({ status }: AuthError): boolean {
  return !status || status === 429 || status >= 500;
}
