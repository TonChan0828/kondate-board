export type Issue = { path: string; message: string };

export type AppErrorCode = "unauthenticated" | "forbidden" | "invalid";

/** 呼び出した側が直せる失敗。message はそのまま相手に見せる。 */
export class AppError extends Error {
  override readonly name = "AppError";

  constructor(
    readonly code: AppErrorCode,
    message: string,
    readonly issues?: Issue[],
  ) {
    super(message);
  }
}
