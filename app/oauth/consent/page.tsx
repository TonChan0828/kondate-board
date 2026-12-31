import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SubmitButton } from "@/app/submit-button";
import { answerConsent } from "./actions";
import { loadConsent, shownScope, type Consent, type ConsentNotice } from "./load";

export const metadata: Metadata = { title: "AIの接続 | 献立ボード" };

type Props = {
  searchParams: Promise<{ authorization_id?: string | string[]; notice?: string | string[] }>;
};

const NOTICES: Record<ConsentNotice, string> = {
  failed: "送れませんでした。もう一度選んでください。",
  changed: "対象の家族か、できることが変わりました。上の内容を確かめて、もう一度選んでください。",
};

export default async function ConsentPage({ searchParams }: Props) {
  const { authorization_id: id, notice } = await searchParams;
  if (typeof id !== "string" || !id) return <Unusable />;

  const consent = await loadConsent(id);
  const undelivered = notice === "failed";
  switch (consent.state) {
    case "logged-out": {
      const query = { authorization_id: id, ...(undelivered && { notice: "failed" }) };
      const next = `/oauth/consent?${new URLSearchParams(query)}`;
      return redirect(`/login?${new URLSearchParams({ next })}`);
    }
    case "approved":
      return redirect(consent.returnUrl);
    case "unusable":
      return <Unusable undelivered={undelivered} />;
    case "untrusted-return":
      return (
        <Notice title="このAIの戻り先には対応していません" undelivered={undelivered}>
          つなげるのは、戻り先が「https」で始まるAIか、このパソコンの中で動くAIだけです。
          <br />
          やり直しても、同じAIはつなげません。
        </Notice>
      );
    case "unavailable":
      return (
        <Notice title="いま確かめられません" undelivered={undelivered}>
          少し待ってから、このページを読み込み直してください。
        </Notice>
      );
    case "no-household":
      return (
        <Notice title="まだ家族に入っていません" undelivered={undelivered}>
          家族に入ってから、もう一度、AIの画面から接続をやり直してください。
        </Notice>
      );
    case "asking":
      return <Question id={id} consent={consent} notice={noticeOf(notice)} />;
  }
}

function noticeOf(value: unknown): string | undefined {
  return value === "failed" || value === "changed" ? NOTICES[value] : undefined;
}

type QuestionProps = {
  id: string;
  consent: Extract<Consent, { state: "asking" }>;
  notice?: string;
};

function Question({ id, consent, notice }: QuestionProps) {
  const { aiName, returnHost, email, household } = consent;
  return (
    <Screen title={`「${aiName}」をつなぎますか？`}>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt>戻り先</dt>
        <dd className="font-bold break-all">{returnHost}</dd>
        <dt>あなた</dt>
        <dd className="break-all">{email}</dd>
        <dt>家族</dt>
        <dd className="wrap-anywhere">{household.name}</dd>
      </dl>
      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm leading-relaxed">
        名前は、つなぐ側が自分で付けたものです。戻り先に見覚えがなければ、許可しないでください。
      </p>

      <h2 className="mt-6 font-bold">許可すると、できるようになること</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
        <li>家族の献立を見る</li>
        <li>登録済みのレシピを探す</li>
        {household.canPropose && <li>献立を提案する（登録は、あなたが画面で確認してから）</li>}
      </ul>
      {!household.canPropose && (
        <p className="mt-3 text-sm leading-relaxed">
          あなたの権限が「見るだけ」のあいだ、AIは献立を提案できません。
        </p>
      )}
      <p className="mt-3 text-sm leading-relaxed">
        献立の登録・変更・削除はできません。あなたの名前とメールアドレスは、つなぐ相手に伝わります。
      </p>

      <form action={answerConsent} className="mt-6 space-y-3">
        {notice && <Alert>{notice}</Alert>}
        <input type="hidden" name="authorization_id" value={id} />
        <input type="hidden" name="shown" value={shownScope(household)} />
        <SubmitButton name="answer" value="approve" className="bg-brand text-white">
          許可する
        </SubmitButton>
        <SubmitButton name="answer" value="deny" className="border-brand text-brand border-2">
          許可しない
        </SubmitButton>
      </form>
    </Screen>
  );
}

function Unusable({ undelivered }: { undelivered?: boolean }) {
  return (
    <Notice title="この接続の依頼は使えません" undelivered={undelivered}>
      時間が過ぎたか、すでに使われています。もう一度、AIの画面から接続をやり直してください。
    </Notice>
  );
}

type NoticeProps = { title: string; undelivered?: boolean; children: React.ReactNode };

/** たずねられないときの案内。undelivered は、直前に送った答えの結果がわからないとき。 */
function Notice({ title, undelivered, children }: NoticeProps) {
  return (
    <Screen title={title}>
      {undelivered && (
        <div className="mt-4">
          <Alert>さきほどの答えは、届かなかったかもしれません。</Alert>
        </div>
      )}
      <p className="mt-4 leading-relaxed">{children}</p>
    </Screen>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
      {children}
    </p>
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
