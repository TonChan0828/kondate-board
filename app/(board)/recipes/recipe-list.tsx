import Link from "next/link";
import { AppError } from "@/core/errors";
import type { Actor } from "@/core/actor";
import { RECIPES_PER_PAGE, searchRecipes, type RecipeList as Found } from "@/core/recipes";
import { Icon } from "../icons";
import { summaryOf } from "./labels";
import { listHref, MAX_PAGES, type ListParams, type ListQuery } from "./list-params";
import { RecipeArt } from "./recipe-art";

type Loaded = Found & { problem?: string };

export async function loadRecipes(actor: Actor, { query, pages }: ListParams): Promise<Loaded> {
  try {
    // ページごとに分けて読むと、そのあいだに登録されたとき、重複や抜けが出る
    return await searchRecipes(actor, query, pages * RECIPES_PER_PAGE);
  } catch (error) {
    // 条件は URL に手で書けるので、誤っていても画面は出す
    if (!(error instanceof AppError)) throw error;
    const problem = error.issues?.[0]?.message ?? error.message;
    return { recipes: [], has_more: false, problem };
  }
}

type Props = { found: Loaded; params: ListParams; selectedId?: string; canEdit: boolean };

export function RecipeList({ found, params, selectedId, canEdit }: Props) {
  const { recipes, has_more, problem } = found;
  return (
    <>
      <SearchBox params={params} problem={problem} />
      <Filters params={params} />
      {recipes.length > 0 ? (
        <ul
          aria-label="レシピの一覧"
          className="mt-4 grid grid-cols-2 gap-3.5 md:grid-cols-[repeat(auto-fill,minmax(8rem,1fr))]"
        >
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <Link
                href={listHref(params, {}, `/recipes/${recipe.id}`)}
                aria-current={recipe.id === selectedId ? "true" : undefined}
                className="aria-[current=true]:border-brand block h-full overflow-hidden rounded-2xl border-2 border-white bg-white"
              >
                <RecipeArt id={recipe.id} dishRole={recipe.dish_role} className="h-28 md:h-20" />
                <span className="block p-3">
                  <h2 className="line-clamp-3 text-sm leading-snug font-bold wrap-anywhere">
                    {recipe.title}
                  </h2>
                  <span className="mt-1 block text-xs">{summaryOf(recipe)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty isFiltered={Object.keys(params.query).length > 0} canEdit={canEdit} />
      )}
      {has_more && params.pages >= MAX_PAGES && (
        <p className="mt-5 text-center text-sm">
          これより先は出せません。条件を足して絞り込んでください。
        </p>
      )}
      {has_more && params.pages < MAX_PAGES && (
        <Link
          href={listHref(params, { pages: params.pages + 1 })}
          scroll={false}
          className="border-brand text-brand mt-5 grid min-h-12 place-items-center rounded-xl border-2 bg-white font-bold"
        >
          もっと見る
        </Link>
      )}
    </>
  );
}

function SearchBox({ params: { query }, problem }: { params: ListParams; problem?: string }) {
  const { q, ...others } = query;
  return (
    <form action="/recipes" role="search">
      {Object.entries(others).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label className="focus-within:outline-brand flex min-h-12 items-center gap-3 rounded-xl border border-slate-500 bg-white px-4 focus-within:outline-2">
        <Icon name="search" />
        <input
          // 条件を消したときに、前の言葉が欄に残らないようにする
          key={q}
          type="search"
          name="q"
          defaultValue={q}
          aria-label="料理名・材料で探す"
          placeholder="料理名・材料で探す"
          className="min-w-0 flex-1 outline-none"
        />
      </label>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          検索の条件が正しくありません（{problem}）
        </p>
      )}
    </form>
  );
}

const FILTERS: { label: string; condition: ListQuery }[] = [
  { label: "主菜", condition: { dish_role: "main" } },
  { label: "副菜", condition: { dish_role: "side" } },
  { label: "汁物", condition: { dish_role: "soup" } },
  { label: "20分以内", condition: { max_minutes: "20" } },
  { label: "肉", condition: { tag: "肉" } },
  { label: "魚", condition: { tag: "魚" } },
  { label: "作り置き", condition: { tag: "作り置き" } },
];
const NO_FILTER: ListQuery = { dish_role: undefined, max_minutes: undefined, tag: undefined };

function Filters({ params }: { params: ListParams }) {
  const { dish_role, max_minutes, tag } = params.query;
  const chips = FILTERS.map(({ label, condition }) => {
    const [[field, value]] = Object.entries(condition) as [[keyof ListQuery, string]];
    const isOn = params.query[field] === value;
    // もう一度選ぶと外れる
    return { label, isOn, href: listHref(params, { [field]: isOn ? undefined : value }) };
  });
  const all = {
    label: "すべて",
    isOn: !dish_role && !max_minutes && !tag,
    href: listHref(params, NO_FILTER),
  };
  return (
    <nav aria-label="絞り込み" className="mt-3.5 flex flex-wrap gap-2">
      {[all, ...chips].map(({ label, isOn, href }) => (
        <Link
          key={label}
          href={href}
          aria-current={isOn ? "true" : undefined}
          className="aria-[current=true]:border-brand aria-[current=true]:bg-accent grid min-h-11 place-items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-bold md:min-h-8 md:px-3 md:text-xs"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function Empty({ isFiltered, canEdit }: { isFiltered: boolean; canEdit: boolean }) {
  return (
    <div className="mt-4 rounded-2xl bg-white p-6 text-center leading-relaxed">
      {isFiltered ? (
        <>
          <p>条件に合うレシピは見つかりませんでした。</p>
          <Link href="/recipes" className="text-brand mt-2 inline-block font-bold underline">
            条件を消す
          </Link>
        </>
      ) : (
        <p>
          まだレシピがありません。
          {canEdit && "「レシピを登録」から、最初の1品を入れてください。"}
        </p>
      )}
    </div>
  );
}
