import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UI-04: ui04-primitives.spec.ts builds its own page with esbuild and Tailwind, so it needs no server.
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "ui04-primitives.spec.ts",
  webServer: undefined,
});
