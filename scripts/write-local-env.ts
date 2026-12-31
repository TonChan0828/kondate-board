// ローカルの Supabase の設定を .env.local に書き出す。先に `npm run db:start` が必要。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const FILE = ".env.local";
const HEADER = "# npm run env:local が作ったファイル。ローカル専用";

if (existsSync(FILE) && !readFileSync(FILE, "utf8").startsWith(HEADER)) {
  console.error(`${FILE} は手で作られたファイルのようなので、上書きしません。`);
  process.exit(1);
}

const output = execFileSync("npx", ["supabase", "status", "-o", "env"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});
const status = Object.fromEntries(
  [...output.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map(([, name, value]) => [name, value]),
);

function local(name: string): string {
  const value = status[name];
  if (!value) throw new Error(`supabase status に ${name} がありません`);
  return value;
}

const appDatabase = new URL(local("DB_URL"));
if (!["127.0.0.1", "localhost"].includes(appDatabase.hostname)) {
  throw new Error("ローカル以外の DB を指しているため、中止します");
}
appDatabase.username = "kondate_app";
appDatabase.password = "kondate_app_local"; // supabase/seed.sql と同じ値

const env = {
  NEXT_PUBLIC_SUPABASE_URL: local("API_URL"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local("PUBLISHABLE_KEY"),
  APP_ORIGIN: "http://127.0.0.1:3210",
  DATABASE_URL: appDatabase.href,
  // ここから下はテストの準備だけに使う。アプリは読まない
  TEST_ADMIN_DATABASE_URL: local("DB_URL"),
  TEST_SUPABASE_SECRET_KEY: local("SECRET_KEY"),
};

writeFileSync(
  FILE,
  [HEADER, ...Object.entries(env).map(([name, value]) => `${name}=${value}`), ""].join("\n"),
  { mode: 0o600 },
);
console.log(`${FILE} を作りました`);
