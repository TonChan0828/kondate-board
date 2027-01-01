import { redirect } from "next/navigation";
import { Screen } from "@/app/screen";
import type { Visitor } from "@/lib/auth/visitor";

type Props = { visitor: Exclude<Visitor, { state: "ready" }>; next: string };

/** 画面を見せられないときの案内。next は、ログインのあとに戻る場所。 */
export function NotReady({ visitor, next }: Props) {
  switch (visitor.state) {
    case "logged-out":
      return redirect(`/login?${new URLSearchParams({ next })}`);
    case "no-household":
      return (
        <Screen title="まだ家族に入っていません">
          <p className="mt-4 leading-relaxed">
            献立ボードは、家族ごとに使います。家族の管理者に、加えてもらってください。
          </p>
        </Screen>
      );
    case "unavailable":
      return (
        <Screen title="いま確かめられません">
          <p className="mt-4 leading-relaxed">
            少し待ってから、このページを読み込み直してください。
          </p>
        </Screen>
      );
  }
}
