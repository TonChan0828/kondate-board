import postgres, { type Sql } from "postgres";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

// next dev はファイルを変えるたびにモジュールを読み直す。モジュールの変数に置くと接続が増え続ける
const holder = globalThis as typeof globalThis & { kondateDb?: Sql };

/** RLS を通さない接続。献立やレシピの読み書きには使わず、withActor を使う。 */
export function connection(): Sql {
  return (holder.kondateDb ??= connect());
}

function connect(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    max: 3,
    // 本番で使う transaction pooler は、名前付きの準備済み文に対応していない
    prepare: false,
    ssl: LOCAL_HOSTS.has(new URL(url).hostname) ? false : "require",
    connect_timeout: 5,
    idle_timeout: 20,
    onnotice: () => {},
  });
}
