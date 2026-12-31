// キー発行のスクリプトからも、ビルドせずに直接読み込む。"@/" での読み込みは使えない。
import postgres, { type Options, type Sql } from "postgres";
import { ConfigError } from "../config.ts";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

export function connect(
  url: string,
  ca: string | undefined = process.env.DATABASE_CA_CERT,
  overrides: Options<Record<string, never>> = {},
): Sql {
  return postgres(url, {
    max: 3,
    // 本番で使う transaction pooler は、名前付きの準備済み文に対応していない
    prepare: false,
    // 返事を待たずに次を送ると、Supavisor 2.10 より前のプーラーでは返事が来なくなる
    max_pipeline: 1,
    ssl: tlsOptions(new URL(url).hostname, ca),
    // 空き待ちより短くする。同じ長さだと、つながらない失敗まで混雑（QUEUE_TIMEOUT）として残る
    connect_timeout: 3,
    // begin の中では、query_timeout は接続を得たあとの時間だけを数える。空き待ちは別に限る
    queue_timeout: 5,
    // 返事のない DB では、この2つの合計だけ待つ
    query_timeout: 8,
    cancel_timeout: 2,
    idle_timeout: 20,
    onnotice: () => {},
    ...overrides,
  });
}

function tlsOptions(hostname: string, ca: string | undefined) {
  if (LOCAL_HOSTS.has(hostname)) return false;
  // ssl: "require" は暗号化するだけで、相手が本物かを確かめない。偽の DB にもつながってしまう
  if (!ca) throw new ConfigError("DATABASE_CA_CERT is not set");
  return { ca, rejectUnauthorized: true };
}
