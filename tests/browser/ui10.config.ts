import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-10: ui10-lists.spec.ts against a production build on port 3103, with the backend faked inside the page: no backend
// or database is needed.
//
//   npx playwright test -c tests/browser/ui10.config.ts
//   UI10_BASE_URL=http://localhost:3103 npx playwright test -c tests/browser/ui10.config.ts      (a server you started)
//   UI10_PICTURES=before|after npx playwright test -c tests/browser/ui10.config.ts -g pictures   (docs/screenshots/ui10)
// The spec runs only through this config; under the default config (dev server, real backend) it skips.
process.env.UI10_OWN_CONFIG = "1";
const port = Number(process.env.UI10_PORT ?? 3103);
const external = process.env.UI10_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /ui10-lists\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui10", NEXT_TELEMETRY_DISABLED: "1" },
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
