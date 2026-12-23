import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-09: the dashboards, on a production build (port 3099, build folder .next-ui09) with the backend faked inside the
// page. No backend or database is needed. dashboard-layout.spec.ts runs on the same server.
//
//   npx playwright test -c tests/browser/ui09-dashboard.config.ts
//   UI09_BASE_URL=http://localhost:3099 npx playwright test -c tests/browser/ui09-dashboard.config.ts   (a server you started)
// The spec runs only through this config; under the default config it skips.
process.env.UI09_OWN_CONFIG = "1";
const port = Number(process.env.UI09_PORT ?? 3099);
const external = process.env.UI09_BASE_URL;
process.env.DASH_BASE_URL = external ?? `http://localhost:${port}`;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /(ui09-dashboard|dashboard-layout)\.spec\.ts/,
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui09", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: { ...base.use, baseURL: external ?? `http://localhost:${port}`, navigationTimeout: 120_000 },
});
