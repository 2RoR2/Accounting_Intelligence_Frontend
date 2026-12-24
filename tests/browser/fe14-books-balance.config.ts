import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FE-14: fe14-books-balance.spec.ts against a production build on port 3114, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/fe14-books-balance.config.ts
//   FE14_BASE_URL=http://localhost:3114 npx playwright test -c tests/browser/fe14-books-balance.config.ts   (a server you started)
//   FE14_PICTURES=<folder> npx playwright test -c tests/browser/fe14-books-balance.config.ts -g pictures
// The spec runs only through this config; under the default config it skips.
process.env.FE14_OWN_CONFIG = "1";
const port = Number(process.env.FE14_PORT ?? 3114);
const external = process.env.FE14_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /fe14-books-balance\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-fe14", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: { ...base.use, baseURL: external ?? `http://localhost:${port}`, navigationTimeout: 120_000 },
});
