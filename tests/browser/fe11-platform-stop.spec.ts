/**
 * FE-11: the platform stop on the Super Admin console. The backend is faked inside the page (ui06-fake-backend.ts plus
 * a small stand-in for RBAC-03's hold routes and the lane-count route): synthetic data, no backend or database.
 *
 *   npx playwright test -c tests/browser/fe11-platform-stop.config.ts
 *   FE11_SHOTS=<folder> also saves the pictures for the look sign-off.
 */
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fakeBackend } from "./ui06-fake-backend";

test.skip(!process.env.FE11_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe11-platform-stop.config.ts");

const URL_PATH = "/admin/platform-stop";
const SHOTS = process.env.FE11_SHOTS;
const ADMIN_ID = "22222222-2222-4222-8222-222222222203";
const COMPANIES = [
  ["11111111-1111-4111-8111-111111111111", "Synthetic Trading Sdn Bhd", 2, 5, 3],
  ["33333333-3333-4333-8333-333333333301", "Example Florist Enterprise", 6, 4, 0],
  ["33333333-3333-4333-8333-333333333302", "Sample Logistics Sdn Bhd", 3, 6, 1],
  ["33333333-3333-4333-8333-333333333303", "Demo Bakery Sdn Bhd", 10, 0, 0],
] as const;
/** Demo Bakery is suspended in the fixtures: the backend lists active companies only. */
const SUSPENDED = COMPANIES[3][0];
const FLORIST = COMPANIES[1];
type Hold = Record<string, unknown> & { id: string; scope: string; tenantId: string | null; inForce: boolean };
const hold = (id: string, company: readonly [string, string, ...unknown[]] | null, reason: string, placedAt: string, over = {}): Hold => ({
  id, scope: company ? "company" : "all", tenantId: company?.[0] ?? null, companyName: company?.[1] ?? null, reason,
  placedBy: ADMIN_ID, placedByName: "Platform Admin", placedAt, inForce: true, liftedBy: null, liftedByName: null, liftedAt: null, liftReason: null, ...over,
});
const lift = (at: string, reason: string) => ({ inForce: false, liftedBy: ADMIN_ID, liftedByName: "Platform Admin", liftedAt: at, liftReason: reason });
const HISTORY = () => [
  hold("h-logistics", COMPANIES[2], "Bank statement imports are repeating lines; stopped while support checks.", "2026-12-14T08:20:00Z"),
  hold("h-all", null, "Planned database maintenance.", "2026-12-06T14:00:00Z", lift("2026-12-06T16:30:00Z", "Maintenance finished and checked.")),
  hold("h-old", COMPANIES[0], "The company asked for a pause during its stock count.", "2026-11-28T01:10:00Z", lift("2026-11-30T02:00:00Z", "The company confirmed the count is done.")),
];

interface Options { theme?: "light" | "dark"; holds?: Hold[]; role?: "SUPER_ADMIN" | "LOCAL_ADMIN" | "ACCOUNTANT"; fail?: (method: string, path: string) => { status: number; json: unknown } | undefined }
async function open(page: Page, { theme = "light", holds = [], role = "SUPER_ADMIN", fail }: Options = {}) {
  await fakeBackend(page, role, true, theme);
  const calls: string[] = [];
  await page.route((address) => address.pathname.startsWith("/api/agents"), async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push(`${request.method()} ${path}`);
    const failure = fail?.(request.method(), path);
    if (failure) return route.fulfill(failure);
    if (path.endsWith("/platform/lanes")) {
      return route.fulfill({ json: { items: COMPANIES.filter(([id]) => id !== SUSPENDED).map(([tenantId, companyName, off, shadow, live]) => ({
        tenantId, companyName, held: holds.some((item) => item.inForce && (item.scope === "all" || item.tenantId === tenantId)), lanes: { off, shadow, live },
      })) } });
    }
    if (request.method() === "GET") return route.fulfill({ json: { items: holds } });
    const body = request.postDataJSON() as { scope?: string; tenantId?: string; holdId?: string; reason: string };
    if (path.endsWith("/holds/lift")) {
      const found = holds.find((item) => item.id === body.holdId)!;
      Object.assign(found, lift("2026-12-15T01:30:00Z", body.reason));
      return route.fulfill({ json: { ...found, companyName: null, placedByName: undefined, auditRows: 1 } });
    }
    const placed = hold(`h-${holds.length + 1}`, COMPANIES.find(([id]) => id === body.tenantId) ?? null, body.reason, "2026-12-15T01:30:00Z");
    holds.unshift(placed);
    return route.fulfill({ json: { ...placed, companyName: null, auditRows: 1 } });
  });
  await page.goto(URL_PATH);
  return calls;
}
const panel = (page: Page, name: string) => page.locator("section.panel").filter({ has: page.getByRole("heading", { name, exact: true }) });
const companyRow = (page: Page, name: string) => panel(page, "Companies").locator("tbody tr").filter({ hasText: name });
const cells = (page: Page, name: string) => companyRow(page, name).locator("td").allInnerTexts();
const ready = (page: Page) => expect(page.getByRole("heading", { level: 1, name: "Platform stop" })).toBeVisible({ timeout: 60_000 });

test("measure: stop one company, see its lanes held, lift the hold, see them as before", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const calls = await open(page);
  await ready(page);
  await expect(companyRow(page, FLORIST[1])).toContainText("Not stopped");
  await expect(companyRow(page, FLORIST[1])).toContainText("4");
  const before = await cells(page, FLORIST[1]);
  const other = await cells(page, COMPANIES[0][1]);

  await page.getByRole("button", { name: `Stop ${FLORIST[1]}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Stop company" }).click();
  await expect(dialog).toContainText("Give a reason.");
  expect(calls.filter((call) => call.startsWith("POST"))).toEqual([]);
  await dialog.getByLabel("Reason").fill("Wrong supplier matches; checking.");
  await dialog.getByRole("button", { name: "Stop company" }).click();
  await expect(dialog).toBeHidden();
  await expect(companyRow(page, FLORIST[1])).toContainText("4 lanes held");
  await expect(panel(page, "Stops in force")).toContainText("Wrong supplier matches; checking.");
  expect((await cells(page, FLORIST[1])).slice(2, 5), "the modes the company chose do not change").toEqual(before.slice(2, 5));
  expect(await cells(page, COMPANIES[0][1]), "another company is not touched").toEqual(other);

  await panel(page, "Stops in force").getByRole("button", { name: `Lift the stop on ${FLORIST[1]}` }).click();
  await dialog.getByLabel("Reason").fill("Fixed and checked.");
  await dialog.getByRole("button", { name: "Lift stop" }).click();
  await expect(dialog).toBeHidden();
  await expect(companyRow(page, FLORIST[1])).toContainText("Not stopped");
  expect(await cells(page, FLORIST[1])).toEqual(before);
  await expect(panel(page, "Stops in force")).toContainText("No stop is in force");
  await expect(panel(page, "Past stops")).toContainText("Fixed and checked.");
  await expect(panel(page, "Past stops")).toContainText(FLORIST[1]);
  expect([...new Set(calls)].sort()).toEqual([
    "GET /api/agents/policy/platform/holds", "GET /api/agents/policy/platform/lanes",
    "POST /api/agents/policy/platform/holds", "POST /api/agents/policy/platform/holds/lift",
  ]);
});

test("stopping every company says what will stop first, by keyboard, and holds each company", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const calls = await open(page, { holds: HISTORY() });
  await ready(page);
  await page.getByRole("button", { name: "Stop all companies" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Stop all companies" });
  await expect(dialog).toContainText("every company, 3 active companies now");
  await expect(dialog).toContainText("no agent acts in any shadow or live lane");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(calls.filter((call) => call.startsWith("POST")), "nothing is sent before the person confirms").toEqual([]);
  await page.getByRole("button", { name: "Stop all companies" }).click();
  await dialog.getByLabel("Reason").fill("Provider incident.");
  await dialog.getByRole("button", { name: "Stop all companies" }).click();
  await expect(page.getByText("Every company is stopped.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop all companies" })).toHaveCount(0);
  for (const [, name] of COMPANIES) await expect(companyRow(page, name)).toContainText("Held");
  await expect(companyRow(page, COMPANIES[0][1])).toContainText("8 lanes held, with every company");
});

test("the screen has no control that switches a lane on, and shows no amount", async ({ page }) => {
  await open(page, { holds: HISTORY() });
  await ready(page);
  await expect(companyRow(page, FLORIST[1])).toBeVisible();
  const main = page.locator("main");
  await expect(main.locator("select, input[type=checkbox], input[type=number], [role=switch]")).toHaveCount(0);
  const names = await main.getByRole("button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label") || button.textContent?.trim() || ""));
  expect(names.filter((name) => !/^(Stop |Lift the stop on |Company|Previous page|Next page|Help & helpline$)/.test(name))).toEqual([]);
  await expect(main).not.toContainText(/\bRM\b|MYR/);
});

test("loading, error and refused writes are shown", async ({ page }) => {
  let down = true;
  const calls = await open(page, { fail: (method, path) => {
    if (method === "GET" && path.endsWith("/holds") && down) return { status: 503, json: { detail: { code: "AGENT_POLICY_UNAVAILABLE", message: "The platform holds cannot be read." } } };
    if (path.endsWith("/lanes")) return { status: 503, json: { detail: { code: "X", message: "Counts are not available." } } };
    if (method === "POST") return { status: 409, json: { detail: { code: "PLATFORM_HOLD_IN_FORCE", message: "A hold on that scope is already in force." } } };
  } });
  await expect(page.getByText("The platform holds cannot be read.")).toBeVisible({ timeout: 60_000 });
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await ready(page);
  await expect(page.getByText("The lane counts could not be loaded. You can still stop a company.")).toBeVisible();
  await page.getByRole("button", { name: `Stop ${FLORIST[1]}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Test");
  await dialog.getByRole("button", { name: "Stop company" }).click();
  await expect(dialog).toContainText("A hold on that scope is already in force.");
  await expect(dialog.getByLabel("Reason")).toHaveValue("Test");
  expect(calls.filter((call) => call.startsWith("POST")), "a refused stop is not sent twice").toHaveLength(1);
});

test("a company with no lanes, and a suspended one, are shown as such and can be stopped", async ({ page }) => {
  await open(page, { fail: (_method, path) => (path.endsWith("/lanes")
    ? { status: 200, json: { items: [{ tenantId: FLORIST[0], companyName: FLORIST[1], held: false, lanes: { off: 0, shadow: 0, live: 0 } }] } } : undefined) });
  await ready(page);
  await expect(companyRow(page, FLORIST[1])).toContainText("No lanes yet");
  expect((await cells(page, FLORIST[1])).slice(2, 5).map((cell) => cell.trim())).toEqual(["0", "0", "0"]);
  expect((await cells(page, COMPANIES[3][1])).slice(2, 5).map((cell) => cell.trim())).toEqual(["—", "—", "—"]);
  await page.getByRole("button", { name: `Stop ${FLORIST[1]}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Test");
  await dialog.getByRole("button", { name: "Stop company" }).click();
  await expect(companyRow(page, FLORIST[1])).toContainText("Held");
  await expect(companyRow(page, FLORIST[1])).not.toContainText("0 lanes held");
});

for (const role of ["LOCAL_ADMIN", "ACCOUNTANT"] as const) {
  test(`${role} cannot reach the screen`, async ({ page }) => {
    const calls = await open(page, { role });
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1, name: "Platform stop" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Platform Stop" })).toHaveCount(0);
    expect(calls.filter((call) => call.includes("/platform"))).toEqual([]);
  });
}

for (const theme of ["light", "dark"] as const) for (const width of [1440, 375]) {
  test(`look: ${theme} ${width}, no page overflow and no accessibility finding`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, { theme, holds: HISTORY() });
    await ready(page);
    await expect(companyRow(page, FLORIST[1])).toContainText("Not stopped");
    const shot = (name: string, fullPage = true) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}-${theme}-${width}.png`), fullPage }) : undefined);
    // Two shared parts have a known light-theme contrast finding (docs/specs/FE-11.md): the pagination and a dialog's label.
    // The page itself; the shared top bar and menu have a known finding that ui-baseline.spec.ts counts.
    const scan = async () => (await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude(".pagination").exclude("dialog .field > label").analyze())
      .violations.map((item) => `${item.id}: ${item.nodes.map((node) => node.target.join(" ")).join(", ")}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (width === 375) await expect(companyRow(page, COMPANIES[2][1]).getByText("Held · 3 off, 6 shadow, 1 live")).toBeVisible();
    await shot("after-screen");
    expect(await scan()).toEqual([]);
    await page.getByRole("button", { name: "Stop all companies" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shot("after-stop-all", false);
    expect(await scan()).toEqual([]);
    if (SHOTS) {
      await page.goto("/admin/dashboard");
      await page.waitForLoadState("networkidle");
      if (width === 375) await page.getByRole("button", { name: "Open navigation" }).click();
      await shot("after-menu", false);
    }
  });
}
