import type { Sql } from "postgres";
import { databaseUrl } from "@/lib/config";
import { connect } from "./connect";

// next dev はファイルを変えるたびにモジュールを読み直す。モジュールの変数に置くと接続が増え続ける
const holder = globalThis as typeof globalThis & { kondateDb?: Sql };

/** RLS を通さない接続。献立やレシピの読み書きには使わず、withActor を使う。 */
export function connection(): Sql {
  return (holder.kondateDb ??= connect(databaseUrl()));
}
