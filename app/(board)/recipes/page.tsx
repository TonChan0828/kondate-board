import type { Metadata } from "next";
import { identifyVisitor } from "@/lib/auth/visitor";
import { NotReady } from "../not-ready";
import { RecipeBrowser } from "./browser";
import { listHref, readListParams, type SearchParams } from "./list-params";

export const metadata: Metadata = { title: "レシピ | 献立ボード" };

type Props = { searchParams: Promise<SearchParams> };

export default async function RecipesPage({ searchParams }: Props) {
  const params = readListParams(await searchParams);
  const visitor = await identifyVisitor();
  if (visitor.state !== "ready") return <NotReady visitor={visitor} next={listHref(params)} />;
  return <RecipeBrowser visitor={visitor} params={params} />;
}
