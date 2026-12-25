import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FIXES-18D3: fixes-d3.spec.ts against a production build on port 3122, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/fixes-d3.config.ts
//   D3_BASE_URL=http://localhost:3122 npx playwright test -c tests/browser/fixes-d3.config.ts   (a server you started)
//   D3_SHOTS=<folder> ... --grep pictures                                                       (the pictures)
process.env.D3_OWN_CONFIG = "1";
const port = Number(process.env.D3_PORT ?? 3122);
const external = process.env.D3_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "fixes-d3.spec.ts",
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-d3", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: { ...base.use, baseURL: external ?? `http://localhost:${port}`, navigationTimeout: 120_000 },
});
