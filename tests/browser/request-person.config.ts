import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// request-person.spec.ts against a production build on port 3119, with the backend faked inside the page: no backend
// or database is needed.
//
//   npx playwright test -c tests/browser/request-person.config.ts
//   REQUEST_BASE_URL=http://localhost:3119 npx playwright test -c tests/browser/request-person.config.ts   (a server you started)
//   REQUEST_SHOTS=<folder> ... --grep pictures                                                            (the pictures)
process.env.REQUEST_OWN_CONFIG = "1";
const port = Number(process.env.REQUEST_PORT ?? 3119);
const external = process.env.REQUEST_BASE_URL;
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "request-person.spec.ts",
  testIgnore: [],
  timeout: 60_000,
  workers: 1,
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        env: { NEXT_BUILD_DIR: ".next-request", NEXT_TELEMETRY_DISABLED: "1" },
        url: `http://localhost:${port}`,
        reuseExistingServer: false,
        timeout: 900_000,
      },
  use: { ...base.use, baseURL: external ?? `http://localhost:${port}`, navigationTimeout: 60_000 },
});
