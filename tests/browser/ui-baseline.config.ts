import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-01: the visual baseline (ui-baseline.spec.ts) against its own production server on port 3092 (not 3001, which
// other worktrees may hold). The spec fakes the backend inside the page, so no backend or database is needed.
//
//   npm run test:baseline                                  build, start and compare with the references
//   npm run test:baseline -- --update-snapshots            write new references (read docs/DESIGN_SYSTEM.md first)
//   UI01_BASE_URL=http://localhost:3093 npm run test:baseline   against a server you started yourself
//
// The references belong to this machine type: Windows, the installed Chrome, Playwright's file names end in
// "-win32". They will not match on Linux or macOS (plan 6.6), so this is a builder's check, not a CI gate (UI-16).
const port = Number(process.env.UI01_PORT ?? 3092);
const external = process.env.UI01_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "ui-baseline.spec.ts",
  testIgnore: [],
  timeout: 120_000,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-ui01", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  expect: {
    toHaveScreenshot: { animations: "disabled", caret: "hide", scale: "css" },
  },
  use: {
    ...base.use,
    baseURL: external ?? `http://localhost:${port}`,
    navigationTimeout: 120_000,
    launchOptions: { args: ["--disable-gpu", "--font-render-hinting=none"] },
  },
});
