"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { removeRecipe } from "./actions";
import { FailureNotice } from "./failure-notice";
import { useFocusOnFailure, useSend } from "./use-send";

// 返事が届かなかっただけで、消えていることもある
const NOT_SENT = "消せたかどうかを確かめられませんでした。通信を確かめて、もう一度お試しください。";
const BUTTON = "min-h-12 flex-1 rounded-xl border-2 bg-white px-4 font-bold disabled:opacity-60";

export function RemoveRecipe({ id, householdId }: { id: string; householdId: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "asking" | "cancelled">("idle");
  const { failure, failedTimes, isSending, send } = useSend(NOT_SENT, () =>
    router.replace("/recipes"),
  );
  const area = useFocusOnFailure<HTMLElement>(failedTimes);
  return (
    <section ref={area} aria-label="レシピを消す" className="mt-8 space-y-3">
      {failure && <FailureNotice failure={failure} />}
      {step === "asking" ? (
        <div role="group" aria-labelledby="remove-question" className="rounded-2xl bg-white p-4">
          <p id="remove-question" className="text-sm leading-relaxed">
            このレシピを消しますか？元には戻せません。献立に入れた料理の名前は残ります。
          </p>
          <div className="mt-3 flex gap-2.5">
            <button
              type="button"
              autoFocus
              disabled={isSending}
              onClick={() => setStep("cancelled")}
              className={`border-brand text-brand ${BUTTON}`}
            >
              やめる
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={() => send(() => removeRecipe(householdId, id))}
              className={`border-red-800 text-red-800 ${BUTTON}`}
            >
              消す
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          autoFocus={step === "cancelled"}
          onClick={() => setStep("asking")}
          className={`w-full border-red-800 text-red-800 ${BUTTON}`}
        >
          このレシピを消す
        </button>
      )}
    </section>
  );
}
