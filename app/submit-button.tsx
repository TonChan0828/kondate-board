"use client";

import { useFormStatus } from "react-dom";

/** 送っているあいだは押せないボタン。2回目の送信は「処理済み」として失敗し、案内が食い違う。 */
export function SubmitButton({ className = "", ...props }: React.ComponentProps<"button">) {
  const { pending } = useFormStatus();
  return (
    <button
      {...props}
      disabled={pending}
      className={`min-h-12 w-full rounded-xl px-4 font-bold disabled:opacity-60 ${className}`}
    />
  );
}
