"use client";

import { Screen } from "@/app/screen";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <Screen title="いま表示できません">
      <p className="mt-4 leading-relaxed">少し待ってから、もう一度お試しください。</p>
      <button
        type="button"
        onClick={() => retry()}
        className="bg-brand mt-5 min-h-12 w-full rounded-xl px-4 font-bold text-white"
      >
        もう一度表示する
      </button>
    </Screen>
  );
}
