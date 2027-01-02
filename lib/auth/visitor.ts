import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import type { HumanActor } from "@/core/actor";
import { logFailure } from "@/lib/log";
import { createSessionClient } from "@/lib/supabase/server";
import { isTemporary } from "@/lib/supabase/temporary-error";
import { householdOf, type Household } from "./household";

export type Visitor =
  | { state: "ready"; actor: HumanActor; household: Household }
  | { state: "logged-out" }
  | { state: "no-household" }
  | { state: "unavailable" };

/** 画面を操作している人を特定する。画面を開くときだけでなく、送信のたびに呼ぶ。 */
export const identifyVisitor = cache(async (): Promise<Visitor> => {
  try {
    const { auth } = await createSessionClient();
    const { data: login, error } = await auth.getUser();
    if (error && isTemporary(error)) return unavailable(error);
    if (!login.user) return { state: "logged-out" };

    // getUser は、AI に渡したトークンでも本人として答える。AI の操作を人の操作と取り違えないよう、
    // AI のトークンだけにある項目を調べる
    const { data: token, error: tokenError } = await auth.getClaims();
    if (tokenError && isTemporary(tokenError)) return unavailable(tokenError);
    if (!token) return { state: "logged-out" };
    if ("client_id" in token.claims) {
      const ai = z.uuid().safeParse(token.claims.client_id).data ?? "";
      logFailure("visitor", { code: `ai_token_as_login ${ai}`.trim() }, "warn");
      return { state: "logged-out" };
    }

    const userId = login.user.id;
    const household = await householdOf(userId);
    if (!household) return { state: "no-household" };
    const actor: HumanActor = { kind: "human", userId, householdId: household.id };
    return { state: "ready", actor, household };
  } catch (error) {
    // Next.js は、事前に作れない画面を例外で見分ける。受け止めると、ビルドのたびに障害の記録が残る
    unstable_rethrow(error);
    return unavailable(error);
  }
});

function unavailable(error: unknown): Visitor {
  logFailure("visitor", error);
  return { state: "unavailable" };
}
