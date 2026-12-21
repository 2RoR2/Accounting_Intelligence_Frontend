import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-06: ui06-roles.spec.ts (and ui06-shell.spec.ts) against a production build on port 3096, so the stylesheets are
// chunked as on Vercel. The specs fake the backend inside the page: no backend or database is needed.
//
//   npx playwright test -c tests/browser/ui06-roles.config.ts
//   UI06_RECORD=1 npx playwright test -c tests/browser/ui06-roles.config.ts ui06-roles   (writes ui06-navigation.json)
// The UI-06 specs run only through this config (a production build and a faked backend); under the default config
// (dev server, real backend) they skip. The workers inherit this from the main process.
process.env.UI06_OWN_CONFIG = "1";
const port = Number(process.env.UI06_PORT ?? 3096);
const external = process.env.UI06_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /ui06-(roles|shell)\.spec\.ts/,
  testIgnore: [],
  timeout: 180_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui06", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  expect: { toHaveScreenshot: { animations: "disabled", caret: "hide", scale: "css" } },
  use: {
    ...base.use,
    baseURL: external ?? `http://localhost:${port}`,
    navigationTimeout: 120_000,
    launchOptions: { args: ["--disable-gpu", "--font-render-hinting=none"] },
  },
});
