import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashApiKey } from "@/lib/auth/api-key";
import { adminDb } from "@/tests/support/admin-db";
import { TestFamilies } from "@/tests/support/family";

const run = promisify(execFile);
const families = new TestFamilies();
let family: { householdId: string; userId: string };

const emailOf = (userId: string) => `${userId}@example.test`;

const issue = (...args: string[]) => issueAt(process.env.TEST_ADMIN_DATABASE_URL!, ...args);

async function issueAt(url: string, ...args: string[]) {
  try {
    const { stdout, stderr } = await run("node", ["scripts/issue-api-key.ts", ...args], {
      env: { ...process.env, ADMIN_DATABASE_URL: url },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    return error as { code: number; stdout: string; stderr: string };
  }
}

const keysOf = (userId: string) =>
  adminDb`select household_id, name, key_hash, last4, access, revoked_at
    from public.api_keys where user_id = ${userId}`;

beforeAll(async () => {
  family = await families.createFamily();
});
afterAll(() => families.removeAll());

describe("APIキーを発行する", () => {
  it("本体は1回だけ表示し、DB にはハッシュと末尾4文字だけを残す", async () => {
    const { code, stdout } = await issue(
      ...["--email", emailOf(family.userId), "--name", "Muse", "--access", "propose"],
    );
    expect(code).toBe(0);
    const keys = stdout.match(/kdt_[A-Za-z0-9_-]{43}/g);
    expect(keys).toHaveLength(1);

    const rows = await keysOf(family.userId);
    expect(rows).toEqual([
      {
        household_id: family.householdId,
        name: "Muse",
        key_hash: hashApiKey(keys![0]!),
        last4: keys![0]!.slice(-4),
        access: "propose",
        revoked_at: null,
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain(keys![0]);
  });

  it("家族を2つ持つ人なら、どちらかを指定するまで発行しない", async () => {
    const userId = await families.createUser();
    const [first, second] = [await families.createHousehold(), await families.createHousehold()];
    await families.join(first, userId);
    await families.join(second, userId);
    const args = ["--email", emailOf(userId), "--name", "Muse", "--access", "read"];

    const refused = await issue(...args);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain(first);
    expect(refused.stderr).toContain(second);
    expect(await keysOf(userId)).toEqual([]);

    expect((await issue(...args, "--household", second)).code).toBe(0);
    expect(await keysOf(userId)).toMatchObject([{ household_id: second, access: "read" }]);
  });

  it("知らない利用者には発行しない", async () => {
    const { code, stdout } = await issue(
      ...["--email", "nobody@example.test", "--name", "Muse", "--access", "read"],
    );
    expect(code).toBe(1);
    expect(stdout).not.toContain("kdt_");
  });

  it.each([
    ["権限の書き間違い", ["--name", "Muse", "--access", "write"]],
    ["名前がない", ["--access", "read"]],
  ])("%s なら、使い方を示して何も発行しない", async (_, args) => {
    const before = await keysOf(family.userId);
    const { code, stdout, stderr } = await issue("--email", emailOf(family.userId), ...args);
    expect(code).toBe(1);
    expect(stdout).not.toContain("kdt_");
    expect(stderr).toMatch(/^使い方/);
    expect(await keysOf(family.userId)).toEqual(before);
  });

  it.each([
    ["つながらない", "postgres://admin:himitsu@127.0.0.1:1/postgres", "ECONNREFUSED"],
    ["証明書の設定がない", "postgres://admin:himitsu@db.example:6543/postgres", "DATABASE_CA_CERT"],
  ])("%s なら、原因の手がかりを示し、接続先の中身は出さない", async (_, url, clue) => {
    const { code, stdout, stderr } = await issueAt(
      url,
      ...["--email", emailOf(family.userId), "--name", "Muse", "--access", "read"],
    );
    expect(code).toBe(1);
    expect(stderr).toContain(clue);
    expect(stdout + stderr).not.toContain("himitsu");
  });

  it("入っていない家族を指定したら、発行しない", async () => {
    const neighbor = await families.createFamily();
    const before = await keysOf(family.userId);
    const { code } = await issue(
      ...["--email", emailOf(family.userId), "--name", "Muse", "--access", "read"],
      ...["--household", neighbor.householdId],
    );
    expect(code).toBe(1);
    expect(await keysOf(family.userId)).toEqual(before);
  });
});
