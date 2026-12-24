import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-11: ui11-bank-money.spec.ts against a production build on port 3111, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/ui11-bank-money.config.ts
//   UI11_BASE_URL=http://localhost:3111 npx playwright test -c tests/browser/ui11-bank-money.config.ts   (a server you started)
//   UI11_SHOTS=<folder> ... --grep pictures                                                              (the pictures)
process.env.UI11_OWN_CONFIG = "1";
const port = Number(process.env.UI11_PORT ?? 3111);
const external = process.env.UI11_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "ui11-bank-money.spec.ts",
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui11", NEXT_TELEMETRY_DISABLED: "1" },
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
