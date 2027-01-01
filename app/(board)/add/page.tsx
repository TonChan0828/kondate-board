import type { Metadata } from "next";
import { identifyVisitor } from "@/lib/auth/visitor";
import { Board } from "../board";
import { NotReady } from "../not-ready";
import { EMPTY_DRAFT } from "../recipes/draft";
import { ReadOnly } from "../recipes/read-only";
import { RecipeForm } from "../recipes/recipe-form";

export const metadata: Metadata = { title: "登録 | 献立ボード" };

export default async function AddPage() {
  const visitor = await identifyVisitor();
  if (visitor.state !== "ready") return <NotReady visitor={visitor} next="/add?tab=recipe" />;
  if (!visitor.household.canEdit) return <ReadOnly current="add" />;
  return (
    <Board current="add" canEdit>
      <div className="mx-auto max-w-xl">
        <h1 className="mb-4 text-2xl font-bold">レシピの登録</h1>
        <RecipeForm id={null} householdId={visitor.household.id} initial={EMPTY_DRAFT} />
      </div>
    </Board>
  );
}
