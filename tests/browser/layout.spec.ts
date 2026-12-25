/**
 * Every signed-in page on a REAL local backend: it opens, nothing it asks for is refused, and it fits a phone. The other
 * browser tests answer the API themselves, so they cannot see a page ask for something its role may not read.
 *
 * Run with: npm run test:screens (real-backend.config.ts has the set-up).
 */
import { test, expect, type Page } from "@playwright/test";
import { WORKSPACE_PAGES } from "../../src/lib/constants/routes";
import { needsRealBackend, signedIn, state, type Person } from "./real-backend";

needsRealBackend();

/** Super Admin pages that show one company's data: they ask for nothing until a support session names the company. */
const COMPANY_PAGES = ["processing", "performance", "audit", "records"];
const NEEDED = "Support session needed";
/** Company work on the Users page. The backend has none for a Super Admin. */
const PANELS = ["Saved filters", "Document tags", "Workload assignments"];

const AREAS: [Person, string][] = [["admin", "company"], ["accountant", "workspace"], ["platform", "admin"]];
for (const [person, area] of AREAS) {
  test(`every ${area} page opens and fits a phone`, async ({ browser }) => {
    const { page, problems, refused } = await signedIn(browser, person);
    for (const name of WORKSPACE_PAGES[area]!) await test.step(name, async () => {
      refused.length = 0;
      await page.goto(`/${area}/${name}`);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(page.locator("main").getByRole("heading").first()).toBeVisible();
      if (person === "platform") await expect(page.getByRole("heading", { name: NEEDED })).toHaveCount(COMPANY_PAGES.includes(name) ? 1 : 0);
      expect.soft(refused, `what the backend refused on /${area}/${name}`).toEqual([]);
      await page.setViewportSize({ width: 375, height: 812 });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `/${area}/${name} scrolls sideways at 375 pixels`).toBeLessThanOrEqual(0);
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    expect(problems, "errors thrown by the pages").toEqual([]);
  });
}

test("the landing page opens for a visitor", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "A general look across the workspace." })).toBeVisible();
});

/** The company's name as the platform lists it. */
const companyName = (page: Page, id: string) => page.evaluate(async (wanted) =>
  ((await (await fetch("/api/tenants")).json()) as { id: string; name: string }[]).find((company) => company.id === wanted)!.name, id);

/** What a page read of a company, by the path it asked: which session it named, and whose rows came back. */
type Read = { path: string; session?: string; companies: string[] };
async function openSession(page: Page, company: string) {
  const dialog = page.getByRole("dialog", { name: "Open a support session" });
  await dialog.getByLabel("Company").selectOption({ label: company });
  await dialog.getByLabel("Reason").fill("SAMPLE: a supplier total looks wrong");
  await dialog.getByRole("button", { name: "Open session" }).click();
  await expect(page.getByRole("region", { name: "Support session" })).toContainText(company);
}

test("inside a support session Processing, Performance and Audit show that company only, and nothing after it", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, problems, refused } = await signedIn(browser, "platform");
  const reads: Read[] = [], sessions: string[] = [];
  page.on("response", async (response) => {
    const { pathname: path } = new URL(response.url());
    if (path === "/api/support-sessions" && response.ok()) sessions.push(((await response.json()) as { id: string }).id);
    if (!/^\/api\/(audit|ai-audit|documents|processing\/(jobs|metrics|trends))$/.test(path)) return;
    const read: Read = { path, session: response.request().headers()["x-support-session"], companies: [] };
    reads.push(read);
    const body: unknown = await response.json().catch(() => null); // a page left before its answer came
    if (Array.isArray(body)) read.companies = [...new Set(body.flatMap((row: { tenantId?: string }) => row.tenantId ?? []))];
  });
  const main = page.locator("main");
  const menu = (name: string) => page.locator(`.sidebar a[href="/admin/${name}"]`).click();
  // The page's own clock, so that a session's fifteen minutes can pass at once.
  await page.clock.install();
  await page.goto("/admin/processing");
  await expect(page.getByRole("heading", { name: NEEDED })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Open a support session" })).toContainText("This screen shows one company's data, so it needs a support session.");
  expect(reads, "nothing is asked for before a session is open").toEqual([]);

  const first = await companyName(page, state().tenantId);
  await openSession(page, first);
  await expect(main).toContainText(`${first}: job health and processing metadata.`);
  await expect(main).not.toContainText("undefined");
  await expect(main.locator(".stat-card", { hasText: "Completed" })).toContainText("1"); // the emailed bill was read
  await expect(main).not.toContainText(/simulated|queue status/i); // nothing checks either
  const view = main.getByRole("button", { name: "View" }), id = main.locator("td strong[title]");
  const jobId = (await id.getAttribute("title"))!;
  await expect(id).toHaveText(jobId.slice(0, 8));
  const region = main.getByRole("region").filter({ has: page.getByRole("button", { name: "View" }) });
  expect(await region.evaluate((box) => box.scrollWidth - box.clientWidth), "every column fits at 1440 pixels").toBeLessThanOrEqual(0);
  // An answer that fails is said, not passed over; "Try again" asks once more.
  const fails = (path: string) => page.route(path, (route) => route.fulfill({ status: 503, json: { detail: "SAMPLE: not available now." } }));
  const says = (title: string | RegExp) => main.locator(".panel", { has: page.getByRole("heading", { name: title }) });
  await fails("**/api/processing/jobs/*");
  await view.click();
  await expect(says(`Job ${jobId}`).getByRole("alert")).toBeVisible();
  await fails("**/api/processing/workers");
  await main.getByRole("button", { name: "Worker status" }).click();
  await expect(says("Background workers").getByRole("alert")).toBeVisible();
  await page.unrouteAll();
  refused.length = 0;
  await view.click();
  await expect(says(`Job ${jobId}`)).toContainText("Attempts");
  await main.getByRole("button", { name: "Worker status" }).click();
  await expect(says("Background workers").getByRole("table")).toBeVisible();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await menu("performance");
  await expect(page.getByRole("heading", { name: `How ${first} is doing` })).toBeVisible();
  await menu("audit");
  await expect(main).toContainText(`${first}: decisions, corrections`);
  await expect(main).toContainText("PRIVILEGED FINANCIAL READ"); // this visit is in the company's own log
  await page.waitForLoadState("networkidle");
  expect(new Set(reads.map((read) => read.path)).size, "every kind of company data was read").toBe(6);
  expect(reads.filter((read) => read.session !== sessions[0]), "each read names the open session").toEqual([]);
  expect([...new Set(reads.flatMap((read) => read.companies))]).toEqual([state().tenantId]);

  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByRole("heading", { name: NEEDED })).toBeVisible();
  await expect(main).not.toContainText("PRIVILEGED FINANCIAL READ");
  await expect(main).not.toContainText(first);

  const before = reads.length, other = "SAMPLE Other Company";
  await page.getByRole("button", { name: "Open support session" }).click();
  await openSession(page, other);
  await expect(main).toContainText(`${other}: decisions, corrections`);
  await expect(main).toContainText("PRIVILEGED FINANCIAL READ");
  await page.waitForLoadState("networkidle");
  expect(reads.slice(before).filter((read) => read.session !== sessions[1])).toEqual([]);
  expect(reads.slice(before).flatMap((read) => read.companies)).not.toContain(state().tenantId);
  await expect(main).not.toContainText(first);

  const asked = reads.length;
  await page.clock.fastForward("15:01");
  await expect(page.getByRole("heading", { name: NEEDED })).toBeVisible();
  await expect(main).not.toContainText("PRIVILEGED FINANCIAL READ");
  await expect(page.getByRole("dialog", { name: "Open a support session" })).toContainText("Your support session ended.");
  expect(reads.length, "nothing is asked for once the session is over").toBe(asked);
  expect(refused).toEqual([]);
  expect(problems).toEqual([]);
});

test("a Super Admin's bell and Dashboard say nothing of what they did not read", async ({ browser }) => {
  const { page, refused } = await signedIn(browser, "platform");
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.goto("/admin/dashboard");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Open notifications" }).click();
  const bell = page.getByRole("dialog", { name: "Notifications" });
  await expect(bell).toBeVisible();
  await expect(bell).not.toContainText(/no new|nothing new/i);
  await expect(page.locator("main")).not.toContainText(/could not be loaded|Not available|Documents processed/);
  expect(asked.filter((path) => /^\/api\/(audit|ai-audit|documents|exceptions|processing\/.*)$/.test(path))).toEqual([]);
  expect(refused).toEqual([]);
});

test("Users: the list only outside a support session, the dates inside one, and no panel that has no data", async ({ browser }) => {
  const { page, problems, refused } = await signedIn(browser, "platform");
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  const main = page.locator("main");
  const dates = ["Invited by", "Invitation date", "Last login"];
  const headers = async (shown: boolean) => {
    await expect(main.getByRole("columnheader", { name: "Company email" })).toBeVisible();
    for (const name of dates) await expect(main.getByRole("columnheader", { name })).toHaveCount(shown ? 1 : 0);
    await expect(main.getByText("Invitation and sign-in dates are shown")).toHaveCount(shown ? 0 : 1);
    for (const name of PANELS) await expect(main.getByText(name, { exact: true })).toHaveCount(0);
  };

  await page.goto("/admin/users");
  await headers(false);
  await expect(main).toContainText("on a company’s page, inside a support session.");
  // An account with no company, the Super Admin's own.
  await main.getByPlaceholder("Search name or company email…").fill("SAMPLE Platform Admin");
  const own = main.getByRole("row", { name: /SAMPLE Platform Admin/ });
  await expect(own).toContainText("SUPER ADMIN");
  await expect(own).toContainText("ACTIVE");
  await expect(own).not.toContainText(/—|Never|undefined|null/);
  await own.getByRole("button", { name: "View" }).click();
  const view = page.getByRole("dialog", { name: "SAMPLE Platform Admin" });
  await expect(view).toContainText("Company email");
  await expect(view).not.toContainText("Invited");
  await view.getByRole("button", { name: "Close dialog" }).click();

  await page.goto(`/admin/tenants/${state().tenantId}`);
  await page.getByRole("button", { name: "Users", exact: true }).click();
  await headers(false);
  await page.getByRole("button", { name: "Open support session" }).click();
  const dialog = page.getByRole("dialog", { name: "Open a support session" });
  await dialog.getByLabel("Reason").fill("SAMPLE: an invitation did not arrive");
  await dialog.getByRole("button", { name: "Open session" }).click();
  await headers(true);
  await page.getByRole("button", { name: "End session", exact: true }).click();
  await headers(false);
  expect(asked.filter((path) => /workload|tags|filters/.test(path))).toEqual([]);
  expect(refused).toEqual([]);
  expect(problems).toEqual([]);
});

test("a company admin's Users page keeps every column and panel", async ({ browser }) => {
  const { page, refused } = await signedIn(browser, "admin");
  await page.goto("/company/users");
  for (const name of ["Invited by", "Invitation date", "Last login"]) await expect(page.getByRole("columnheader", { name })).toBeVisible();
  for (const name of PANELS) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText("Invitation and sign-in dates are shown")).toHaveCount(0);
  expect(refused).toEqual([]);
});

test("a Super Admin reads one record inside a support session", async ({ browser }) => {
  const { page, problems } = await signedIn(browser, "platform");
  await page.goto(`/admin/records/${state().tenantId}`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("SAMPLE: a supplier total looks wrong");
  await dialog.getByRole("button", { name: "Open session" }).click();
  await page.getByRole("button", { name: "Support View" }).first().click();
  await dialog.getByLabel("Support reason").fill("SAMPLE: a supplier total looks wrong");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("READ-ONLY SUPPORT VIEW", { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("a wrong total is saved as the reader's own change and stays out of the records", async ({ browser }) => {
  const { page, problems } = await signedIn(browser, "accountant");
  await page.goto(`/workspace/documents/${state().documentId}`);
  const total = page.getByLabel("Total", { exact: true });
  await expect(total).toHaveValue(/^RM\s757\.71$/);
  // Not fill(): the box swaps "RM 757.71" for "757.71" on focus, which drops the selection (docs/specs/FIXES-18F2.md).
  await total.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("75.77");
  await page.getByRole("button", { name: /Save, check and submit|Save and check again/ }).click();
  await expect(page.getByText("Changed by you", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Saved record" }).click();
  await expect(page.getByText("Not saved to records yet", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(problems).toEqual([]);
});

test("another company's accountant cannot find or open the document", async ({ browser }) => {
  const { page, refused } = await signedIn(browser, "outsider");
  await page.goto("/workspace/documents");
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("MP-04151");
  await page.goto(`/workspace/documents/${state().documentId}`);
  await expect(page.locator("main")).toContainText(/not found/i);
  expect(refused).toContain(`404 /api/documents/${state().documentId}`);
});

test("a bill whose bank account has nothing to be compared with says so, in the server's words", async ({ browser }) => {
  const { page, problems, refused } = await signedIn(browser, "accountant");
  const line = page.getByRole("region", { name: "Bank account not compared" });
  await page.goto(`/workspace/documents/${state().documentId}`);
  const supplier = page.getByLabel("Supplier", { exact: true });
  const before = await supplier.inputValue();
  await page.waitForLoadState("networkidle");
  await expect(line, "this supplier's account is on record").toHaveCount(0);
  const rename = async (name: string) => {
    await supplier.fill(name);
    const saved = page.waitForResponse((answer) => answer.request().method() === "PATCH" && answer.url().includes("/extraction/"));
    await page.getByRole("button", { name: "Save Supplier", exact: true }).click();
    expect((await saved).status()).toBe(200);
  };
  await rename("SAMPLE New Supplier Sdn Bhd");
  await expect(line).toBeVisible();
  const said = await page.evaluate(async (id) => ((await (await fetch(`/api/agents/payee/documents/${id}`)).json()) as { notice: { text: string } }).notice.text, state().documentId);
  await expect(line.getByText(said, { exact: true })).toBeVisible();
  await rename(before);
  await expect(line).toHaveCount(0);
  // The set-up leaves the AI features off, and they refuse their own calls; the line does not need them.
  expect([refused.filter((call) => call.includes("/payee/")), problems]).toEqual([[], []]);
});
