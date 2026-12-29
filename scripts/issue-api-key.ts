// APIキーを1つ発行する。キーの管理画面ができる段階5までの、代わりの手段。
//
//   npm run key:issue -- --email you@example.com --name Muse --access propose
//
// 接続先は ADMIN_DATABASE_URL で渡す。引数にすると、シェルの履歴に残ってしまう。
import { parseArgs } from "node:util";
import postgres from "postgres";
import { generateApiKey, hashApiKey } from "../lib/auth/api-key.ts";

const USAGE =
  "使い方: npm run key:issue -- --email <メール> --name <用途> --access <read|propose> [--household <ID>]";

class Refused extends Error {}

function readArguments() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      access: { type: "string" },
      household: { type: "string" },
    },
  });
  const { email, name, access, household } = values;
  if (!email || !name || (access !== "read" && access !== "propose")) throw new Refused(USAGE);
  return { email, name, access, household };
}

async function issue(url: string) {
  const { email, name, access, household } = readArguments();
  const { hostname } = new URL(url);
  const isLocal = ["127.0.0.1", "localhost"].includes(hostname);
  const sql = postgres(url, { max: 1, prepare: false, ssl: isLocal ? false : "require" });
  try {
    const memberships = await sql<{ household_id: string; user_id: string; name: string }[]>`
      select m.household_id, m.user_id, h.name
      from auth.users u
      join public.household_members m on m.user_id = u.id
      join public.households h on h.id = m.household_id
      where lower(u.email) = lower(${email})
      order by m.created_at, m.household_id`;
    const candidates = household
      ? memberships.filter(({ household_id }) => household_id === household)
      : memberships;
    if (candidates.length === 0) throw new Refused("この人が入っている家族が見つかりません。");
    if (candidates.length > 1) {
      const list = candidates.map(({ household_id, name }) => `  ${household_id}  ${name}`);
      throw new Refused(["--household で家族を1つ選んでください。", ...list].join("\n"));
    }

    const [owner] = candidates;
    const key = generateApiKey();
    await sql`
      insert into public.api_keys (household_id, user_id, name, key_hash, last4, access)
      values (${owner!.household_id}, ${owner!.user_id}, ${name}, ${hashApiKey(key)},
        ${key.slice(-4)}, ${access})`;
    console.log(`接続先: ${hostname}\n家族: ${owner!.name}\nこのキーは、もう一度表示できません。`);
    console.log(key);
  } finally {
    await sql.end();
  }
}

try {
  const url = process.env.ADMIN_DATABASE_URL;
  if (!url) throw new Refused("ADMIN_DATABASE_URL に、管理者の接続先を設定してください。");
  await issue(url);
} catch (error) {
  // 想定外の失敗の詳細には、接続先が含まれることがある
  console.error(error instanceof Refused ? error.message : `発行できませんでした。\n${USAGE}`);
  process.exitCode = 1;
}
