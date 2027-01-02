import Link from "next/link";
import type { Recipe } from "@/core/recipes";
import type { Visitor } from "@/lib/auth/visitor";
import { Board } from "../board";
import { Icon } from "../icons";
import { read } from "../read";
import { listHref, type ListParams } from "./list-params";
import { RecipeDetail } from "./recipe-detail";
import { loadRecipes, RecipeList } from "./recipe-list";

type Props = {
  visitor: Extract<Visitor, { state: "ready" }>;
  params: ListParams;
  recipe?: Recipe;
};

/** PC では一覧と詳細を並べる。スマホでは、レシピを選ぶまでは一覧、選んだら詳細だけを出す。 */
export async function RecipeBrowser({ visitor, params, recipe }: Props) {
  const { canEdit } = visitor.household;
  const found = await read("/recipes", () => loadRecipes(visitor.actor, params));
  // 詳細を開いているあいだは、料理名のほうを画面の見出しにする
  const Title = recipe ? "p" : "h1";
  return (
    <Board current="recipes" canEdit={canEdit}>
      <div className={recipe && "hidden md:block"}>
        <header className="mb-3.5 flex min-h-11 items-center justify-between gap-3">
          <Title className="text-2xl font-bold">レシピ</Title>
          {canEdit && (
            <Link
              href="/add?tab=recipe"
              className="bg-brand flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold text-white"
            >
              <Icon name="plus" className="size-4" />
              レシピを登録
            </Link>
          )}
        </header>
      </div>
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start md:gap-5">
        <section aria-label="一覧" className={recipe && "hidden md:block"}>
          <RecipeList found={found} params={params} selectedId={recipe?.id} canEdit={canEdit} />
        </section>
        {recipe ? (
          <RecipeDetail recipe={recipe} canEdit={canEdit} backHref={listHref(params)} />
        ) : (
          <p className="hidden rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-sm leading-relaxed md:block">
            レシピを選ぶと、ここに材料と作り方が出ます。
          </p>
        )}
      </div>
    </Board>
  );
}
