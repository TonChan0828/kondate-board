import { useState, useTransition } from "react";
import type { Failure, Result } from "./actions";

const NOT_SENT: Failure = {
  message: "保存できませんでした。通信を確かめて、もう一度お試しください。",
};

/** 送信の状態。失敗しても画面を入れ替えず、入力した内容を残す。 */
export function useSend(onDone: (id: string) => void) {
  const [failure, setFailure] = useState<Failure>();
  const [isSending, startSending] = useTransition();

  function send(request: () => Promise<Result>) {
    startSending(async () => {
      // 通信が切れると、結果ではなく例外になる
      const result = await request().catch((): Result => ({ failure: NOT_SENT }));
      if ("failure" in result) setFailure(result.failure);
      else onDone(result.id);
    });
  }
  return { failure, setFailure, isSending, send };
}
