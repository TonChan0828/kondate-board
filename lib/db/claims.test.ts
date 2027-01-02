import { describe, expect, it } from "vitest";
import type { ExternalActor } from "@/core/actor";
import { claimsOf } from "./claims";

const external: ExternalActor = {
  kind: "external",
  source: "api",
  userId: "user",
  clientId: "api:key",
  householdId: "household",
  access: "propose",
};

describe("DB に伝える、誰の操作か", () => {
  it("人の操作には、外部からの印を付けない", () => {
    expect(claimsOf({ kind: "human", userId: "user", householdId: "home" })).toEqual({
      sub: "user",
      role: "authenticated",
    });
  });

  it("外部からの操作には、相手・家族・権限を付ける", () => {
    expect(claimsOf(external)).toEqual({
      sub: "user",
      role: "authenticated",
      client_id: "api:key",
      household_id: "household",
      access: "propose",
    });
  });

  it.each(["userId", "clientId", "householdId"] as const)(
    "外部からの操作で %s が空なら、人の操作として扱わずに止める",
    (field) => {
      expect(() => claimsOf({ ...external, [field]: "" })).toThrow();
    },
  );
});
