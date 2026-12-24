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
  expect(reads, "nothing is asked for before a session is open").toEqual([]);

  const first = await companyName(page, state().tenantId);
  await openSession(page, first);
  await expect(main).toContainText(`${first}: job health and processing metadata.`);
  await expect(main).not.toContainText("undefined");
  await expect(main.locator(".stat-card", { hasText: "Completed" })).toContainText("1"); // the emailed bill was read
  await main.getByRole("button", { name: "View" }).click();
  await expect(main.getByRole("heading", { name: /^Job / })).toBeVisible();
  await main.getByRole("button", { name: "Worker status" }).click();
  await expect(main.getByRole("heading", { name: "Background workers" })).toBeVisible();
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
