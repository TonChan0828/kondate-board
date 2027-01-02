import type { DishRole } from "@/core/meal-plan";

export const DISH_ROLE_LABELS: Record<DishRole, string> = {
  main: "主菜",
  side: "副菜",
  soup: "汁物",
};

type Summary = { minutes: number | null; dish_role: DishRole; tags: string[] };

/** 「25分・主菜・肉」のような、料理の下に出す1行。 */
export function summaryOf({ minutes, dish_role, tags }: Summary): string {
  return [minutes && `${minutes}分`, DISH_ROLE_LABELS[dish_role], ...tags]
    .filter(Boolean)
    .join("・");
}
