import type { APIResponse } from "@playwright/test";
import { createBdd, test as base } from "playwright-bdd";

/** 1つのシナリオの中で、ステップどうしが受け渡す内容。 */
type Scenario = {
  response?: APIResponse;
};

export const test = base.extend<{ scenario: Scenario }>({
  scenario: async ({}, provide) => {
    await provide({});
  },
});

export const { Given, When, Then } = createBdd(test);
