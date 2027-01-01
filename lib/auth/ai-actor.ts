import type { ExternalActor } from "@/core/actor";
import { AppError } from "@/core/errors";
import { householdIdOf, householdOf } from "./household";

/** OAuth でつないだ AI。使う家族は、つなぐときではなく呼ばれるたびに決める。 */
export async function resolveAiActor(userId: string, clientId: string): Promise<ExternalActor> {
  const householdId = await householdIdOf(userId);
  if (!householdId) throw new AppError("forbidden", "つないだ人が、まだ家族に入っていません。");
  return { kind: "external", source: "mcp", userId, clientId, householdId, access: "propose" };
}

export type AiHousehold = { id: string; name: string; canPropose: boolean };

/** AI をつなぐ前に、対象の家族とできることを本人に見せるため。 */
export async function householdForAi(userId: string): Promise<AiHousehold | null> {
  const household = await householdOf(userId);
  return household && { id: household.id, name: household.name, canPropose: household.canEdit };
}
