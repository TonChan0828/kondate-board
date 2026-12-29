import { AppError } from "@/core/errors";

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError("invalid", "入力の内容に誤りがあります。", [
      { path: "", message: "本文を JSON として読み取れません" },
    ]);
  }
}
