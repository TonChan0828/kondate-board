"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeRecipe } from "./actions";
import { FailureNotice } from "./failure-notice";
import { useSend } from "./use-send";

const BUTTON = "min-h-12 flex-1 rounded-xl border-2 bg-white px-4 font-bold disabled:opacity-60";

export function RemoveRecipe({ id }: { id: string }) {
  const router = useRouter();
  const [isAsking, setIsAsking] = useState(false);
  const { failure, isSending, send } = useSend(() => router.replace("/recipes"));
  return (
    <section aria-label="レシピを消す" className="mt-8 space-y-3">
      {failure && <FailureNotice failure={failure} />}
      {isAsking ? (
        <div className="rounded-2xl bg-white p-4">
          <p className="text-sm leading-relaxed">
            このレシピを消しますか？元には戻せません。献立に入れた料理の名前は残ります。
          </p>
          <div className="mt-3 flex gap-2.5">
            <button
              type="button"
              disabled={isSending}
              onClick={() => setIsAsking(false)}
              className={`border-brand text-brand ${BUTTON}`}
            >
              やめる
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={() => send(() => removeRecipe(id))}
              className={`border-red-800 text-red-800 ${BUTTON}`}
            >
              消す
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsAsking(true)}
          className={`w-full border-red-800 text-red-800 ${BUTTON}`}
        >
          このレシピを消す
        </button>
      )}
    </section>
  );
}
