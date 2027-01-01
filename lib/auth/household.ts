import { connection } from "@/lib/db/client";
import { withActor } from "@/lib/db/with-actor";

export type Household = { id: string; name: string; canEdit: boolean };

export async function householdIdOf(userId: string): Promise<string | null> {
  const [row] = await connection()<{ household_id: string | null }[]>`
    select private.resolve_household(${userId}) as household_id`;
  return row?.household_id ?? null;
}

/** 本人が入っている家族と、そこで書き込めるか。 */
export async function householdOf(userId: string): Promise<Household | null> {
  const householdId = await householdIdOf(userId);
  if (!householdId) return null;
  const [household] = await withActor(
    { kind: "human", userId, householdId },
    (tx) => tx<Household[]>`
      select id, name, private.can_edit(id) as "canEdit"
      from public.households where id = ${householdId}`,
  );
  return household ?? null;
}
