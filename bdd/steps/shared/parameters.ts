import { defineParameterType } from "playwright-bdd";
import type { DishRole } from "@/core/meal-plan";

// 標準の {string} は、日本語の「」を引用符として扱わない
defineParameterType({
  name: "quoted",
  regexp: /「([^」]*)」/,
  transformer: (text: string) => text,
});

defineParameterType({
  name: "person",
  regexp: /翔|さくら|けんた|田中/,
  transformer: (name: string) => name,
});

// シナリオは年を省いて書く。献立の例は、どれも2026年の年末
defineParameterType({
  name: "date",
  regexp: /(\d+)月(\d+)日/,
  transformer: (month: string, day: string) =>
    `2026-${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
});

const DISH_ROLES: Record<string, DishRole> = { 主菜: "main", 副菜: "side", 汁物: "soup" };

export function dishRoleOf(word: string): DishRole {
  const role = DISH_ROLES[word];
  if (!role) throw new Error(`知らない種類です: ${word}`);
  return role;
}

defineParameterType({ name: "dishRole", regexp: /主菜|副菜|汁物/, transformer: dishRoleOf });
