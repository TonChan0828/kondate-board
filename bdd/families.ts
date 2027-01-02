import { test as base } from "playwright-bdd";
import { TestFamilies } from "@/tests/support/family";

/** シナリオごとに家族を作り、終わったら消す。 */
export const test = base.extend<{ families: TestFamilies }>({
  families: async ({}, provide) => {
    const families = new TestFamilies();
    await provide(families);
    await families.removeAll();
  },
});
