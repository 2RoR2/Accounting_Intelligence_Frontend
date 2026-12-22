import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-17: the chart parts. ui17-parts.spec.ts builds its own page and needs no server; ui17-charts.spec.ts runs the
// insights page of a production build on port 3098, with the backend faked inside the page.
//
//   npx playwright test -c tests/browser/ui17-charts.config.ts
//   UI17_BASE_URL=http://localhost:3098 npx playwright test -c tests/browser/ui17-charts.config.ts   (a server you started)
//   UI17_PICTURES=after npx playwright test -c tests/browser/ui17-charts.config.ts --grep pictures   (docs/screenshots/ui17)
// The specs run only through this config; under the default config they skip. The workers inherit this.
process.env.UI17_OWN_CONFIG = "1";
const port = Number(process.env.UI17_PORT ?? 3098);
const external = process.env.UI17_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /ui17-(charts|parts)\.spec\.ts/,
  testIgnore: [],
  timeout: 120_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui17", NEXT_TELEMETRY_DISABLED: "1" },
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
