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

const DISH_ROLES: Record<string, DishRole> = { 主菜: "main", 副菜: "side", 汁物: "soup" };
defineParameterType({
  name: "dishRole",
  regexp: /主菜|副菜|汁物/,
  transformer: (word: string) => DISH_ROLES[word]!,
});
