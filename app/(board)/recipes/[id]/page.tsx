import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRecipe } from "@/core/recipes";
import { identifyVisitor } from "@/lib/auth/visitor";
import { NotReady } from "../../not-ready";
import { read } from "../../read";
import { RecipeBrowser } from "../browser";
import { listHref, readListParams, type SearchParams } from "../list-params";

export const metadata: Metadata = { title: "レシピ | 献立ボード" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> };

export default async function RecipePage({ params, searchParams }: Props) {
  const { id } = await params;
  const list = readListParams(await searchParams);
  const visitor = await identifyVisitor();
  if (visitor.state !== "ready") {
    const next = listHref(list, {}, `/recipes/${encodeURIComponent(id)}`);
    return <NotReady visitor={visitor} next={next} />;
  }
  const recipe = await read("/recipes/[id]", () => getRecipe(visitor.actor, id));
  if (!recipe) notFound();
  return <RecipeBrowser visitor={visitor} params={list} recipe={recipe} />;
}
