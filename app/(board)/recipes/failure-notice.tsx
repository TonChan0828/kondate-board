import type { Failure } from "./actions";

const LINK = "font-bold underline";

export function FailureNotice({ failure }: { failure: Failure }) {
  return (
    <div
      role="alert"
      tabIndex={-1}
      className="rounded-xl bg-red-50 p-3 text-sm leading-relaxed text-red-900"
    >
      <p>{failure.message}</p>
      {failure.existingId && (
        <a href={`/recipes/${failure.existingId}`} className={LINK}>
          登録済みのレシピを見る
        </a>
      )}
      {failure.needsLogin && (
        <p>
          <a href="/login" target="_blank" className={LINK}>
            別のタブでログインする
          </a>
          と、ここからもう一度送れます。
        </p>
      )}
    </div>
  );
}
