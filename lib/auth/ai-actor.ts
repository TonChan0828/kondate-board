import type { ExternalActor } from "@/core/actor";
import { AppError } from "@/core/errors";
import { connection } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";

/** OAuth でつないだ AI。使う家族は、つなぐときではなく呼ばれるたびに決める。 */
export async function resolveAiActor(userId: string, clientId: string): Promise<ExternalActor> {
  const householdId = await resolveHousehold(userId);
  if (!householdId) throw new AppError("forbidden", "つないだ人が、まだ家族に入っていません。");
  return { kind: "external", source: "mcp", userId, clientId, householdId, access: "propose" };
}

/** AI をつなぐ前に、どの家族が対象になるかを本人に見せるため。 */
export async function householdForAi(userId: string): Promise<{ name: string } | null> {
  const householdId = await resolveHousehold(userId);
  if (!householdId) return null;
  const [household] = await withActor(
    { kind: "human", userId },
    (tx) => tx<{ name: string }[]>`
      select name from public.households where id = ${householdId}`,
  );
  return household ?? null;
}

async function resolveHousehold(userId: string): Promise<string | null> {
  const [row] = await connection()<{ household_id: string | null }[]>`
    select private.resolve_household(${userId}) as household_id`;
  return row?.household_id ?? null;
}
