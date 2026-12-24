/** What layout.spec.ts and columns.spec.ts share: the set-up's state and a signed-in person (real-backend.config.ts). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, type Browser } from "@playwright/test";

export type Person = "admin" | "accountant" | "platform" | "outsider";
export type State = {
  documentId: string; tenantId: string; waiting: { company: string; registration: string; contact: string; email: string };
  signIn: { email: string; password: string }; cookies: Record<Person, Record<string, string>>;
};

export const needsRealBackend = () => test.skip(!process.env.CHAIN_WALK_OWN_CONFIG, "run with: npm run test:screens (docs/CHAIN_WALK.md, \"Run it\")");
export const state = () => JSON.parse(readFileSync(join(process.env.CHAIN_WALK_WORK!, "state.json"), "utf8")) as State;

/** The set-up runs without the AI features, and the backend says so to every page that asks. */
const AI_OFF = ["404 /api/inbox", "403 /api/assistant/suggestions"];

/** A page signed in as this person. `refused` collects every API call the backend answered with an error. */
export async function signedIn(browser: Browser, person: Person, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  await context.addCookies(Object.entries(state().cookies[person]).map(([name, value]) => ({
    name, value, domain: "localhost", path: name === "ai_refresh" ? "/api/auth" : "/api", httpOnly: true, sameSite: "Lax" as const,
  })));
  const page = await context.newPage(), problems: string[] = [], refused: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("response", (response) => {
    const { pathname } = new URL(response.url()), call = `${response.status()} ${pathname}`;
    if (pathname.startsWith("/api/") && response.status() >= 400 && !AI_OFF.includes(call)) refused.push(call);
  });
  return { page, problems, refused };
}
