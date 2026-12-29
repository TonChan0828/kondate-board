import type { ExternalActor } from "@/core/actor";
import { AppError } from "@/core/errors";
import { connection } from "@/lib/db/client";
import { hashApiKey, readApiKey } from "./api-key";

type ResolvedKey = {
  key_id: string;
  household_id: string;
  user_id: string;
  access: "read" | "propose";
};

export async function authenticateApiKey(request: Request): Promise<ExternalActor> {
  const key = readApiKey(request.headers.get("authorization"));
  if (!key) throw new AppError("unauthenticated", "APIキーが必要です。");

  const [resolved] = await connection()<ResolvedKey[]>`
    select key_id, household_id, user_id, access from private.resolve_api_key(${hashApiKey(key)})`;
  if (!resolved) throw new AppError("unauthenticated", "このAPIキーは使えません。");

  return {
    kind: "external",
    source: "api",
    userId: resolved.user_id,
    clientId: `api:${resolved.key_id}`,
    householdId: resolved.household_id,
    access: resolved.access,
  };
}
