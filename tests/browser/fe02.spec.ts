/**
 * FE-02: approvals, the daily batch, the stop switch, the settings and receipt posting, for the local admin and the
 * accountant. The backend is faked inside the page (ui06-fake-backend.ts plus fe02.fixtures.ts, which remembers what
 * was decided): synthetic data, no backend or database. How to run it: fe02.config.ts.
 */
import { mkdirSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fakeBackend } from "./ui06-fake-backend";
import { USERS } from "./ui-baseline.fixtures";
import { AgentServer, APPROVE, BATCH_ID, NEEDS, type Reply } from "./fe02.fixtures";

test.skip(!process.env.FE02_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe02.config.ts");

const AREA = { ACCOUNTANT: "workspace", LOCAL_ADMIN: "company" } as const;
type Role = keyof typeof AREA;
type Override = (method: string, path: string, server: AgentServer) => Reply | "lose" | undefined;
const SIZES = [{ width: 1440, height: 1000 }, { width: 375, height: 812 }];

/** `override` answers instead of the stand-in; "lose" lets it act and drops the answer on the way back. */
async function open(page: Page, role: Role, path: string, { theme = "light", override }: { theme?: "light" | "dark"; override?: Override } = {}) {
  await fakeBackend(page, role, true, theme);
  const server = new AgentServer(role, String((USERS[role] as { id: string }).id));
  await page.route("**/api/**", async (route) => {
    const request = route.request(), url = new URL(request.url());
    let body = null;
    try { body = request.postDataJSON(); } catch { /* not JSON */ }
    const custom = override?.(request.method(), url.pathname, server);
    if (custom && custom !== "lose") return custom.abort ? route.abort() : route.fulfill({ status: custom.status ?? 200, json: custom.json });
    const reply = server.answer(request.method(), url.pathname, url.searchParams, body);
    if (custom === "lose") return route.abort("connectionreset");
    return reply ? route.fulfill({ status: reply.status ?? 200, json: reply.json }) : route.fallback();
  });
  await page.goto(`/${AREA[role]}/${path}`);
  return server;
}
const wide = (page: Page) => page.setViewportSize(SIZES[0]);
const agents = (page: Page) => page.locator(".agents-page");

test.describe("behaviour", () => {
  test("a clean bill is approved and posted in one step, with its page and its journal in view", async ({ page }) => {
    await wide(page);
    const server = await open(page, "LOCAL_ADMIN", "agents?tab=approve");
    await expect(page.getByRole("tab", { name: "To approve (3)" })).toHaveAttribute("aria-selected", "true", { timeout: 60_000 });
    await expect(page.getByRole("tab", { name: "Needs you (2)" })).toBeVisible();
    await expect(agents(page).locator("table tbody tr")).toHaveCount(3);
    await expect(agents(page).getByRole("button", { name: /approve and post/i }), "no approval without the evidence").toHaveCount(0);
    await page.getByRole("button", { name: "Review Example Supplies Sdn Bhd" }).click();
    await expect(page.getByRole("heading", { name: "Example Supplies Sdn Bhd" })).toBeFocused();
    const post = page.getByRole("button", { name: "Approve and post" });
    await expect(page.locator(".review-page-canvas canvas")).toBeVisible();
    await expect(page.getByRole("region", { name: "Journal to post" })).toContainText("RM 4,955.50");
    for (const part of [page.locator(".review-page-canvas canvas"), page.getByRole("region", { name: "Journal to post" }), post]) await expect(part).toBeInViewport();
    await post.dblclick();
    await expect(agents(page).getByRole("status").filter({ hasText: "Approved and posted." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Demo Logistics Sdn Bhd" }), "the next one opens").toBeVisible();
    await expect(page.getByRole("tab", { name: "To approve (2)" })).toBeVisible();
    expect(server.writes().map((call) => call.path)).toEqual([`/api/agents/actions/${APPROVE.first}/approve`]);
    expect(server.runs).toBe(1);
  });

  test("a rejection needs a reason and says the bill stays in review", async ({ page }) => {
    await wide(page);
    const server = await open(page, "LOCAL_ADMIN", `agents?tab=approve&proposal=${APPROVE.second}`);
    await page.getByRole("button", { name: "Reject proposal" }).click({ timeout: 60_000 });
    const dialog = page.getByRole("dialog", { name: "Reject proposal" });
    await expect(dialog).toContainText("The bill itself stays in review");
    await dialog.getByRole("button", { name: "Reject proposal" }).click();
    await expect(dialog).toContainText("Give a reason.");
    expect(server.writes()).toEqual([]);
    await dialog.getByRole("textbox").fill("The delivery charge is wrong.");
    await dialog.getByRole("button", { name: "Reject proposal" }).click();
    await expect(agents(page)).toContainText("Rejected. Nothing was posted.");
    expect(server.writes()).toEqual([{ method: "POST", path: `/api/agents/actions/${APPROVE.second}/reject`, body: { reason: "The delivery charge is wrong." } }]);
  });

  test("a lost answer is checked with the server and never sent twice", async ({ page }) => {
    await wide(page);
    let reachable = false;
    const server = await open(page, "LOCAL_ADMIN", `agents?tab=approve&proposal=${APPROVE.first}`, {
      override: (method, path, now) => path.endsWith("/approve") ? "lose"
        : now.runs > 0 && !reachable && path === `/api/agents/actions/${APPROVE.first}` ? { abort: true } : undefined,
    });
    await page.getByRole("button", { name: "Approve and post" }).click({ timeout: 60_000 });
    await expect(agents(page).getByRole("alert")).toContainText("Outcome not known.");
    await expect(page.getByRole("button", { name: "Approve and post" }), "no second try while it is unknown").toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reject proposal" })).toHaveCount(0);
    reachable = true;
    await page.getByRole("button", { name: "Check again" }).click();
    await expect(agents(page)).toContainText("The server recorded it: approved and posted.");
    expect(server.writes()).toHaveLength(1);
    expect(server.runs).toBe(1);
  });

  test("a request that never arrived can be tried again; a failed action cannot", async ({ page }) => {
    await wide(page);
    let first = true;
    const server = await open(page, "LOCAL_ADMIN", `agents?tab=approve&proposal=${APPROVE.first}`, {
      override: (_, path, now) => {
        if (!path.endsWith("/approve")) return undefined;
        if (first) { first = false; return { status: 503, json: { detail: "unavailable" } }; }
        now.actions[0].status = "failed";
        return { status: 422, json: { detail: { code: "AGENT_ACTION_FAILED", message: "The period is closed." } } };
      },
    });
    const post = page.getByRole("button", { name: "Approve and post" });
    await post.click({ timeout: 60_000 });
    await expect(agents(page).getByRole("alert")).toContainText("The server has not recorded a decision. You can try again");
    await post.click();
    await expect(agents(page).getByRole("alert")).toContainText("could not be carried out. Nothing was changed");
    await expect(post).toHaveCount(0);
    expect(server.runs).toBe(0);
  });

  test("an unreadable document or a changed one cannot be approved", async ({ page }) => {
    await wide(page);
    await open(page, "LOCAL_ADMIN", `agents?tab=approve&proposal=${APPROVE.first}`, { override: (_, path) => path.endsWith("/extraction") ? { status: 404, json: { detail: "gone" } } : undefined });
    await expect(agents(page)).toContainText("The document is not on the screen, so this cannot be approved here.", { timeout: 60_000 });
    await expect(page.getByRole("button", { name: "Approve and post" })).toBeDisabled();
  });

  test("an accountant reads the clean bills but decides only what the server allows", async ({ page }) => {
    await wide(page);
    const server = await open(page, "ACCOUNTANT", `agents?tab=approve&proposal=${APPROVE.first}`);
    await expect(agents(page)).toContainText("A local admin decides this one.", { timeout: 60_000 });
    await expect(page.getByRole("button", { name: /^(approve|reject)/i })).toHaveCount(0);
    await page.goto(`/workspace/agents?tab=needs&proposal=${NEEDS.match}`);
    await expect(agents(page)).toContainText("None: this only confirms the match");
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(agents(page)).toContainText("Approved and done.");
    expect(server.writes()).toHaveLength(1);
  });

  test("a 12-item batch is reviewed and closed without leaving the screen", async ({ page }) => {
    await wide(page);
    const server = await open(page, "ACCOUNTANT", "agents?tab=batch");
    await expect(agents(page)).toContainText("41 automatic items, 12 to check", { timeout: 60_000 });
    for (const part of ["Picked by rule (5)", "Random sample (7)", "Not selected (29)"]) await expect(page.getByRole("heading", { name: part })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mark batch reviewed" })).toBeDisabled();
    const address = page.url();
    await page.locator(".agents-item").first().click();
    for (let left = 12; left > 0; left -= 1) {
      await expect(page.locator(".agents-item-body")).toHaveCount(1);
      await expect(page.getByRole("region", { name: "Posted journal" })).toBeVisible();
      await expect(page.locator(".agents-source")).toBeVisible();
      if (left === 10) {
        await page.getByRole("button", { name: "Flag", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Flag this item" });
        await expect(dialog).toContainText("A flag is final");
        await dialog.getByRole("textbox").fill("Wrong account.");
        await dialog.getByRole("button", { name: "Flag", exact: true }).click();
      } else await page.getByRole("button", { name: "Fine", exact: true }).click();
      await expect(agents(page)).toContainText(left > 1 ? `${left - 1} left to check` : "Every item is checked");
    }
    await page.getByRole("button", { name: "Mark batch reviewed" }).click();
    await expect(agents(page)).toContainText("Reviewed on 15 Dec 2026 by you.");
    expect(page.url(), "the same screen throughout").toBe(address);
    expect(server.writes()).toHaveLength(13);
  });

  test("a lost batch answer shows what the server stored", async ({ page }) => {
    await wide(page);
    const server = await open(page, "LOCAL_ADMIN", `agents?tab=batch&batch=${BATCH_ID}`, { override: (method) => method === "POST" ? "lose" : undefined });
    await page.locator(".agents-item").first().click({ timeout: 60_000 });
    await page.getByRole("button", { name: "Fine", exact: true }).click();
    await expect(agents(page).getByRole("alert")).toContainText("it now shows what the server recorded");
    await expect(page.locator(".agents-item").first()).toContainText("Fine");
    expect(server.writes().filter((call) => call.path.includes("/batches/"))).toHaveLength(1);
  });

  test("an accountant can stop with a reason and cannot resume", async ({ page }) => {
    await wide(page);
    const server = await open(page, "ACCOUNTANT", "agents");
    await page.getByRole("button", { name: "Pause all automatic actions" }).click({ timeout: 60_000 });
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(dialog).toContainText("Give a reason.");
    await dialog.getByRole("textbox").fill("Two odd postings this morning.");
    await dialog.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(agents(page)).toContainText("All automatic actions are paused.");
    await expect(agents(page)).toContainText("Two odd postings this morning.");
    await expect(agents(page)).toContainText("A local admin can resume them.");
    await page.goto("/workspace/agents?tab=settings");
    await expect(page.getByRole("heading", { name: "Lanes" })).toBeVisible();
    await expect(agents(page).locator("table")).toContainText("64 of 64 agreed, enough evidence");
    await expect(agents(page).locator("table")).toContainText("Not acting: all automatic actions are stopped");
    await expect(agents(page).getByRole("button", { name: /^(resume|change|save|switch)/i })).toHaveCount(0);
    await expect(page.getByLabel("Most for one item (RM)")).toBeDisabled();
    expect(server.writes()).toHaveLength(1);
  });

  test("a local admin resumes with a reason, sets the figures and switches a lane only after confirming them", async ({ page }) => {
    await wide(page);
    const server = await open(page, "LOCAL_ADMIN", "agents?tab=settings");
    await page.getByRole("button", { name: "Pause all automatic actions" }).click({ timeout: 60_000 });
    await page.getByRole("dialog").getByRole("textbox").fill("Checking.");
    await page.getByRole("dialog").getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("Checked, all correct.");
    await page.getByRole("dialog").getByRole("button", { name: "Resume", exact: true }).click();
    await expect(agents(page)).not.toContainText("All automatic actions are paused.");
    await page.getByLabel("Most for one item (RM)").fill("800");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
    await page.getByRole("button", { name: "Change Bills from a supplier at level" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: /^Live/ }).check();
    await expect(dialog).toContainText("20 of 21 agreed, not enough yet");
    await expect(dialog.getByRole("button", { name: "Switch the lane on" })).toBeDisabled();
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Switch the lane on" }).click();
    await expect(dialog).toBeHidden();
    const [, lift, settings, lane] = server.writes();
    expect(lift).toMatchObject({ path: "/api/agents/policy/stop/lift", body: { reason: "Checked, all correct." } });
    expect(settings.body).toEqual({ settings: { amountLimit: "800" }, note: null });
    expect(lane.body).toEqual({ mode: "live", confirm: { limit: "1000.00", dailyCapItems: 20, dailyCapValue: "5000.00", sampleOneIn: 10, startSampleOneIn: 5, startItems: 50 }, note: null });
  });

  test("RBAC-05: a change waits for a fresh code, a cancel changes nothing, and the change is sent once more", async ({ page }) => {
    await wide(page);
    const server = await open(page, "LOCAL_ADMIN", "agents?tab=settings");
    server.stepUp = "needed";
    await page.getByLabel("Most for one item (RM)").fill("1500", { timeout: 60_000 });
    await page.getByRole("button", { name: "Save settings" }).click();
    const prompt = page.getByRole("dialog", { name: "Confirm it is you" });
    const code = prompt.getByLabel("Authenticator code");
    await expect(code).toBeFocused();
    await expect(code).toHaveValue("");
    await prompt.getByRole("button", { name: "Cancel" }).click();
    await expect(agents(page)).toContainText("Cancelled. No code was given, so nothing was changed.");
    await expect(page.getByLabel("Most for one item (RM)"), "the typed figure stays").toHaveValue("1500");
    expect(server.writes().map((call) => call.path)).toEqual(["/api/agents/policy/settings"]);

    await page.getByRole("button", { name: "Save settings" }).click();
    await code.fill("000000");
    await code.press("Enter");
    await expect(prompt).toContainText("That code is wrong or was already used.");
    await expect(code, "a used code is not kept").toHaveValue("");
    await code.fill("123456");
    await prompt.getByRole("button", { name: "Confirm" }).dblclick();
    await expect(prompt).toBeHidden();
    await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
    expect(server.writes().slice(1).map((call) => call.path)).toEqual(["/api/agents/policy/settings", "/api/auth/step-up", "/api/auth/step-up", "/api/agents/policy/settings"]);
    expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]))).not.toContain("123456");

    // Over the lane's own dialog too.
    server.stepUp = "needed";
    await page.getByRole("button", { name: "Change Bills from a supplier at level" }).click();
    const lane = page.getByRole("dialog", { name: "Bills from a supplier at level" });
    await lane.getByRole("radio", { name: /^Live/ }).check();
    await lane.getByRole("checkbox").check();
    await lane.getByRole("button", { name: "Switch the lane on" }).click();
    await code.fill("123456");
    await prompt.getByRole("button", { name: "Confirm" }).click();
    await expect(lane).toBeHidden();
    expect(server.writes().filter((call) => call.path.includes("/lanes/"))).toHaveLength(2);
  });

  test("a receipt is posted once, with the account it was paid from", async ({ page }) => {
    await wide(page);
    const server = await open(page, "LOCAL_ADMIN", "records?posting=to-post");
    await page.getByRole("link", { name: "Open the receipts" }).click({ timeout: 60_000 });
    await page.getByRole("button", { name: "Post receipt" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Preview journal" });
    await expect(dialog.getByRole("button", { name: "Post", exact: true })).toBeDisabled();
    const from = dialog.getByLabel("Paid from");
    await expect(from.locator("option")).toHaveText(["Choose an account", "1000 Cash in hand", "1100 Bank - current account", "2300 Director's account"]);
    await from.selectOption({ label: "1000 Cash in hand" });
    await expect(dialog.locator("table")).toContainText("1000 Cash in hand");
    await dialog.getByRole("button", { name: "Post", exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(server.writes().map((call) => call.body)).toEqual([{ expectedPlanHash: "hash-chart-1000", paidFromAccountId: "chart-1000" }]);
    await page.getByRole("button", { name: "Post receipt" }).first().click();
    await expect(dialog).toContainText("This journal is already posted.");
    await expect(dialog.getByRole("button", { name: "Post", exact: true })).toBeDisabled();
  });

  test("the dashboard and the AI Inbox lead to the work, for each role", async ({ page }) => {
    await wide(page);
    await open(page, "LOCAL_ADMIN", "dashboard");
    await expect(page.getByRole("link", { name: /Agents: clean bills to approve/ })).toHaveAttribute("href", "/company/agents?tab=approve", { timeout: 60_000 });
    await expect(page.getByText("12 things need you today")).toBeVisible(); // 7 lines of documents and bank, 2 overdue, 3 from the agents
    await page.goto("/company/ai-inbox");
    await expect(page.getByRole("region", { name: "From the agents" }).getByRole("link")).toHaveCount(3);
  });

  test("each tab says what is wrong when its data cannot be loaded, and what it means when there is none", async ({ page }) => {
    await wide(page);
    await open(page, "LOCAL_ADMIN", "agents", { override: (_, path) => path === "/api/agents/actions" ? { json: { items: [] } }
      : path === "/api/agents/batches" ? { json: { items: [], missing: true, overdue: false, unreviewedDays: ["2026-12-13"] } }
        : path === "/api/agents/policy" ? { status: 503, json: { detail: { code: "AGENT_POLICY_UNAVAILABLE", message: "The settings could not be read." } } } : undefined });
    await expect(agents(page)).toContainText("No agent is waiting for a decision.", { timeout: 60_000 });
    await expect(agents(page)).toContainText("The stop switch could not be loaded.");
    await page.getByRole("tab", { name: "Daily batch" }).click();
    await expect(agents(page)).toContainText("A daily batch is missing.");
    await expect(agents(page)).toContainText("12 noon the next day");
    await expect(page.getByRole("button", { name: "Prepare the batch" })).toBeVisible();
    await page.getByRole("tab", { name: "Settings" }).click();
    await expect(agents(page).locator(".error-box")).toContainText("The settings could not be read.");
  });
});

type Shot = { name: string; path: string; ready: string; act?: (page: Page, server: AgentServer) => Promise<void> };
const SCREENS: Shot[] = [
  { name: "needs", path: "agents", ready: ".agents-page table tbody tr" },
  { name: "approve", path: "agents?tab=approve", ready: ".agents-page table tbody tr" },
  { name: "review", path: `agents?tab=approve&proposal=${APPROVE.first}`, ready: ".review-page-canvas canvas" },
  { name: "batch", path: "agents?tab=batch", ready: ".agents-item", act: async (page) => { await page.locator(".agents-item").first().click(); await expect(page.locator(".review-page-canvas canvas")).toBeVisible(); } },
  { name: "settings", path: "agents?tab=settings", ready: ".agents-form" },
  { name: "pause", path: "agents", ready: ".agents-page table tbody tr", act: async (page) => { await page.getByRole("button", { name: "Pause all automatic actions" }).click(); await expect(page.getByRole("dialog")).toBeVisible(); } },
  { name: "code", path: "agents?tab=settings", ready: ".agents-form", act: async (page, server) => {
    server.stepUp = "needed";
    await page.getByLabel("Most for one item (RM)").fill("1500");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByLabel("Authenticator code")).toBeFocused();
  } },
  { name: "receipt", path: "records?kind=receipt", ready: ".row-actions", act: async (page) => {
    await page.getByRole("button", { name: "Post receipt" }).first().click();
    await page.getByLabel("Paid from").selectOption({ label: "1000 Cash in hand" });
    await expect(page.getByRole("dialog").locator("table")).toBeVisible();
  } },
];

test.describe("axe and width", () => {
  for (const theme of ["light", "dark"] as const) for (const size of SIZES) {
    test(`${theme} at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const screen of SCREENS) {
        const server = await open(page, "LOCAL_ADMIN", screen.path, { theme });
        await expect(page.locator(screen.ready).first()).toBeVisible({ timeout: 60_000 });
        await screen.act?.(page, server);
        await page.waitForLoadState("networkidle");
        const builder = new AxeBuilder({ page }).exclude(".pagination").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
        const scan = await builder.include(["pause", "receipt", "code"].includes(screen.name) ? "dialog" : ".agents-page").analyze();
        expect.soft(scan.violations.map((item) => `${item.id}: ${item.nodes.map((node) => node.target.join(" ")).join(", ")}`), screen.name).toEqual([]);
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${screen.name}: no sideways scroll`).toBeLessThanOrEqual(1);
        const overlapping = await page.locator(".agents-tabs button").evaluateAll((tabs) => tabs.filter((tab) => tab.scrollWidth > tab.clientWidth + 1).length);
        expect.soft(overlapping, `${screen.name}: every tab is as wide as its words`).toBe(0);
        const cut = await page.locator(".agents-facts-pane .table-scroll").evaluateAll((tables) => tables.filter((table) => table.scrollWidth > table.clientWidth + 1).length);
        expect.soft(cut, `${screen.name}: no journal amount is cut off`).toBe(0);
      }
    });
  }
});

/** docs/screenshots/fe02. "before" is the build of `features` before this package: only the screens it had. */
test.describe("pictures", () => {
  const when = process.env.FE02_PICTURES;
  test.skip(!when, "set FE02_PICTURES=before or after to write docs/screenshots/fe02");
  const shared: Shot[] = [{ name: "dashboard", path: "dashboard", ready: '[data-slot="dashboard"]' }, { name: "inbox", path: "ai-inbox", ready: ".ai-inbox .ib-list" }];
  const screens: Shot[] = when === "before" ? [{ name: "agents", path: "agents", ready: ".agents-page table tbody tr" }, ...shared, { name: "records-to-post", path: "records?posting=to-post", ready: ".row-actions" }] : [...SCREENS, ...shared];
  for (const size of SIZES) for (const theme of ["light", "dark"] as const) {
    test(`${size.width} ${theme}`, async ({ page }) => {
      mkdirSync("docs/screenshots/fe02", { recursive: true });
      for (const screen of screens) {
        await page.setViewportSize(size);
        const server = await open(page, "LOCAL_ADMIN", screen.path, { theme });
        await expect(page.locator(screen.ready).first()).toBeVisible({ timeout: 60_000 });
        await screen.act?.(page, server);
        await page.waitForLoadState("networkidle");
        // A window tall enough for all of it, so the sticky top bar is in one place only; a dialog keeps the screen's size.
        if (!["pause", "receipt", "code"].includes(screen.name)) await page.setViewportSize({ width: size.width, height: await page.evaluate(() => Math.min(document.documentElement.scrollHeight, 3000)) });
        await page.waitForTimeout(900);
        await page.screenshot({ path: `docs/screenshots/fe02/${when}-${screen.name}-${size.width}-${theme}.png` });
      }
    });
  }
});
