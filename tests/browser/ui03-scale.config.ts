import { defineConfig } from "@playwright/test";
import baseline from "./ui-baseline.config";

// UI-03: the measurements of ui03-scale.spec.ts, on the same production server as the visual baseline (port 3092,
// build folder .next-ui01). Like the baseline it fakes the backend, so no backend or database is needed.
//
//   npx playwright test -c tests/browser/ui03-scale.config.ts
//   UI01_BASE_URL=http://localhost:3092 npx playwright test -c tests/browser/ui03-scale.config.ts   (a server you started)
// The spec skips itself under the default config (npm run test:browser), whose dev server it was not written for.
process.env.UI03_CONFIG = "1";

export default defineConfig({
  ...baseline,
  testMatch: "ui03-scale.spec.ts",
});
