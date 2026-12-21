import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-05: ui05-data-table.spec.ts builds its own page with esbuild and Tailwind, so it needs no server.
//
//   npx playwright test -c tests/browser/ui05-data-table.config.ts
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "ui05-data-table.spec.ts",
  webServer: undefined,
});
