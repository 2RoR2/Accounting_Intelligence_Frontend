/**
 * FE-01: the Agents page (Activity, Shadow report, Tier map) for the accountant and the local admin, and its absence
 * for the Super Admin. The backend is faked inside the page (ui06-fake-backend.ts plus fe01-agents.fixtures.ts):
 * synthetic data, no backend or database. Run through its own config, against a production build:
 *
 *   npx playwright test -c tests/browser/fe01-agents.config.ts
 *
 * Every test also records each request to /api/agents and fails on any that is not a GET: these three tabs only read.
 * The tabs that decide (Needs you, To approve, Daily batch, Settings) are FE-02's: fe02.spec.ts.
 */
import { test, expect, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fakeBackend } from "./ui06-fake-backend";
import { ACTIONS, REPORT, SHADOW_BILL_ID, detail } from "./fe01-agents.fixtures";
import type { Role } from "./ui-baseline.fixtures";

test.skip(!process.env.FE01_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe01-agents.config.ts");

const AREA = { ACCOUNTANT: "workspace", LOCAL_ADMIN: "company" } as const;
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
/** The shared DataTable's pagination reads 4.42:1 in the light theme on every page that has one (/company/records
 *  too), so it is not FE-01's to fix here: a follow-up in docs/specs/FE-01.md. Everything else on the page is scanned. */
const AXE_EXCLUDE = ".pagination";
type Reply = { status?: number; json: unknown };

/** The app's fake backend, with the agent routes answered from the fixtures (or by `override`). */
async function open(page: Page, role: Role, url: string, { theme = "light", override }: { theme?: "light" | "dark"; override?: (path: string) => Reply | undefined } = {}) {
  await fakeBackend(page, role, true, theme);
  const calls: string[] = [];
  // Registered after fakeBackend, so it answers first (Playwright runs the newest matching route first).
  await page.route((address) => address.pathname.startsWith("/api/agents"), async (route: Route) => {
    const request = route.request();
    const address = new URL(request.url());
    calls.push(`${request.method()} ${address.pathname}${address.search}`);
    if (request.method() !== "GET") {
      return route.fulfill({ status: 409, json: { detail: { code: "AGENT_ACTION_SHADOW", message: "This page must not decide anything." } } });
    }
    const custom = override?.(address.pathname);
    if (custom) return route.fulfill({ status: custom.status ?? 200, json: custom.json });
    if (address.pathname === "/api/agents/actions") {
      const status = address.searchParams.get("status");
      return route.fulfill({ json: { items: status ? ACTIONS.filter((action) => action.status === status) : ACTIONS } });
    }
    if (address.pathname.startsWith("/api/agents/actions/")) {
      const found = detail(decodeURIComponent(address.pathname.split("/").pop() ?? ""));
      return found ? route.fulfill({ json: found }) : route.fulfill({ status: 404, json: { detail: { code: "AGENT_ACTION_NOT_FOUND", message: "No such proposal." } } });
    }
    if (address.pathname === "/api/agents/shadow/report") return route.fulfill({ json: REPORT });
    return route.fulfill({ status: 404, json: { detail: "Not found." } });
  });
  await page.goto(url);
  return calls;
}

const onlyReads = (calls: string[]) => expect(calls.filter((call) => !call.startsWith("GET ")), "the page only reads").toEqual([]);

for (const role of ["ACCOUNTANT", "LOCAL_ADMIN"] as const) {
  const area = AREA[role];

  test(`${role}: Agents is in the menu, and Activity lists the proposals with their reasons, read-only`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const calls = await open(page, role, `/${area}/agents?tab=activity`);
    await expect(page.getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("aside.sidebar").getByRole("link", { name: "Agents" })).toHaveAttribute("href", `/${area}/agents`);
    await expect(page.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true");

    const table = page.locator(".agents-page table");
    await expect(table.locator("tbody tr")).toHaveCount(ACTIONS.length);
    await expect(table).toContainText("Prepare a supplier bill for posting");
    await expect(table).toContainText("Shadow record");
    await expect(table).toContainText("Nearest lane: Bills from a supplier at level");
    await expect(table).toContainText("No lane covers this action, so a person decides");
    await expect(table).toContainText("Waiting for a person");
    await expect(page.locator(".agents-page").getByRole("button", { name: /^(approve|reject|post)\b/i })).toHaveCount(0);

    // The shadow record's detail: the reasons in full, the outcome, and that it cannot be decided.
    await page.getByRole("button", { name: "Details of Prepare a supplier bill for posting" }).click();
    const dialog = page.getByRole("dialog", { name: "Proposal" });
    await expect(dialog).toContainText("Shadow record. This is what the agent would have done. Nothing was changed, and it cannot be approved or rejected.");
    await expect(dialog).toContainText("Not met: the lane is switched on (Shadow)");
    await expect(dialog).toContainText("Met: the supplier is at level");
    await expect(dialog).toContainText("Outcome recorded");
    await expect(dialog).toContainText("A person did what the agent proposed");
    await expect(dialog.getByRole("button", { name: /^(approve|reject)\b/i })).toHaveCount(0);
    expect(calls).toContain(`GET /api/agents/actions/${SHADOW_BILL_ID}`);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // The filters: live only, then one status from the backend.
    await page.getByRole("combobox", { name: "Modes" }).selectOption("live");
    await expect(table.locator("tbody tr")).toHaveCount(3);
    await expect(table).not.toContainText("Shadow record");
    await page.getByRole("combobox", { name: "Statuses" }).selectOption("failed");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await expect(table).toContainText("Above the amount that needs two people");
    expect(calls).toContain("GET /api/agents/actions?limit=200&status=failed");
    onlyReads(calls);
  });

  test(`${role}: the shadow report shows live and replay side by side, the notice and the gate per lane`, async ({ page }) => {
    // Side by side on a wide screen; at 1440 (with the sidebar) two panels would cut off the measures, so they stack.
    await page.setViewportSize({ width: 1920, height: 1080 });
    const calls = await open(page, role, `/${area}/agents?tab=shadow`);
    await expect(page.getByRole("tab", { name: "Shadow report" })).toHaveAttribute("aria-selected", "true", { timeout: 60_000 });
    const live = page.locator(".agents-evidence-panel").filter({ has: page.getByRole("heading", { name: "Live evidence" }) });
    const replay = page.locator(".agents-evidence-panel").filter({ has: page.getByRole("heading", { name: "Replay evidence" }) });
    await expect(live).toBeVisible();
    await expect(replay).toBeVisible();
    // No lane, agent or supplier table scrolls sideways: every measure is in view.
    const clipped = () => page.locator(".agents-report table").evaluateAll((tables) => tables
      .filter((table) => (table.parentElement?.scrollWidth ?? 0) > (table.parentElement?.clientWidth ?? 0) + 1).length);
    const [liveBox, replayBox] = [await live.boundingBox(), await replay.boundingBox()];
    expect(Math.abs((liveBox?.y ?? 0) - (replayBox?.y ?? 1)), "side by side at 1920").toBeLessThan(2);
    expect(replayBox!.x).toBeGreaterThan(liveBox!.x + liveBox!.width - 1);
    expect(await clipped(), "tables cut off at 1920").toBe(0);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect.poll(async () => (await replay.boundingBox())!.y > (await live.boundingBox())!.y + 10, { message: "stacked at 1440" }).toBe(true);
    expect(await clipped(), "tables cut off at 1440").toBe(0);

    await expect(page.getByRole("note").first()).toContainText("Replay evidence comes from seeded demo data");
    await expect(page.getByRole("note").first()).toContainText("at least 95.0% agreement over at least 50 decided items (100 for small receipts)");
    // The three measures, per lane, and the gate only in the live section.
    const liveLanes = live.locator("table").first();
    await expect(liveLanes.locator("thead")).toContainText("Agreement");
    await expect(liveLanes.locator("thead")).toContainText("Errors");
    await expect(page.getByRole("note").first()).toContainText("Errors: would-be-automatic errors");
    await expect(liveLanes.locator("thead")).toContainText("Coverage");
    await expect(liveLanes.locator("thead")).toContainText("Gate");
    await expect(liveLanes.locator("tr", { hasText: "Bank match by reference" })).toContainText("Passes");
    await expect(liveLanes.locator("tr", { hasText: "Bank match by reference" })).toContainText("100.0%");
    await expect(liveLanes.locator("tr", { hasText: "Bills from a supplier at level" })).toContainText("Not yet");
    await expect(liveLanes.locator("tr", { hasText: "Bills from a supplier at level" })).toContainText("95.0%");
    await expect(replay.locator("table").first().locator("thead")).not.toContainText("Gate");
    await expect(page.locator(".agents-report")).toContainText("Synthetic Paper Supplies Sdn Bhd");
    await expect(page.locator(".agents-report")).toContainText("Left out: an agent decided, not a person");
    onlyReads(calls);
  });

  test(`${role}: the tier map is plan 5.8, read-only, every step on one page`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const calls = await open(page, role, `/${area}/agents?tab=tiers`);
    await expect(page.getByRole("heading", { name: "Target tier map" })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator(".agents-page table tbody tr")).toHaveCount(31);
    await expect(page.locator(".agents-page table")).toContainText("Confirm a match with an exact reference");
    await expect(page.locator(".agents-page").getByRole("button", { name: /^(approve|reject|switch|save)\b/i })).toHaveCount(0);
    onlyReads(calls);
  });
}

test("the tabs move with the arrow keys and keep the address", async ({ page }) => {
  await open(page, "ACCOUNTANT", "/workspace/agents?tab=activity");
  const activity = page.getByRole("tab", { name: "Activity" });
  await expect(activity).toBeVisible({ timeout: 60_000 });
  await activity.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/\/workspace\/agents\?tab=shadow$/);
  await expect(page.getByRole("tab", { name: "Shadow report" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page).toHaveURL(/\?tab=settings$/);
  await page.keyboard.press("Home");
  await expect(page).toHaveURL(/\/workspace\/agents$/);
});

test("an empty company, and a refusal, each have their own state", async ({ page }) => {
  const calls = await open(page, "LOCAL_ADMIN", "/company/agents?tab=activity", {
    override: (path) => path === "/api/agents/actions" ? { json: { items: [] } }
      : path === "/api/agents/shadow/report" ? { status: 403, json: { detail: { code: "SUPER_ADMIN_NOT_ALLOWED", message: "The shadow report is open to the company's own users only." } } }
        : undefined,
  });
  await expect(page.locator(".agents-page")).toContainText("No agent has proposed anything in this company yet.", { timeout: 60_000 });
  await page.getByRole("tab", { name: "Shadow report" }).click();
  await expect(page.locator(".agents-page .error-box")).toContainText("The shadow report is open to the company's own users only.");
  await expect(page.locator(".agents-page .error-box").getByRole("button", { name: "Try again" })).toBeVisible();
  onlyReads(calls);
});

test("SUPER_ADMIN: no Agents entry, and neither address opens the page or calls the agent routes", async ({ page }) => {
  const calls = await open(page, "SUPER_ADMIN", "/admin/dashboard");
  await expect(page.locator("aside.sidebar")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("aside.sidebar").getByRole("link", { name: "Agents" })).toHaveCount(0);
  for (const url of ["/admin/agents", "/company/agents", "/workspace/agents"]) {
    await page.goto(url);
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1, name: "Agents" }), url).toHaveCount(0);
    await expect(page.locator(".agents-page"), url).toHaveCount(0);
  }
  // The Super Admin dashboard reads the platform's own stops (UI-09); no company's agent data is asked for.
  expect(calls.filter((call) => !call.startsWith("GET /api/agents/policy/platform/")), "a Super Admin's browser never asks for a company's agent data").toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  for (const width of [1440, 375]) {
    test(`screens, axe and reduced motion: ${theme} at ${width}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const calls = await open(page, "LOCAL_ADMIN", "/company/agents?tab=activity", { theme });
      for (const [tab, ready] of [["activity", ".agents-page table tbody tr"], ["shadow", ".agents-evidence-panel"], ["tiers", ".agents-legend"]] as const) {
        if (tab !== "activity") await page.goto(`/company/agents?tab=${tab}`);
        await expect(page.locator(ready).first()).toBeVisible({ timeout: 60_000 });
        await page.waitForLoadState("networkidle");
        const scan = await new AxeBuilder({ page }).include(".agents-page").exclude(AXE_EXCLUDE).withTags(AXE_TAGS).analyze();
        expect(scan.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), `${tab} ${theme} ${width}`).toEqual([]);
        const running = await page.evaluate(() => document.getAnimations()
          .filter((animation) => animation.playState === "running")
          .filter((animation) => {
            const target = (animation.effect as KeyframeEffect | null)?.target;
            return target instanceof Element && Boolean(target.closest(".agents-page"));
          }).length);
        expect(running, `${tab}: nothing on the page moves with reduced motion`).toBe(0);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${tab}: the page does not scroll sideways at ${width}`).toBeLessThanOrEqual(1);
        await page.screenshot({ path: testInfo.outputPath(`fe01-agents-${tab}-${width}-${theme}.png`), fullPage: true });
      }
      await page.goto("/company/agents?tab=activity");
      await page.getByRole("button", { name: "Details of Prepare a supplier bill for posting" }).click();
      const dialog = page.getByRole("dialog", { name: "Proposal" });
      await expect(dialog).toContainText("Shadow record.");
      const scan = await new AxeBuilder({ page }).include("dialog").withTags(AXE_TAGS).analyze();
      expect(scan.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), `detail ${theme} ${width}`).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`fe01-agents-detail-${width}-${theme}.png`) });
      onlyReads(calls);
    });
  }
}
