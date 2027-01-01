import { defineParameterType } from "playwright-bdd";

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
