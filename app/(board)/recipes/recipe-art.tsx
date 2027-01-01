import type { DishRole } from "@/core/meal-plan";
import { DISH_ROLE_LABELS } from "./labels";

const COLORS = ["#ffd564", "#bed2f2", "#f5b196", "#c7dcd0", "#f3c1c4", "#cde0a6"];

type Props = { id: string; dishRole: DishRole; className?: string };

/** 料理の写真の代わり。写真を入れるまでは、色の付いた枠と種類を出す。 */
export function RecipeArt({ id, dishRole, className = "" }: Props) {
  // 開くたびに色が変わらないよう、番号から決める
  const color = COLORS[Number.parseInt(id.slice(0, 2), 16) % COLORS.length];
  return (
    <div
      aria-hidden="true"
      style={{ backgroundColor: color }}
      className={`grid place-items-center ${className}`}
    >
      <span className="border-brand text-brand grid aspect-square h-3/4 place-items-center rounded-full border-3 bg-white text-sm font-bold">
        {DISH_ROLE_LABELS[dishRole]}
      </span>
    </div>
  );
}
