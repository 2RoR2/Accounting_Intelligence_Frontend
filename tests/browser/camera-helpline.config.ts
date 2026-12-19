import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FIX-02: camera-helpline.spec.ts against its own dev server on port 3094 (not 3001, which other worktrees may hold).
// The spec fakes the backend inside the page, so no backend or database is needed. The support address is set the way
// the host sets it, through NEXT_PUBLIC_SUPPORT_EMAIL, with a fictional value.
// Read by the spec, which skips under the default config (no fake camera, no support address there).
process.env.FIX02_CONFIG = "1";
const port = Number(process.env.FIX02_PORT ?? 3094);
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "camera-helpline.spec.ts",
  testIgnore: [],
  webServer: {
    command: `npm run dev -- --port ${port}`,
    env: { NEXT_BUILD_DIR: ".next-fix02", NEXT_PUBLIC_SUPPORT_EMAIL: "help@accordai.example.test", NEXT_TELEMETRY_DISABLED: "1" },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 180000,
  },
  use: {
    ...base.use,
    baseURL: `http://localhost:${port}`,
    navigationTimeout: 120000,
    launchOptions: { args: ["--disable-gpu", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  },
});
