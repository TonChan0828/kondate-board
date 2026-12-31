import { defineParameterType } from "playwright-bdd";

// 標準の {string} は、日本語の「」を引用符として扱わない
defineParameterType({
  name: "quoted",
  regexp: /「([^」]*)」/,
  transformer: (text: string) => text,
});
