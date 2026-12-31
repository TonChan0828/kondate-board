import { afterAll, describe, expect, it } from "vitest";
import { TestFamilies, type Role } from "@/tests/support/family";
import { householdForAi } from "./ai-actor";

const families = new TestFamilies();
afterAll(() => families.removeAll());

describe("AI をつなぐ前に、対象の家族とできることを確かめる", () => {
  it.each<[Role, boolean]>([
    ["owner", true],
    ["editor", true],
    ["viewer", false],
  ])("%s がつなぐ AI が提案できるか: %s", async (role, canPropose) => {
    const { householdId, userId } = await families.createFamily(role);
    expect(await householdForAi(userId)).toEqual({
      id: householdId,
      name: "テストの家族",
      canPropose,
    });
  });

  it("家族に入っていなければ、対象はない", async () => {
    expect(await householdForAi(await families.createUser())).toBeNull();
  });
});
