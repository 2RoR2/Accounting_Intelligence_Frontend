/**
 * Every signed-in page on a REAL local backend: it opens, nothing it asks for is refused, and it fits a phone. The other
 * browser tests answer the API themselves, so they cannot see a page ask for something its role may not read.
 *
 * Run with: npm run test:screens (real-backend.config.ts has the set-up).
 */
import { test, expect } from "@playwright/test";
import { WORKSPACE_PAGES } from "../../src/lib/constants/routes";
import { needsRealBackend, signedIn, state, type Person } from "./real-backend";

needsRealBackend();

/**
 * What the backend refuses a Super Admin outside a support session, page by page (docs/specs/FIXES-18F2.md). The list is
 * exact, so it fails both when a page breaks and when one is repaired: take a repaired page off it.
 */
const REFUSED: Record<string, string[]> = {
  dashboard: ["/api/documents", "/api/exceptions", "/api/processing/metrics", "/api/processing/trends", "/api/users"],
  tenants: ["/api/users"],
  users: ["/api/users"],
  processing: ["/api/processing/jobs"],
  performance: ["/api/processing/metrics"],
  audit: ["/api/ai-audit", "/api/audit"],
  records: ["/api/documents"], // meant: the page explains it and offers a support session
};
const BELL = "403 /api/audit"; // asked by the notification bell on every Super Admin page

const AREAS: [Person, string][] = [["admin", "company"], ["accountant", "workspace"], ["platform", "admin"]];
for (const [person, area] of AREAS) {
  test(`every ${area} page opens and fits a phone`, async ({ browser }) => {
    const { page, problems, refused } = await signedIn(browser, person);
    for (const name of WORKSPACE_PAGES[area]!) await test.step(name, async () => {
      refused.length = 0;
      await page.goto(`/${area}/${name}`);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      const known = person === "platform" ? REFUSED[name] ?? [] : [];
      if (!known.length) await expect(page.locator("main").getByRole("heading").first()).toBeVisible();
      const found = new Set(refused.filter((call) => !(person === "platform" && call === BELL && !known.includes("/api/audit"))));
      expect.soft([...found].sort(), `what the backend refused on /${area}/${name}`).toEqual(known.map((path) => `403 ${path}`).sort());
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
