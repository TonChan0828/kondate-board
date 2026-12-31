import { randomUUID } from "node:crypto";
import { generateApiKey, hashApiKey } from "@/lib/auth/api-key";
import { adminDb } from "./admin-db";
import { signUp, type LoginUser } from "./login";

export type Role = "owner" | "editor" | "viewer";
export type DishRole = "main" | "side" | "soup";

/** テストごとに独立した家族を作る。後始末は removeAll で行う。 */
export class TestFamilies {
  readonly #households: string[] = [];
  readonly #users: string[] = [];

  async createUser(): Promise<string> {
    const id = randomUUID();
    await adminDb`insert into auth.users (id, email) values (${id}, ${`${id}@example.test`})`;
    this.#users.push(id);
    return id;
  }

  async createLoginUser(): Promise<LoginUser> {
    const user = await signUp();
    this.#users.push(user.userId);
    return user;
  }

  async createHousehold(name = "テストの家族"): Promise<string> {
    const [row] = await adminDb<{ id: string }[]>`
      insert into public.households (name) values (${name}) returning id`;
    this.#households.push(row!.id);
    return row!.id;
  }

  async join(householdId: string, userId: string, role: Role = "owner"): Promise<void> {
    await adminDb`
      insert into public.household_members (household_id, user_id, role)
      values (${householdId}, ${userId}, ${role})`;
  }

  async changeRole(householdId: string, userId: string, role: Role): Promise<void> {
    await adminDb`
      update public.household_members set role = ${role}
      where household_id = ${householdId} and user_id = ${userId}`;
  }

  async leave(householdId: string, userId: string): Promise<void> {
    await adminDb`
      delete from public.household_members
      where household_id = ${householdId} and user_id = ${userId}`;
  }

  async createFamily(role: Role = "owner"): Promise<{ householdId: string; userId: string }> {
    const [householdId, userId] = await Promise.all([this.createHousehold(), this.createUser()]);
    await this.join(householdId, userId, role);
    return { householdId, userId };
  }

  async issueKey(
    owner: { householdId: string; userId: string },
    options: { access?: "read" | "propose"; revoked?: boolean } = {},
  ): Promise<string> {
    const key = generateApiKey();
    await adminDb`
      insert into public.api_keys
        (household_id, user_id, name, key_hash, last4, access, revoked_at)
      values (${owner.householdId}, ${owner.userId}, 'テスト用', ${hashApiKey(key)},
        ${key.slice(-4)}, ${options.access ?? "propose"}, ${options.revoked ? new Date() : null})`;
    return key;
  }

  async addRecipe(householdId: string, title: string, dishRole: DishRole = "main") {
    const [row] = await adminDb<{ id: string }[]>`
      insert into public.recipes (household_id, title, dish_role, servings)
      values (${householdId}, ${title}, ${dishRole}, 2) returning id`;
    return row!.id;
  }

  async addMeal(
    householdId: string,
    meal: { date: string; name: string; dishRole?: DishRole; recipeId?: string },
  ): Promise<string> {
    const [row] = await adminDb<{ id: string }[]>`
      insert into public.meal_entries
        (household_id, date, dish_role, dish_name, recipe_id, servings)
      values (${householdId}, ${meal.date}, ${meal.dishRole ?? "main"}, ${meal.name},
        ${meal.recipeId ?? null}, 2) returning id`;
    return row!.id;
  }

  async removeAll(): Promise<void> {
    await adminDb`delete from public.households where id = any(${this.#households}::uuid[])`;
    await adminDb`delete from auth.users where id = any(${this.#users}::uuid[])`;
  }
}

export function mealsOf(householdId: string) {
  return adminDb`
    select id, date::text, meal_type, dish_role, position, dish_name, servings
    from public.meal_entries where household_id = ${householdId} order by id`;
}

export function proposalsOf(householdId: string) {
  return adminDb`
    select id, source, status, created_by, client_id, request_id, schema_version, payload
    from public.meal_proposals where household_id = ${householdId} order by created_at, id`;
}
