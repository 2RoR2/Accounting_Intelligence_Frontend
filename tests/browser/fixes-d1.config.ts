import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FIXES-18D1: fixes-d1.spec.ts against a production build on port 3121, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/fixes-d1.config.ts
//   D1_BASE_URL=http://localhost:3121 npx playwright test -c tests/browser/fixes-d1.config.ts   (a server you started)
//   D1_SHOTS=<folder> ... --grep pictures                                                       (the pictures)
process.env.D1_OWN_CONFIG = "1";
const port = Number(process.env.D1_PORT ?? 3121);
const external = process.env.D1_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "fixes-d1.spec.ts",
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-d1", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: { ...base.use, baseURL: external ?? `http://localhost:${port}`, navigationTimeout: 120_000 },
});
