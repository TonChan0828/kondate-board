import { startTransition, useEffect, useRef, useState, useTransition } from "react";
import type { Failure, Result } from "./actions";

/** 送信の状態。失敗しても画面を入れ替えず、入力した内容を残す。notSent は、通信が切れたときの文。 */
export function useSend(notSent: string, onDone: (id: string) => void) {
  const [failure, setFailure] = useState<Failure>();
  const [failedTimes, setFailedTimes] = useState(0);
  const [isSending, startSending] = useTransition();

  function send(request: () => Promise<Result>) {
    startSending(async () => {
      // 通信が切れると、結果ではなく例外になる
      const result = await request().catch((): Result => ({ failure: { message: notSent } }));
      // await のあとの更新は、包み直さないと「送信中」が終わる前に画面に出る
      startTransition(() => {
        if ("id" in result) return onDone(result.id);
        setFailure(result.failure);
        setFailedTimes((times) => times + 1);
      });
    });
  }
  return { failure, setFailure, failedTimes, isSending, send };
}

/** 送信に失敗したら、直す欄か、失敗の知らせへ移る。 */
export function useFocusOnFailure<Area extends HTMLElement>(failedTimes: number) {
  const area = useRef<Area>(null);
  // 失敗の中身ではなく回数を見る。欄を直すたびに中身が変わり、打っている途中で別の欄に飛ぶため
  useEffect(() => {
    if (failedTimes === 0) return;
    const field = area.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return area.current?.querySelector<HTMLElement>('[role="alert"]')?.focus();
    // focus だけでは、下に固定したボタンの裏に隠れたままになる
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
  }, [failedTimes]);
  return area;
}
