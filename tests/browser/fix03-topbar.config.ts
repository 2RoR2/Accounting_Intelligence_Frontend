import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FIX-03: fix03-topbar.spec.ts against a production build on port 3099, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/fix03-topbar.config.ts
//   FIX03_BASE_URL=http://localhost:3099 npx playwright test -c tests/browser/fix03-topbar.config.ts   (a server you started)
// The spec runs only through this config; under the default config it skips. The workers inherit this.
process.env.FIX03_OWN_CONFIG = "1";
const port = Number(process.env.FIX03_PORT ?? 3099);
const external = process.env.FIX03_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /fix03-topbar\.spec\.ts/,
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-fix03", NEXT_TELEMETRY_DISABLED: "1" },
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
