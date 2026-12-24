import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FE-07: fe07-forecast.spec.ts against a production build on port 3117, with the backend faked inside the page: no
// backend or database is needed.
//
//   npx playwright test -c tests/browser/fe07-forecast.config.ts
//   FE07_BASE_URL=http://localhost:3117 npx playwright test -c tests/browser/fe07-forecast.config.ts   (a server you started)
//   FE07_SHOTS=<folder> ... --grep pictures                                                            (the pictures)
process.env.FE07_OWN_CONFIG = "1";
const port = Number(process.env.FE07_PORT ?? 3117);
const external = process.env.FE07_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "fe07-forecast.spec.ts",
  testIgnore: [],
  timeout: 60_000,
  workers: 2,
  fullyParallel: true,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-fe07", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: {
    ...base.use,
    baseURL: external ?? `http://localhost:${port}`,
    navigationTimeout: 60_000,
    launchOptions: { args: ["--disable-gpu", "--font-render-hinting=none"] },
  },
});
