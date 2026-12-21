import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-07: ui07-formats.spec.ts (the scan of the 16 screens) against a production build on port 3098, with the backend
// faked inside the page: no backend or database is needed.
//
//   npx playwright test -c tests/browser/ui07-formats.config.ts
//   UI07_BASE_URL=http://localhost:3098 npx playwright test -c tests/browser/ui07-formats.config.ts   (a server you started)
// The spec runs only through this config; under the default config it skips. The workers inherit this.
process.env.UI07_OWN_CONFIG = "1";
const port = Number(process.env.UI07_PORT ?? 3098);
const external = process.env.UI07_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /ui07-formats\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui07", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: {
    ...base.use,
    baseURL: external ?? `http://localhost:${port}`,
    navigationTimeout: 120_000,
    launchOptions: { args: ["--disable-gpu", "--font-render-hinting=none"] },
  },
});
