import type { Metadata } from "next";
import { safeReturnPath } from "@/lib/auth/return-url";
import { logInWithGoogle } from "./actions";

export const metadata: Metadata = { title: "ログイン | 献立ボード" };

type Props = { searchParams: Promise<{ next?: string | string[]; error?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next, error } = await searchParams;
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">献立ボード</h1>
      <section className="mt-5 rounded-2xl bg-white p-5">
        <h2 className="text-lg font-bold">ログイン</h2>
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900">
            ログインできませんでした。もう一度お試しください。
          </p>
        )}
        <form action={logInWithGoogle} className="mt-5">
          <input type="hidden" name="next" value={safeReturnPath(next)} />
          <button className="bg-brand min-h-12 w-full rounded-xl px-4 font-bold text-white">
            Googleでログイン
          </button>
        </form>
      </section>
    </main>
  );
}
