import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FE-06: fe06-close-board.spec.ts against a production build on port 3106, with the backend faked inside the page: no backend
// or database is needed.
//
//   npx playwright test -c tests/browser/fe06-close-board.config.ts
//   FE06_BASE_URL=http://localhost:3106 npx playwright test -c tests/browser/fe06-close-board.config.ts      (a server you started)
//   FE06_PICTURES=before|after npx playwright test -c tests/browser/fe06-close-board.config.ts -g pictures   (docs/screenshots/fe06)
// The spec runs only through this config; under the default config (dev server, real backend) it skips.
process.env.FE06_OWN_CONFIG = "1";
const port = Number(process.env.FE06_PORT ?? 3106);
const external = process.env.FE06_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /fe06-close-board\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-fe06", NEXT_TELEMETRY_DISABLED: "1" },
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
