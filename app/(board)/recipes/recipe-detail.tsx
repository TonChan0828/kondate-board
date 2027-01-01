import Link from "next/link";
import { amountText } from "@/core/ingredient-amount";
import type { Recipe } from "@/core/recipes";
import { Icon } from "../icons";
import { summaryOf } from "./labels";
import { RecipeArt } from "./recipe-art";

const REGISTERED_VIA: Record<Recipe["registered_via"], string> = { screen: "手入力で登録" };

type Props = { recipe: Recipe; canEdit: boolean; backHref: string };

export function RecipeDetail({ recipe, canEdit, backHref }: Props) {
  return (
    <article className="md:border-brand -mx-5 -mt-6 overflow-hidden bg-white md:m-0 md:rounded-2xl md:border-2">
      <div className="relative">
        <RecipeArt id={recipe.id} dishRole={recipe.dish_role} className="h-52 md:h-36" />
        <Link
          href={backHref}
          aria-label="一覧に戻る"
          className="text-brand absolute top-4 left-4 grid size-11 place-items-center rounded-full bg-white md:hidden"
        >
          <Icon name="back" />
        </Link>
      </div>
      <div className="p-5 md:p-4">
        <h1 className="text-xl leading-snug font-bold wrap-anywhere md:text-lg">{recipe.title}</h1>
        <p className="mt-1 text-sm">{summaryOf(recipe)}</p>
        <p className="text-sm">
          {REGISTERED_VIA[recipe.registered_via]}・元のレシピは{recipe.servings}人分
        </p>

        <div className="mt-4 flex gap-2.5 empty:hidden">
          {recipe.source_url && (
            <a
              href={recipe.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="border-brand text-brand flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 text-sm font-bold"
            >
              <Icon name="external" className="size-4" />
              元のページ
            </a>
          )}
          {canEdit && (
            <Link
              href={`/recipes/${recipe.id}/edit`}
              className="border-brand text-brand grid min-h-11 flex-1 place-items-center rounded-xl border-2 text-sm font-bold"
            >
              直す
            </Link>
          )}
        </div>

        <h2 className="mt-6 font-bold">材料（{recipe.servings}人分）</h2>
        {recipe.ingredients.length > 0 ? (
          <table className="mt-1 w-full text-sm">
            <tbody>
              {recipe.ingredients.map((ingredient, index) => (
                <tr key={index} className="border-b border-slate-200">
                  <th scope="row" className="py-2.5 pr-3 text-left font-normal wrap-anywhere">
                    {ingredient.name}
                  </th>
                  <td className="py-2.5 text-right font-bold wrap-anywhere">
                    {amountText(ingredient)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2 text-sm">まだ書かれていません。</p>
        )}

        <h2 className="mt-6 font-bold">作り方</h2>
        {recipe.steps.length > 0 ? (
          <ol className="mt-2 space-y-3 text-sm">
            {recipe.steps.map((step, index) => (
              <li key={index} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="bg-accent grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 pt-0.5 leading-relaxed wrap-anywhere whitespace-pre-wrap">
                  {step}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm">まだ書かれていません。</p>
        )}
      </div>
    </article>
  );
}
