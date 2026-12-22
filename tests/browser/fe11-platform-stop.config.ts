import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FE-11: fe11-platform-stop.spec.ts against a production build on port 3098, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/fe11-platform-stop.config.ts
//   FE11_BASE_URL=http://localhost:3098 npx playwright test -c tests/browser/fe11-platform-stop.config.ts   (a server you started)
// The spec runs only through this config; under the default config (dev server, real backend) it skips. The workers
// inherit this from the main process.
process.env.FE11_OWN_CONFIG = "1";
const port = Number(process.env.FE11_PORT ?? 3098);
const external = process.env.FE11_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /fe11-platform-stop\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-fe11", NEXT_TELEMETRY_DISABLED: "1" },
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
