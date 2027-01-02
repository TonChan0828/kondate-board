import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRecipe } from "@/core/recipes";
import { identifyVisitor } from "@/lib/auth/visitor";
import { Board } from "../../../board";
import { NotReady } from "../../../not-ready";
import { read } from "../../../read";
import { draftOf } from "../../draft";
import { ReadOnly } from "../../read-only";
import { RecipeForm } from "../../recipe-form";
import { RemoveRecipe } from "../../remove-recipe";

export const metadata: Metadata = { title: "レシピを直す | 献立ボード" };

export default async function EditRecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const visitor = await identifyVisitor();
  if (visitor.state !== "ready") {
    return <NotReady visitor={visitor} next={`/recipes/${encodeURIComponent(id)}/edit`} />;
  }
  const recipe = await read("/recipes/[id]/edit", () => getRecipe(visitor.actor, id));
  if (!recipe) notFound();
  if (!visitor.household.canEdit) return <ReadOnly current="recipes" />;
  return (
    <Board current="recipes" canEdit>
      <div className="mx-auto max-w-xl">
        <h1 className="mb-4 text-2xl font-bold">レシピを直す</h1>
        <RecipeForm id={recipe.id} householdId={visitor.household.id} initial={draftOf(recipe)} />
        <RemoveRecipe id={recipe.id} householdId={visitor.household.id} />
      </div>
    </Board>
  );
}
