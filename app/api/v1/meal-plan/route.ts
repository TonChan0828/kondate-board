import { AppError } from "@/core/errors";
import { readApiKey } from "@/lib/auth/api-key";
import { errorResponse } from "@/lib/http/errors";

export async function GET(request: Request): Promise<Response> {
  try {
    if (!readApiKey(request.headers.get("authorization"))) {
      throw new AppError("unauthenticated", "APIキーが必要です。");
    }
    return Response.json({ days: [] });
  } catch (error) {
    return errorResponse(error);
  }
}
