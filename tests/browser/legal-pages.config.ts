import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// LEGAL-01: legal-pages.spec.ts against its own dev server on port 3095 (not 3001, which other worktrees may hold).
// The pages are public and static; the spec answers /api with "not signed in", so no backend or database is needed.
// Read by the spec, which skips under the default config.
process.env.LEGAL01_CONFIG = "1";
const port = Number(process.env.LEGAL01_PORT ?? 3095);
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "legal-pages.spec.ts",
  testIgnore: [],
  webServer: {
    // The command runs in tests/browser. A dev server started on the build folder a previous run left behind fails
    // with "Unexpected end of JSON input", so the folder (git-ignored, this config's own) is cleared first.
    command: `node -e "require('fs').rmSync('../../.next-legal01',{recursive:true,force:true})" && npm run dev -- --port ${port}`,
    env: { NEXT_BUILD_DIR: ".next-legal01", NEXT_TELEMETRY_DISABLED: "1" },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 180000,
  },
  use: {
    ...base.use,
    baseURL: `http://localhost:${port}`,
    navigationTimeout: 120000,
    launchOptions: { args: ["--disable-gpu"] },
  },
});
