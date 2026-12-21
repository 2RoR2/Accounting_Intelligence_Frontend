/**
 * UI-06: the shell and page template change how the menu looks, never what it offers. For each role (Super Admin,
 * company admin, accountant; there is no other role in src/types/auth.ts), with the AI assistant on and off, at
 * 1440 and 390 pixels, this spec reads every link and button in the sidebar, the top bar and the profile menu,
 * and compares them with ui06-navigation.json, recorded on `features` at 8075ce6 before any UI-06 change. It also
 * opens each role on the other roles' pages (they must stay refused) and asks the server for every page address.
 *
 * The backend is faked inside the page from ui-baseline.fixtures.ts: synthetic data, no backend or database.
 *
 *   npx playwright test -c tests/browser/ui06-roles.config.ts ui06-roles
 *   UI06_RECORD=1 npx playwright test -c tests/browser/ui06-roles.config.ts ui06-roles    (rewrite the JSON)
 */
import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";
import { ROUTES_BEFORE_UI06 } from "../ui06-route-list";

const NOW = new Date("2026-12-15T01:30:00Z");
const FILE = join(__dirname, "ui06-navigation.json");
const RECORD = process.env.UI06_RECORD === "1";
const ROLES: Role[] = ["SUPER_ADMIN", "LOCAL_ADMIN", "ACCOUNTANT"];
const HOME: Record<Role, string> = { SUPER_ADMIN: "/admin/dashboard", LOCAL_ADMIN: "/company/today", ACCOUNTANT: "/workspace/dashboard" };
/** Pages of each area that another role must not get: the route check shows "access denied" instead. */
const PROBES = ["/admin/dashboard", "/admin/tenants", "/admin/users", "/company/today", "/company/users", "/company/approvals",
  "/company/validation-rules", "/workspace/dashboard", "/workspace/upload"];
const SAMPLE_ID = "33333333-3333-4333-8333-333333333301";

type Recorded = Record<string, unknown>;
const recorded: Recorded = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
const written: Recorded = {};

test.describe.configure({ mode: "serial" });
test.afterAll(() => {
  if (RECORD) writeFileSync(FILE, `${JSON.stringify({ ...recorded, ...written }, null, 2)}\n`);
});

function check(key: string, actual: unknown) {
  if (RECORD) {
    written[key] = actual;
    return;
  }
  expect(recorded[key], `${key} is missing from ui06-navigation.json`).toBeDefined();
  expect(actual, key).toEqual(recorded[key]);
}

async function fakeBackend(page: Page, role: Role | null, ai: boolean) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => window.localStorage.setItem("accordai-theme", "light"));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") {
      return role ? route.fulfill({ json: USERS[role] }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } });
    }
    // With the assistant off the backend refuses the AI pages, and the menu leaves them out.
    if (!ai && (path === "/api/inbox" || path.startsWith("/api/insights"))) return route.fulfill({ status: 403, json: { detail: "AI assist is off." } });
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = request.postData(); }
    const reply = answer({ method: request.method(), path, query: url.searchParams, body, role: role ?? undefined });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
}

/** What a person can reach from the shell: links with their address, and buttons, in page order. */
async function readShell(page: Page, visibleOnly: boolean) {
  return page.evaluate((visible) => {
    const name = (element: Element) => (element.getAttribute("aria-label") || element.textContent || "").replace(/\s+/g, " ").trim();
    const shown = (element: Element) => !visible || (element as HTMLElement).checkVisibility({ visibilityProperty: true });
    const describe = (element: Element) => (element.tagName === "A" ? `${name(element)} -> ${element.getAttribute("href")}` : `[${name(element)}]`);
    const list = (root: Element | null) => (root ? [...root.querySelectorAll("a[href], button")].filter(shown).map(describe) : []);
    return { sidebar: list(document.querySelector("aside")), topbar: list(document.querySelector(".app-main > header")) };
  }, visibleOnly);
}

async function settle(page: Page, ai: boolean, role: Role) {
  await expect(page.locator("aside nav a[href]").first()).toBeAttached({ timeout: 60_000 });
  if (ai && role !== "SUPER_ADMIN") await expect(page.locator("aside nav a[href$='/ai-inbox']")).toBeAttached();
  await page.waitForLoadState("networkidle");
}

for (const role of ROLES) {
  for (const ai of role === "SUPER_ADMIN" ? [false] : [true, false]) {
    const label = `${role} ${ai ? "AI on" : "AI off"}`;
    test(`${label}: the sidebar, top bar and profile menu offer what they offered before, at 1440 and 390`, async ({ page }) => {
      await fakeBackend(page, role, ai);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(HOME[role]);
      await settle(page, ai, role);
      check(`${label} 1440`, await readShell(page, false));

      await page.locator(".profile-button").click();
      const menu = await page.locator(".profile-menu").evaluate((element) =>
        [...element.querySelectorAll("a[href], button")].map((item) => `${(item.textContent || "").replace(/\s+/g, " ").trim()}${item.tagName === "A" ? ` -> ${item.getAttribute("href")}` : ""}`));
      check(`${label} profile menu`, menu);
      await page.keyboard.press("Escape");

      // On a phone the menu opens over the page from the top bar's menu button; every entry must be reachable there.
      await page.setViewportSize({ width: 390, height: 812 });
      await page.goto(HOME[role]);
      await settle(page, ai, role);
      await page.getByRole("button", { name: "Open navigation" }).click();
      await expect(page.locator("aside")).toBeVisible();
      check(`${label} 390 open menu`, (await readShell(page, true)).sidebar);
    });
  }

  test(`${role}: the other roles' pages stay refused, its own open in the shell`, async ({ page }) => {
    await fakeBackend(page, role, true);
    const seen: Record<string, { path: string; shell: boolean; heading: string }> = {};
    for (const url of PROBES) {
      await page.goto(url);
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 60_000 });
      await page.waitForLoadState("networkidle");
      seen[url] = await page.evaluate(() => ({
        path: window.location.pathname,
        shell: Boolean(document.querySelector(".app-shell")),
        heading: (document.querySelector("h1")?.textContent ?? "").replace(/\s+/g, " ").trim(),
      }));
      const own = url.startsWith(HOME[role].split("/").slice(0, 2).join("/") + "/");
      expect(seen[url].shell, `${role} on ${url}`).toBe(own);
    }
    check(`${role} probes`, seen);
  });
}

test("every page address answers as it did before (the server's status for each)", async ({ request }) => {
  const status: Record<string, number> = {};
  for (const route of ROUTES_BEFORE_UI06) {
    const url = route.replace("[...path]", "sales").replace("[token]", "synthetic-share-token").replace("[id]", SAMPLE_ID);
    const response = await request.get(url, { maxRedirects: 0 });
    status[route] = response.status();
  }
  check("status of every address", status);
  // Every address answers 200. (The development preview /dev/mascot shows not-found in a production build, but the
  // root loading.tsx streams every route, so its status is 200 too, as its page.tsx says.)
  expect(Object.entries(status).filter(([, code]) => code !== 200).map(([route]) => route)).toEqual([]);
});
