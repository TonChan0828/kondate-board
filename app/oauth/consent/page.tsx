import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isTrustedAiReturnUrl } from "@/lib/auth/return-url";
import { createSessionClient } from "@/lib/supabase/server";
import { answerConsent } from "./actions";

export const metadata: Metadata = { title: "AIの接続 | 献立ボード" };

type Props = { searchParams: Promise<{ authorization_id?: string | string[] }> };

export default async function ConsentPage({ searchParams }: Props) {
  const { authorization_id: id } = await searchParams;
  if (typeof id !== "string" || !id) return <Unusable />;

  const supabase = await createSessionClient();
  const { data: login } = await supabase.auth.getUser();
  if (!login.user) {
    const next = `/oauth/consent?${new URLSearchParams({ authorization_id: id })}`;
    redirect(`/login?${new URLSearchParams({ next })}`);
  }

  const { data: request, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error) return <Unusable />;
  if ("redirect_url" in request) {
    // 同じ AI を前に許可していると、Supabase は確認を求めずに戻り先を返す
    if (!isTrustedAiReturnUrl(request.redirect_url)) return <Unusable />;
    redirect(request.redirect_url);
  }
  if (!isTrustedAiReturnUrl(request.redirect_uri)) return <Unusable />;

  return (
    <Screen title={`「${request.client.name}」をつなぎますか？`}>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt>戻り先</dt>
        <dd className="font-bold break-all">{new URL(request.redirect_uri).host}</dd>
        <dt>あなた</dt>
        <dd className="break-all">{login.user.email}</dd>
      </dl>
      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm leading-relaxed">
        名前は、つなぐ側が自分で付けたものです。戻り先に見覚えがなければ、許可しないでください。
      </p>

      <h2 className="mt-6 font-bold">許可すると、できるようになること</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
        <li>家族の献立を見る</li>
        <li>登録済みのレシピを探す</li>
        <li>献立を提案する（登録は、あなたが画面で確認してから）</li>
      </ul>
      <p className="mt-3 text-sm leading-relaxed">
        献立の登録・変更・削除はできません。あなたの名前とメールアドレスは、つなぐ相手に伝わります。
      </p>

      <form action={answerConsent} className="mt-6 space-y-3">
        <input type="hidden" name="authorization_id" value={id} />
        <button
          name="answer"
          value="approve"
          className="bg-brand min-h-12 w-full rounded-xl px-4 font-bold text-white"
        >
          許可する
        </button>
        <button
          name="answer"
          value="deny"
          className="border-brand text-brand min-h-12 w-full rounded-xl border-2 px-4 font-bold"
        >
          許可しない
        </button>
      </form>
    </Screen>
  );
}

function Unusable() {
  return (
    <Screen title="この接続の依頼は使えません">
      <p className="mt-4 leading-relaxed">
        時間が過ぎたか、すでに使われています。もう一度、AIの画面から接続をやり直してください。
      </p>
    </Screen>
  );
}

function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <p className="text-brand font-bold">献立ボード</p>
      <div className="mt-3 rounded-2xl bg-white p-5">
        <h1 className="text-xl leading-snug font-bold break-words">{title}</h1>
        {children}
      </div>
    </main>
  );
}
