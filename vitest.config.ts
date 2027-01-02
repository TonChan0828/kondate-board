import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));
if (existsSync(`${root}.env.local`)) process.loadEnvFile(`${root}.env.local`);

const shared = {
  resolve: {
    alias: {
      "@": root.replace(/\/$/, ""),
      // "server-only" は Next.js の外では読み込めない
      "server-only": `${root}tests/stubs/server-only.ts`,
    },
  },
};

export default defineConfig({
  test: {
    projects: [
      {
        ...shared,
        test: {
          name: "unit",
          include: ["{app,core,lib,scripts}/**/*.test.{ts,tsx}", "proxy.test.ts"],
          exclude: ["**/*.db.test.ts"],
        },
      },
      {
        ...shared,
        test: {
          // ローカルの Supabase が必要。起動していなければ失敗させ、飛ばしたことにしない
          name: "db",
          include: ["{app,core,lib,scripts,supabase}/**/*.db.test.ts"],
          testTimeout: 15_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
