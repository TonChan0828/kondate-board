import { z } from "zod";
import { ja } from "zod/locales";
import { AppError } from "./errors";

z.config(ja());

/** 画面・API・MCP・貼り付けのどこから来た入力も、ここで検査する。 */
export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError(
    "invalid",
    "入力の内容に誤りがあります。",
    result.error.issues.map(({ path, message }) => ({ path: path.join("."), message })),
  );
}

const DATE_ERROR = "日付は 2026-12-28 の形で、実在する日にしてください";

export const isoDate = z.iso
  // 誤りが見つかっても続けて期間を計算すると、存在しない日が実行場所の時差で別の日に読み替えられる
  .date({ error: DATE_ERROR, abort: true })
  // PostgreSQL の date には西暦0年がない
  .refine((date) => date >= "0001-01-01", { error: DATE_ERROR, abort: true });

export const STORABLE_ERROR = { error: "保存できない文字が含まれています" };

/** PostgreSQL の smallint に入る最大の数。 */
export const SMALLINT_MAX = 32_767;

/** 人数や分など、1以上の整数。missing は、書かれていないときの文。 */
export function count(missing = "数を入れてください") {
  return z
    .int({ error: ({ input }) => (input === undefined ? missing : "整数にしてください") })
    .positive({ error: "1以上にしてください" })
    .max(SMALLINT_MAX, { error: `${SMALLINT_MAX}以下にしてください` });
}

/** 前後の空白を除いた、1文字以上の文字列。 */
export function text(max: number) {
  return z
    .string()
    .trim()
    .min(1, { error: "空にはできません" })
    .max(max, { error: `${max}文字までにしてください` })
    .refine(isStorable, STORABLE_ERROR);
}

/** PostgreSQL の text と jsonb は、NUL 文字と、対にならないサロゲートを保存できない。 */
export function isStorable(value: string): boolean {
  return value.isWellFormed() && !value.includes("\0");
}
