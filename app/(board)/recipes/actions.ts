"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { HumanActor } from "@/core/actor";
import type { Issue } from "@/core/errors";
import { deleteRecipe, DuplicateLinkError, registerRecipe, updateRecipe } from "@/core/recipes";
import { parseInput } from "@/core/validation";
import { identifyVisitor } from "@/lib/auth/visitor";
import { toPublicError } from "@/lib/http/errors";
import { toRecipeInput, type RecipeDraft } from "./draft";

export type Failure = {
  message: string;
  issues?: Issue[];
  /** 同じリンクで登録済みのレシピ。 */
  existingId?: string;
  isLoggedOut?: boolean;
};
export type Result = { id: string } | { failure: Failure };

// 送信は、画面を通さずに呼べる。形が違うものは、変換する前に断る
const recipeDraft: z.ZodType<RecipeDraft> = z.object({
  title: z.string(),
  dish_role: z.string(),
  servings: z.string(),
  minutes: z.string(),
  source_url: z.string(),
  tags: z.array(z.string()),
  ingredients: z.array(z.object({ name: z.string(), amount: z.string() })),
  steps: z.array(z.string()),
});

/** id がなければ新しく登録し、あれば変更する。 */
export async function saveRecipe(id: string | null, draft: unknown): Promise<Result> {
  return asVisitor("save recipe", async (actor) => {
    const input = toRecipeInput(parseInput(recipeDraft, draft));
    if (id === null) return registerRecipe(actor, input);
    await updateRecipe(actor, String(id), input);
    return { id: String(id) };
  });
}

export async function removeRecipe(id: string): Promise<Result> {
  return asVisitor("remove recipe", async (actor) => {
    await deleteRecipe(actor, String(id));
    return { id: String(id) };
  });
}

/** 画面を開いたあとでログインや権限が変わることがあるので、送信のたびに確かめ直す。 */
async function asVisitor(
  where: string,
  run: (actor: HumanActor) => Promise<{ id: string }>,
): Promise<Result> {
  const visitor = await identifyVisitor();
  switch (visitor.state) {
    case "logged-out":
      return { failure: { message: "ログインが切れました。", isLoggedOut: true } };
    case "no-household":
      return { failure: { message: "家族から外れているため、保存できません。" } };
    case "unavailable":
      return { failure: { message: "保存できませんでした。少し待ってからやり直してください。" } };
  }
  try {
    const saved = await run(visitor.actor);
    revalidatePath("/recipes", "layout");
    return saved;
  } catch (error) {
    return { failure: explain(error, where) };
  }
}

function explain(error: unknown, where: string): Failure {
  const { code, message, issues } = toPublicError(error, where);
  if (error instanceof DuplicateLinkError) return { message, issues, existingId: error.existingId };
  if (code === "forbidden") return { message: "この家族のレシピを変える権限がありません。" };
  if (code === "invalid") return { message, issues };
  return { message: "保存できませんでした。少し待ってからやり直してください。" };
}
