/**
 * FIX-01 measure: without a support session the record view is refused and the dialog opens; with one it loads;
 * after the session is ended it is refused again. Also: expiry, the header's scope, and the banner.
 *
 * The backend is a fake inside this file (page.route), written from the real rule in the backend's main.py
 * (`PROTECTED_FINANCIAL_PREFIXES`, `_support_session_for_request`) and the routes in
 * services/routes/workspace/routes.py. It needs no database or backend and uses synthetic data only.
 *
 *   npx playwright test -c tests/browser/support-session.config.ts
 *   FIX01_SHOTS=<folder>   optional folder for the screenshots (default: the test's output folder)
 */
import { test, expect, type Page, type Route, type TestInfo } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const COMPANY = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Synthetic Trading Sdn Bhd", registration: "202601000001", adminEmail: "admin@synthetic-trading.example.test", accountLimit: 5, status: "ACTIVE", createdAt: "2026-11-02 09:00:00+00:00" };
const OTHER = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Example Florist Enterprise", registration: "202601000002", adminEmail: "admin@florist.example.test", accountLimit: 3, status: "ACTIVE", createdAt: "2026-11-03 09:00:00+00:00" };
const RECORD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DOCUMENT_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const PROTECTED = ["/api/documents", "/api/records", "/api/bank", "/api/bank-imports", "/api/ledger", "/api/reports", "/api/exports", "/api/erp", "/api/search", "/api/trace", "/api/record-amendments"];
const IGNORABLE = [/Download the React DevTools/i, /favicon\.ico/i, /\[Fast Refresh\]/i, /\[HMR\]/i, /status of 403/i];

type Seen = { method: string; path: string; header: string | null; status: number };

/** The fake backend. `lengthMs` is the session length the next POST grants (the real one grants 15 or 30 minutes). */
function fakeBackend() {
  const state = {
    sessions: new Map<string, { tenantId: string; expires: number; active: boolean }>(),
    seen: [] as Seen[],
    lengthMs: 15 * 60_000,
    counter: 0,
  };
  const serverTime = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace("Z", "+00:00");
  async function handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    const method = request.method();
    const header = (await request.headerValue("x-support-session")) ?? null;
    const reply = (status: number, body: unknown) => {
      state.seen.push({ method, path, header, status });
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    };
    if (path === "/api/auth/me") {
      return reply(200, { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Synthetic Platform Admin", email: "platform@accordai.example.test", role: "SUPER_ADMIN", tenantId: null, status: "ACTIVE", mustChangePassword: false });
    }
    if (path === "/api/support-sessions" && method === "POST") {
      const body = request.postDataJSON() as { tenantId: string; reason: string; durationMinutes: number };
      if (!body.reason || body.reason.trim().length < 3) return reply(422, { detail: "A support reason is required." });
      const id = `ffffffff-ffff-4fff-8fff-${String(++state.counter).padStart(12, "0")}`;
      const now = Date.now();
      state.sessions.set(id, { tenantId: body.tenantId, expires: now + state.lengthMs, active: true });
      const company = [COMPANY, OTHER].find((c) => c.id === body.tenantId)!;
      return reply(201, { id, tenantId: body.tenantId, tenantCode: "SYN", tenantName: company.name, reason: body.reason, permission: "READ_ONLY", grantedAt: serverTime(now), expiresAt: serverTime(now + state.lengthMs), status: "active" });
    }
    const revoke = path.match(/^\/api\/support-sessions\/([^/]+)$/);
    if (revoke && method === "DELETE") {
      const session = state.sessions.get(revoke[1]);
      if (!session?.active) return reply(404, { detail: "Active support session not found." });
      session.active = false;
      return reply(200, { id: revoke[1], status: "REVOKED" });
    }
    if (PROTECTED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
      if (!header) return reply(403, { detail: { code: "SUPPORT_SESSION_REQUIRED", message: "A valid tenant-bound support session is required." } });
      const session = state.sessions.get(header);
      if (!session || !session.active || Date.now() >= session.expires) {
        return reply(403, { detail: { code: "SUPPORT_SESSION_INVALID", message: "The support session is invalid, expired, revoked, or for another tenant." } });
      }
      if (path === "/api/documents") return reply(200, [{ id: DOCUMENT_ID, tenantId: session.tenantId, name: "synthetic-bill-0001.pdf", type: "BILL", status: "COMPLETED", uploadedAt: "2026-12-01 09:00:00+00:00" }]);
      if (path === "/api/records/metadata") return reply(200, [{ id: RECORD_ID, documentId: DOCUMENT_ID, tenantId: session.tenantId, createdAt: "2026-12-01 09:05:00+00:00", category: "ACCOUNTS_PAYABLE", validation: "VALID", status: "COMPLETED" }]);
      if (path === `/api/records/${RECORD_ID}/support-view` && method === "POST") {
        return reply(200, { id: RECORD_ID, documentId: DOCUMENT_ID, tenantId: session.tenantId, status: "COMPLETED", snapshot: { contentRevision: 1, fieldPredictions: [{ key: "supplier_name", value: "Example Supplies Sdn Bhd", confidence: 0.97 }, { key: "total", value: "120.00", confidence: 0.99 }], lineItems: [] } });
      }
      return reply(200, []);
    }
    if (path === "/api/tenants") return reply(200, [COMPANY, OTHER]);
    if (path === "/api/users") {
      return reply(200, [{ id: "11111111-aaaa-4aaa-8aaa-000000000001", name: "Synthetic Company Admin", email: "admin@synthetic-trading.example.test", role: "LOCAL_ADMIN", tenantId: COMPANY.id, status: "ACTIVE", mustChangePassword: false }]);
    }
    return reply(200, method === "GET" ? [] : {});
  }
  return { state, handle };
}

async function open(page: Page, scheme: "light" | "dark" = "light") {
  const backend = fakeBackend();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !IGNORABLE.some((pattern) => pattern.test(message.text()))) problems.push(`console: ${message.text()}`);
  });
  await page.addInitScript((theme) => window.localStorage.setItem("accordai-theme", theme), scheme);
  await page.route("**/api/**", backend.handle);
  return { backend, problems };
}

async function shot(page: Page, testInfo: TestInfo, name: string) {
  const folder = process.env.FIX01_SHOTS;
  const path = folder ? (mkdirSync(folder, { recursive: true }), join(folder, name)) : testInfo.outputPath(name);
  await page.screenshot({ path, fullPage: false });
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Open a support session" });
const banner = (page: Page) => page.getByRole("region", { name: "Support session" });
const gate = (page: Page) => page.getByRole("heading", { name: "Support session needed" });
const protectedSeen = (seen: Seen[]) => seen.filter((s) => PROTECTED.some((p) => s.path === p || s.path.startsWith(`${p}/`)));

test("company page: refused without a session, the dialog opens; with one the records load; ended, refused again", async ({ page }, testInfo) => {
  const { backend, problems } = await open(page);
  await page.goto(`/admin/tenants/${COMPANY.id}`);
  await expect(page.getByRole("heading", { level: 1, name: COMPANY.name })).toBeVisible({ timeout: 120_000 });
  // The company page itself needs no session: no error box, and no company documents were asked for.
  await expect(page.getByText("That request could not be completed.")).toHaveCount(0);
  expect(protectedSeen(backend.state.seen)).toEqual([]);
  await expect(page.getByText("Shown inside a support session")).toBeVisible();
  await shot(page, testInfo, "1-company-page-no-session.png");

  // Without a session: the record view is refused, and the dialog opens instead of a broken screen.
  await page.getByRole("button", { name: "Records", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("needs a support session");
  await expect(dialog(page)).toContainText(COMPANY.name);
  await expect(gate(page)).toBeVisible();
  await expect(page.getByText("That request could not be completed.")).toHaveCount(0);
  const refused = protectedSeen(backend.state.seen);
  expect(refused.length).toBeGreaterThan(0);
  expect(refused.every((s) => s.status === 403 && s.header === null)).toBe(true);
  await shot(page, testInfo, "2-refused-dialog.png");

  // A reason that is too short is caught before anything is sent.
  await dialog(page).getByRole("button", { name: "Open session" }).click();
  await expect(dialog(page)).toContainText("at least 3 characters");
  expect(backend.state.seen.filter((s) => s.path === "/api/support-sessions")).toEqual([]);

  // With a session: the banner shows the company and the time left, and the records load with the header.
  await dialog(page).getByLabel("Reason").fill("Synthetic ticket 0001: supplier total looks wrong");
  await dialog(page).getByRole("button", { name: "Open session" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(banner(page)).toContainText(COMPANY.name);
  await expect(banner(page)).toContainText(/Ends in 1[45]:\d\d/);
  await expect(page.getByRole("heading", { name: `${COMPANY.name} · Record metadata` })).toBeVisible();
  await expect(page.getByRole("cell", { name: RECORD_ID })).toBeVisible();
  const [sessionId] = [...backend.state.sessions.keys()];
  const withSession = protectedSeen(backend.state.seen).filter((s) => s.status === 200);
  expect(withSession.length).toBeGreaterThan(0);
  expect(withSession.every((s) => s.header === sessionId)).toBe(true);
  await shot(page, testInfo, "3-session-records.png");

  // The record view works again.
  await page.getByRole("button", { name: "Support View" }).click();
  await page.getByRole("dialog", { name: "Authorised support access" }).getByLabel("Support reason").fill("Synthetic ticket 0001");
  await page.getByRole("button", { name: "Continue" }).click();
  const record = page.getByRole("dialog", { name: "Read-only support record" });
  await expect(record).toBeVisible();
  await expect(record).toContainText("Example Supplies Sdn Bhd");
  await shot(page, testInfo, "4-record-view.png");
  await record.getByRole("button", { name: "Close dialog" }).click();

  // A platform screen gets no header, so it never shows one company's documents as the platform's.
  const before = backend.state.seen.length;
  await page.locator("#workspace-navigation").getByRole("link", { name: "Dashboard" }).first().click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(banner(page).getByRole("link", { name: "Open company" })).toBeVisible();
  await expect.poll(() => backend.state.seen.slice(before).some((s) => s.path === "/api/users")).toBe(true);
  await expect(page.getByRole("heading", { name: "Tenants" })).toBeVisible();
  expect(protectedSeen(backend.state.seen.slice(before)), "the dashboard asks for no company's documents").toEqual([]);
  expect(backend.state.seen.slice(before).filter((s) => s.header !== null)).toEqual([]);
  await shot(page, testInfo, "5-banner-elsewhere.png");
  await expect(dialog(page)).toHaveCount(0); // the dashboard is refused nothing
  await banner(page).getByRole("link", { name: "Open company" }).click();
  await page.getByRole("button", { name: "Records", exact: true }).click();
  await expect(page.getByRole("cell", { name: RECORD_ID })).toBeVisible();

  // Ended: the header stops, the server is told, and the records are refused again. The dialog does not reopen.
  const ending = backend.state.seen.length;
  await banner(page).getByRole("button", { name: "End session" }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect(gate(page)).toBeVisible();
  await expect(page.getByText("You ended the support session.")).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  const after = backend.state.seen.slice(ending);
  expect(after.find((s) => s.method === "DELETE")?.status).toBe(200);
  const refusedAgain = protectedSeen(after);
  expect(refusedAgain.length).toBeGreaterThan(0);
  expect(refusedAgain.every((s) => s.status === 403 && s.header === null)).toBe(true);
  await shot(page, testInfo, "6-ended-refused.png");
  expect(problems).toEqual([]);
});

test("record page: refused without a session, the dialog opens; the session expires and the dialog says so", async ({ page }, testInfo) => {
  const { backend, problems } = await open(page);
  await page.goto(`/admin/records/${COMPANY.id}`);
  await expect(dialog(page)).toBeVisible({ timeout: 120_000 });
  await expect(gate(page)).toBeVisible();
  await expect(page.getByText("That request could not be completed.")).toHaveCount(0);

  // The fake grants 8 seconds; the client stops 5 seconds early, so the header stops after about 3.
  backend.state.lengthMs = 8_000;
  await dialog(page).getByLabel("Reason").fill("Synthetic ticket 0002");
  await dialog(page).getByRole("button", { name: "Open session" }).click();
  await expect(page.getByRole("cell", { name: RECORD_ID })).toBeVisible();
  await expect(banner(page)).toContainText(/Ends in 0:0\d/);
  await expect(banner(page)).toContainText("Ending soon");
  await shot(page, testInfo, "7-ending-soon.png");

  await expect(banner(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("Your support session ended.");
  await expect(page.getByText("Your support session ended. Open a new one to keep reading")).toBeVisible();
  const last = protectedSeen(backend.state.seen).at(-1)!;
  expect(last).toMatchObject({ status: 403, header: null });
  await shot(page, testInfo, "8-expired.png");
  expect(problems).toEqual([]);
});

for (const [label, scheme, width] of [["375 px, light", "light", 375], ["desktop, dark", "dark", 1440], ["375 px, dark", "dark", 375]] as const) {
  test(`dialog and banner, ${label}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
    const { problems } = await open(page, scheme);
    await page.goto(`/admin/tenants/${COMPANY.id}`);
    await expect(page.getByRole("heading", { level: 1, name: COMPANY.name })).toBeVisible({ timeout: 120_000 });
    await page.getByRole("button", { name: "Open support session" }).first().click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByLabel("Reason").fill("Synthetic ticket 0003");
    await shot(page, testInfo, `9-dialog-${width}-${scheme}.png`);
    await dialog(page).getByRole("button", { name: "Open session" }).click();
    await expect(banner(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "End support session" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, testInfo, `10-banner-${width}-${scheme}.png`);
    // The banner fits the screen: nothing in it is wider than the window.
    const overflow = await banner(page).evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(problems).toEqual([]);
  });
}
