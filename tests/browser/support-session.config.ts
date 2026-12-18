import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FIX-01: support-session.spec.ts against its own dev server on port 3091 (not 3001, which other worktrees may hold).
// The spec fakes the backend inside the page, so no backend or database is needed.
const port = Number(process.env.FIX01_PORT ?? 3091);
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "support-session.spec.ts",
  webServer: {
    command: `npm run dev -- --port ${port}`,
    env: { NEXT_BUILD_DIR: ".next-fix01" },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 180000,
  },
  use: { ...base.use, baseURL: `http://localhost:${port}`, navigationTimeout: 120000, launchOptions: { args: ["--disable-gpu"] } },
});
