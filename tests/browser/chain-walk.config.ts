import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// UAT-02: one walk of the whole chain, from an emailed bill to the month-end evidence, on a REAL local backend and a throwaway
// database, against a production build. docs/CHAIN_WALK.md has the set-up and says what the walk does not prove.
//
//   $env:CHAIN_WALK_BACKEND = "C:\path\to\a\clean\backend\checkout"       (a folder without a .env file)
//   $env:CHAIN_WALK_PYTHON = "C:\path\to\the\backend\.venv\Scripts\python.exe"
//   $env:CHAIN_WALK_DATABASE_URL = "postgresql://postgres:local@127.0.0.1:5432/chain_walk"     (it is WIPED on every run)
//   npm run test:chain
//
// Every run starts from a reset. CHAIN_WALK_BUILT=1 reuses the last build; CHAIN_WALK_BREAK=email|statement breaks one joint
// on purpose. The spec runs only through this config; under the default config it skips.
process.env.CHAIN_WALK_OWN_CONFIG = "1";
const need = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set. docs/CHAIN_WALK.md says what the walk needs.`);
  return value;
};
const backend = resolve(need("CHAIN_WALK_BACKEND")), python = need("CHAIN_WALK_PYTHON");
need("CHAIN_WALK_DATABASE_URL");
if (!existsSync(python) || !existsSync(join(backend, "main.py"))) throw new Error("CHAIN_WALK_BACKEND or CHAIN_WALK_PYTHON does not exist.");

const web = Number(process.env.CHAIN_WALK_PORT ?? 3120), api = Number(process.env.CHAIN_WALK_API_PORT ?? 8120);
// The spec's own process runs the fixture too, so both read these.
Object.assign(process.env, {
  CHAIN_WALK_BACKEND: backend, CHAIN_WALK_API_PORT: String(api),
  CHAIN_WALK_MODEL_PORT: process.env.CHAIN_WALK_MODEL_PORT ?? String(api + 1),
  CHAIN_WALK_ORIGIN: `http://localhost:${web}`,
  CHAIN_WALK_WORK: process.env.CHAIN_WALK_WORK ?? join(tmpdir(), "accounting-intelligence-chain-walk"),
});
const start = `npm run start -- --port ${web}`;

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /chain-walk\.spec\.ts/,
  testIgnore: [],
  timeout: 300_000,
  retries: 0,
  workers: 1,
  webServer: [
    {
      command: `"${python}" "${resolve("tests/browser/chain-walk.fixture.py")}" serve`,
      url: `http://127.0.0.1:${api}/api/health`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: process.env.CHAIN_WALK_BUILT ? start : `npm run build && ${start}`,
      env: { NEXT_BUILD_DIR: ".next-chain", NEXT_TELEMETRY_DISABLED: "1", BACKEND_URL: `http://127.0.0.1:${api}` },
      url: `http://localhost:${web}`,
      reuseExistingServer: false,
      timeout: 900_000,
    },
  ],
  use: { ...base.use, baseURL: `http://localhost:${web}`, launchOptions: { args: ["--disable-gpu"] } },
});
