import { test as base, type Page } from "@playwright/test";
import { adminDb } from "../support/admin-db";
import { TestFamilies, type Role } from "../support/family";
import { sessionCookies } from "../support/login";

export const test = base.extend<{ families: TestFamilies }>({
  families: async ({}, provide) => {
    const families = new TestFamilies();
    await provide(families);
    await families.removeAll();
  },
});

/** ログインした家族の一員。Google の画面の代わりに、ログイン後の Cookie を渡す。 */
export async function logIn(
  page: Page,
  families: TestFamilies,
  origin: string,
  role: Role = "owner",
) {
  const [householdId, user] = [
    await families.createHousehold("翔の家族"),
    await families.createLoginUser(),
  ];
  await families.join(householdId, user.userId, role);
  await setCookies(page, origin, await sessionCookies(user.session));
  return { householdId, ...user };
}

export async function setCookies(
  page: Page,
  origin: string,
  cookies: { name: string; value: string }[],
): Promise<void> {
  await page.context().addCookies(cookies.map((cookie) => ({ ...cookie, url: origin })));
}

export const recipesIn = (householdId: string) =>
  adminDb`select id, title, servings from public.recipes where household_id = ${householdId}`;
