import type { Failure } from "./actions";

const LINK = "font-bold underline";

export function FailureNotice({ failure }: { failure: Failure }) {
  return (
    <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-relaxed text-red-900">
      <p>{failure.message}</p>
      {failure.existingId && (
        <a href={`/recipes/${failure.existingId}`} className={LINK}>
          登録済みのレシピを見る
        </a>
      )}
      {failure.isLoggedOut && (
        <p>
          入力した内容はこのまま残っています。
          <a href="/login" target="_blank" className={LINK}>
            別のタブでログインする
          </a>
          と、ここからもう一度送れます。
        </p>
      )}
    </div>
  );
}
