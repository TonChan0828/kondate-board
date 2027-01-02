import Link from "next/link";
import { Screen } from "@/app/screen";

export default function NotFoundPage() {
  return (
    <Screen title="このレシピは見つかりません">
      <p className="mt-4 leading-relaxed">消されたか、アドレスが違います。</p>
      <Link
        href="/recipes"
        className="bg-brand mt-5 grid min-h-12 place-items-center rounded-xl font-bold text-white"
      >
        レシピの一覧へ
      </Link>
    </Screen>
  );
}
