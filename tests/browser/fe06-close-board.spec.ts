/**
 * FE-06: the month-end close board and its evidence packs, on the Close page. The backend is faked inside the page
 * (fe06-close-board.fixtures.ts); run with `npx playwright test -c tests/browser/fe06-close-board.config.ts`.
 */
import { test, expect, type Page } from "@playwright/test";
import { Backend, USERS, type Call, type Reply, type Role } from "./fe06-close-board.fixtures";

test.skip(!process.env.FE06_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe06-close-board.config.ts");

type Options = { role?: Role; theme?: "light" | "dark"; url?: string; backend?: Backend; before?: (call: Call) => Promise<Reply | "abort" | void> | Reply | void };

async function open(page: Page, { role = "ACCOUNTANT", theme = "light", url, backend = new Backend(role), before }: Options = {}) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.clock.setFixedTime(new Date(`${backend.today}T01:30:00Z`));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request(), target = new URL(request.url()), path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[backend.role] });
    let body: Call["body"] = null;
    try { body = request.postDataJSON(); } catch { /* not JSON */ }
    const call: Call = { method: request.method(), path, query: target.searchParams, body };
    const early = await before?.(call);
    if (early === "abort") return route.abort();
    const reply = early || backend.handle(call);
    return reply ? route.fulfill(reply) : route.fulfill({ body: "" });
  });
  await page.goto(url ?? `/${role === "LOCAL_ADMIN" ? "company" : "workspace"}/close?period=2026-11`);
  return { backend, problems };
}

// ── Pictures ──────────────────────────────────────────────────────────────

const WHEN = process.env.FE06_PICTURES;
test.describe("pictures", () => {
  test.skip(!WHEN, "set FE06_PICTURES=before or after");
  for (const width of [1440, 375]) for (const theme of ["light", "dark"] as const) {
    test(`${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, { theme });
      await expect(page.getByRole("heading", { name: "Close November 2026" })).toBeVisible({ timeout: 60_000 });
      await page.screenshot({ path: `docs/screenshots/fe06/${WHEN}-close-${width}-${theme}.png`, fullPage: true, animations: "disabled" });
    });
  }
});
