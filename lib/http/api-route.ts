import type { ExternalActor } from "@/core/actor";
import { authenticateApiKey } from "@/lib/auth/api-actor";
import { errorResponse } from "./errors";

type Handler = (request: Request) => Promise<Response>;

/** APIキーで相手を特定してから run を呼ぶ。失敗は、すべて同じ形の応答に変える。 */
export function apiRoute(
  name: string,
  run: (actor: ExternalActor, request: Request) => Promise<Response>,
): Handler {
  return async (request) => {
    try {
      return await run(await authenticateApiKey(request), request);
    } catch (error) {
      return errorResponse(error, name);
    }
  };
}

export const queryOf = (request: Request) => Object.fromEntries(new URL(request.url).searchParams);
