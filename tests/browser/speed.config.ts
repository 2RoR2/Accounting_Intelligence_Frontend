import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// FE-12: the speed budget (speed.spec.ts) against a production server on port 3094. Build first:
//
//   npm run build
//   npm run test:speed                                      measure, and fail when a gated screen is over budget
//   npm run test:speed -- --grep acc-dashboard              one screen
//   SPEED_BASE_URL=https://<deployed site> npm run test:speed     public screens only, reading only, never a gate
//
// The settings, the figures and which screens are gates: docs/SPEED_BUDGET.md.
process.env.SPEED_CONFIG = "1"; // speed.spec.ts skips itself under any other config (npm run test:browser)
const port = Number(process.env.SPEED_PORT ?? 3094);
const external = process.env.SPEED_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "speed.spec.ts",
  testIgnore: [],
  timeout: 240_000,
  workers: 1,
  retries: 0,
  webServer: external
    ? undefined
    : {
        command: `npm run start -- --port ${port}`,
        env: { NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}/login`,
        reuseExistingServer: false,
        timeout: 120_000,
      },
  use: { ...base.use, baseURL: external ?? `http://localhost:${port}`, screenshot: "off" },
});
