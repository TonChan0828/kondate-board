import { AppError, type Issue } from "@/core/errors";
import { logFailure } from "@/lib/log";

export type PublicError = {
  status: number;
  code: string;
  message: string;
  issues?: Issue[];
};

const APP_ERROR_STATUS = { unauthenticated: 401, forbidden: 403, invalid: 422 } as const;

const INSUFFICIENT_PRIVILEGE = "42501";

const CONNECTION_FAILURE =
  /^(ECONN\w+|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|ETIMEDOUT|EPIPE|CONNECT\w+|QUERY_TIMEOUT|QUEUE_TIMEOUT|08\w{3}|53300|57P0\d)$/;

/** where は、どの入口で起きたか。ログだけに使う。 */
export function toPublicError(error: unknown, where: string): PublicError {
  if (error instanceof AppError) {
    const { code, message, issues } = error;
    return { status: APP_ERROR_STATUS[code], code, message, ...(issues && { issues }) };
  }

  const code = errorCode(error);
  if (code === INSUFFICIENT_PRIVILEGE) {
    // ふだんは RLS による正しい拒否。権限の付け忘れでも同じ番号になるので、記録は残す
    logFailure(where, error, "warn");
    return { status: 403, code: "forbidden", message: "この操作は許可されていません。" };
  }

  logFailure(where, error);
  if (code && CONNECTION_FAILURE.test(code)) {
    return {
      status: 503,
      code: "unavailable",
      message: "いま利用できません。少し待ってからやり直してください。",
    };
  }
  return { status: 500, code: "internal", message: "処理に失敗しました。" };
}

export function errorResponse(error: unknown, where: string): Response {
  const { status, ...body } = toPublicError(error, where);
  return Response.json(
    { error: body },
    { status, headers: status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined },
  );
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}
