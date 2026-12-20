import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-04: ui04-confirm-sites.spec.ts against its own dev server on port 3094 (not 3001, which other worktrees may
// hold). The spec fakes the backend inside the page, so no backend or database is needed.
//
//   npx playwright test -c tests/browser/ui04-confirm-sites.config.ts
const port = Number(process.env.UI04_PORT ?? 3094);
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "ui04-confirm-sites.spec.ts",
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: {
    command: `npm run dev -- --port ${port}`,
    env: { NEXT_BUILD_DIR: ".next-ui04", NEXT_TELEMETRY_DISABLED: "1" },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: { ...base.use, baseURL: `http://localhost:${port}`, navigationTimeout: 120_000, launchOptions: { args: ["--disable-gpu"] } },
});
