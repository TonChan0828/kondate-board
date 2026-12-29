import postgres from "postgres";

const url = process.env.TEST_ADMIN_DATABASE_URL;
if (!url) throw new Error("npm run db:start と npm run env:local を先に実行してください");
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("テストはローカルの DB だけに接続できます");
}

/** RLS を通さない接続。テストの準備と、保存された結果の確認だけに使う。 */
export const adminDb = postgres(url, { max: 2, onnotice: () => {} });
