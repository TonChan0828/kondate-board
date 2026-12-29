import type { Actor } from "@/core/actor";

export type Claims = {
  sub: string;
  role: "authenticated";
  client_id?: string;
  household_id?: string;
  access?: "read" | "propose";
};

export function claimsOf(actor: Actor): Claims {
  if (!actor.userId) throw new Error("actor has no user id");
  const claims: Claims = { sub: actor.userId, role: "authenticated" };
  if (actor.kind === "human") return claims;

  // client_id が空のまま進むと、RLS が「人の操作」と判定し、献立を書けてしまう
  if (!actor.clientId || !actor.householdId) throw new Error("external actor is incomplete");
  return {
    ...claims,
    client_id: actor.clientId,
    household_id: actor.householdId,
    access: actor.access,
  };
}
