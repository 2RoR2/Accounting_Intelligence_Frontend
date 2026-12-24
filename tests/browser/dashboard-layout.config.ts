import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// Dashboard layout checks on their own production build (port 3091, build folder .next-dash). The backend is faked
// inside the page. With DASH_BASE_URL they run against that server instead (see the header of dashboard-layout.spec.ts).
const port = 3091;
const external = process.env.DASH_BASE_URL;
process.env.DASH_BASE_URL = external ?? `http://localhost:${port}`;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: ["dashboard-layout.spec.ts"],
  timeout: 120_000,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-dash", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: { ...base.use, baseURL: process.env.DASH_BASE_URL, navigationTimeout: 120_000 },
});
