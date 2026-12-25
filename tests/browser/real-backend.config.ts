import { defineConfig } from "@playwright/test";
import chain from "./chain-walk.config";

// layout.spec.ts, columns.spec.ts and money-box.spec.ts on a REAL local backend: the chain walk's set-up, with a Super Admin, a second company
// and papers that wait for a person. Same three settings and the same database, which is WIPED on every run:
// docs/CHAIN_WALK.md, "Run it". CHAIN_WALK_BUILT=1 reuses the last build.
//
//   npm run test:screens
const [backend, web] = chain.webServer as { command: string }[];

export default defineConfig({
  ...chain,
  testMatch: /[\\/](layout|columns|money-box)\.spec\.ts$/,
  webServer: [{ ...backend, command: `${backend.command} screens` }, web] as typeof chain.webServer,
});
