import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { defineBddProject } from "playwright-bdd";
import { CURRENT_PHASE, LAST_PHASE } from "./bdd/phase";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const listTodo = process.env.BDD_TODO === "1";
const lastPhase = listTodo ? LAST_PHASE : CURRENT_PHASE;
const phases = Array.from({ length: lastPhase + 1 }, (_, phase) => `@phase${phase}`).join(" or ");

const origin = "http://127.0.0.1:3210";

function bddProject(layer: "domain" | "db" | "api" | "ui") {
  return defineBddProject({
    name: layer,
    features: "features/**/*.feature",
    // 同じ文でも確かめる場所で実装が違うため、層ごとに別のステップだけを読み込む
    steps: ["bdd/steps/shared/**/*.ts", `bdd/steps/${layer}/**/*.ts`],
    tags: `(${phases}) and @${layer} and not @manual`,
    language: "ja",
    missingSteps: listTodo ? "skip-scenario" : "fail-on-run",
  });
}

export default defineConfig({
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: true,
  workers: 4,
  timeout: 20_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: origin,
    actionTimeout: 5_000,
    navigationTimeout: 10_000,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    trace: "retain-on-failure",
  },
  projects: [
    bddProject("domain"),
    bddProject("db"),
    bddProject("api"),
    { ...bddProject("ui"), use: devices["Desktop Chrome"] },
    // シナリオにはない、ログインと許可の画面
    ...(listTodo
      ? []
      : [{ name: "pages", testDir: "tests/pages", use: devices["Desktop Chrome"] }]),
  ],
  webServer: listTodo
    ? undefined
    : {
        command: process.env.CI ? "npm run start" : "npm run dev",
        url: origin,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
