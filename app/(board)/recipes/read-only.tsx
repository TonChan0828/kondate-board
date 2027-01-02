import { Board } from "../board";

/** 「見るだけ」の人が、書き込む画面を直接開いたとき。 */
export function ReadOnly({ current }: { current: "recipes" | "add" }) {
  return (
    <Board current={current} canEdit={false}>
      <p className="rounded-2xl bg-white p-5 leading-relaxed">
        「見るだけ」の権限では、レシピを登録したり直したりできません。家族の管理者に頼んでください。
      </p>
    </Board>
  );
}
