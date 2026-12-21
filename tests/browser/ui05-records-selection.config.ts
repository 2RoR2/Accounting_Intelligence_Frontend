import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-05: ui05-records-selection.spec.ts against its own dev server on port 3095 (not 3001, which other worktrees may
// hold). The spec fakes the backend inside the page, so no backend or database is needed.
//
//   npx playwright test -c tests/browser/ui05-records-selection.config.ts
const port = Number(process.env.UI05_PORT ?? 3095);
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "ui05-records-selection.spec.ts",
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: {
    command: `npm run dev -- --port ${port}`,
    env: { NEXT_BUILD_DIR: ".next-ui05", NEXT_TELEMETRY_DISABLED: "1" },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
  use: { ...base.use, baseURL: `http://localhost:${port}`, navigationTimeout: 120_000, launchOptions: { args: ["--disable-gpu"] } },
});
