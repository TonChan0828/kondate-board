const FIELDS = ["q", "dish_role", "max_minutes", "tag"] as const;
export const MAX_PAGES = 20;

export type ListQuery = Partial<Record<(typeof FIELDS)[number], string>>;
export type ListParams = { query: ListQuery; pages: number };
export type SearchParams = Record<string, string | string[] | undefined>;

/** 一覧の条件は URL に残す。レシピを開いて戻っても、人に送っても、同じ一覧になる。 */
export function readListParams(params: SearchParams): ListParams {
  const query: ListQuery = {};
  for (const field of FIELDS) {
    const value = params[field];
    if (typeof value === "string" && value) query[field] = value;
  }
  const pages = Number(params.pages);
  const isValid = Number.isInteger(pages) && pages >= 1;
  return { query, pages: isValid ? Math.min(pages, MAX_PAGES) : 1 };
}

/** 条件を変えたリンク。条件が変われば、最初のページから見せる。 */
export function listHref(
  { query, pages }: ListParams,
  change: ListQuery & { pages?: number } = {},
  path = "/recipes",
): string {
  const { pages: nextPages, ...changedQuery } = change;
  const isSameQuery = Object.keys(changedQuery).length === 0;
  const params = new URLSearchParams();
  for (const field of FIELDS) {
    const value = { ...query, ...changedQuery }[field];
    if (value) params.set(field, value);
  }
  const shown = nextPages ?? (isSameQuery ? pages : 1);
  if (shown > 1) params.set("pages", String(shown));
  return params.size > 0 ? `${path}?${params}` : path;
}
