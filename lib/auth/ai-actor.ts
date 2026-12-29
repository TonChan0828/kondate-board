import type { ExternalActor } from "@/core/actor";
import { AppError } from "@/core/errors";
import { connection } from "@/lib/db/client";

/** OAuth でつないだ AI。使う家族は、つなぐときではなく呼ばれるたびに決める。 */
export async function resolveAiActor(userId: string, clientId: string): Promise<ExternalActor> {
  const [row] = await connection()<{ household_id: string | null }[]>`
    select private.resolve_household(${userId}) as household_id`;
  if (!row?.household_id) {
    throw new AppError(
      "forbidden",
      "まだ家族に入っていません。先に献立ボードで家族を作ってください。",
    );
  }
  return {
    kind: "external",
    source: "mcp",
    userId,
    clientId,
    householdId: row.household_id,
    access: "propose",
  };
}
