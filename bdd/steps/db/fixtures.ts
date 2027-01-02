import { createBdd } from "playwright-bdd";
import { test as base } from "@/bdd/families";
import type { HumanActor } from "@/core/actor";
import type { TestFamilies } from "@/tests/support/family";

/** シナリオに出てくる家族と人。名前で引く。 */
export class World {
  readonly #households = new Map<string, string>();
  readonly #people = new Map<string, HumanActor>();

  constructor(private readonly families: TestFamilies) {}

  async addOwner(person: string, household: string): Promise<void> {
    const [householdId, userId] = await Promise.all([
      this.families.createHousehold(household),
      this.families.createUser(),
    ]);
    await this.families.join(householdId, userId, "owner");
    this.#households.set(household, householdId);
    this.#people.set(person, { kind: "human", userId, householdId });
  }

  household(name: string): string {
    return found(this.#households, name);
  }

  person(name: string): HumanActor {
    return found(this.#people, name);
  }
}

function found<T>(map: Map<string, T>, name: string): T {
  const value = map.get(name);
  if (value === undefined) throw new Error(`「${name}」は、まだ出てきていません`);
  return value;
}

/** 家族の外の人が、読み書きを試した結果。 */
export type Attempt = { table: string; before: unknown[]; seen: unknown[]; changed: number[] };

/** 1つのシナリオの中で、ステップどうしが受け渡す内容。 */
type Scenario = {
  recipeId?: string;
  recipe?: Record<string, unknown>;
  found?: string[];
  failure?: unknown;
  attempts?: Attempt[];
};

export const test = base.extend<{ world: World; scenario: Scenario }>({
  world: async ({ families }, provide) => {
    await provide(new World(families));
  },
  scenario: async ({}, provide) => {
    await provide({});
  },
});

export const { Given, When, Then } = createBdd(test);

Given("{person}は{quoted}の管理者である", async ({ world }, person: string, household: string) => {
  await world.addOwner(person, household);
});
