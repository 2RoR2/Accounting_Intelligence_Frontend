import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FE-02: fe02.spec.ts and fe02-payee.spec.ts against a production build on port 3102, with the backend faked inside the page: no backend or
// database is needed.
//
//   npx playwright test -c tests/browser/fe02.config.ts
//   FE02_BASE_URL=http://localhost:3102 npx playwright test -c tests/browser/fe02.config.ts      (a server you started)
//   FE02_PICTURES=before|after npx playwright test -c tests/browser/fe02.config.ts -g pictures   (docs/screenshots/fe02)
// The spec runs only through this config; under the default config (dev server, real backend) it skips.
process.env.FE02_OWN_CONFIG = "1";
const port = Number(process.env.FE02_PORT ?? 3102);
const external = process.env.FE02_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /fe02(-payee)?\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-fe02", NEXT_TELEMETRY_DISABLED: "1" },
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
