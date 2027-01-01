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

export type AiHousehold = { id: string; name: string; canPropose: boolean };

/** AI をつなぐ前に、対象の家族とできることを本人に見せるため。 */
export async function householdForAi(userId: string): Promise<AiHousehold | null> {
  const householdId = await resolveHousehold(userId);
  if (!householdId) return null;
  const [household] = await withActor(
    { kind: "human", userId, householdId },
    (tx) => tx<AiHousehold[]>`
      select id, name, private.can_edit(id) as "canPropose"
      from public.households where id = ${householdId}`,
  );
  return household ?? null;
}

async function resolveHousehold(userId: string): Promise<string | null> {
  const [row] = await connection()<{ household_id: string | null }[]>`
    select private.resolve_household(${userId}) as household_id`;
  return row?.household_id ?? null;
}
