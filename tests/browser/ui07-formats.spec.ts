/**
 * UI-07: the package's measure. "A scan of the 16 screens finds no 'MYR' before a figure and no ISO date outside an
 * input." The 16 screens are UI-01's reference screens (ui-baseline.spec.ts), on the same synthetic fake backend and
 * the same fixed clock, read at 1440 and 375 pixels wide. The text read is what the page shows and what a screen
 * reader hears (text nodes plus `aria-label` and `title`); the value of an input, a select or a textarea is left
 * out, since an input may hold an ISO date.
 *
 *   npx playwright test -c tests/browser/ui07-formats.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fakeBackend } from "./ui06-fake-backend";
import type { Role } from "./ui-baseline.fixtures";

test.skip(!process.env.UI07_OWN_CONFIG, "run with: npx playwright test -c tests/browser/ui07-formats.config.ts");

/** The same 16 screens as ui-baseline.spec.ts (plan 7.1), copied so that spec stays as it is. */
const SCREENS: { name: string; url: string; role: Role | null }[] = [
  { name: "public-landing", url: "/", role: null },
  { name: "public-sign-in", url: "/login", role: null },
  { name: "acc-dashboard", url: "/workspace/dashboard", role: "ACCOUNTANT" },
  { name: "acc-documents", url: "/workspace/documents", role: "ACCOUNTANT" },
  { name: "acc-document-review", url: "/workspace/documents/33333333-3333-4333-8333-333333333301", role: "ACCOUNTANT" },
  { name: "acc-ai-inbox", url: "/workspace/ai-inbox", role: "ACCOUNTANT" },
  { name: "acc-quotation-form", url: "/workspace/sales/new?type=quotation", role: "ACCOUNTANT" },
  { name: "acc-reconciliation", url: "/workspace/reconciliation", role: "ACCOUNTANT" },
  { name: "acc-records", url: "/workspace/records", role: "ACCOUNTANT" },
  { name: "acc-insights", url: "/workspace/insights", role: "ACCOUNTANT" },
  { name: "admin-today", url: "/company/today", role: "LOCAL_ADMIN" },
  { name: "admin-approvals", url: "/company/approvals", role: "LOCAL_ADMIN" },
  { name: "admin-users", url: "/company/users", role: "LOCAL_ADMIN" },
  { name: "admin-settings", url: "/company/settings", role: "LOCAL_ADMIN" },
  { name: "super-dashboard", url: "/admin/dashboard", role: "SUPER_ADMIN" },
  { name: "super-companies", url: "/admin/tenants", role: "SUPER_ADMIN" },
];

/** "MYR" right before a figure: "MYR 1,850.00", "MYR1,850", "-MYR 5", "MYR (5.00)". */
const MYR_FIGURE = /\bMYR\s?[-(−]?\d/;
/** An ISO date or year-month standing alone: "2026-11-24", "2026-11". Not part of a reference such as PO-2026-0311. */
const ISO_DATE = /(?<![\w-])\d{4}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?(?![\w-])/;

/** Every piece of text on the page outside an input, a select and a textarea, with where it was found. */
async function texts(page: Page): Promise<{ where: string; text: string }[]> {
  return page.evaluate(() => {
    const out: { where: string; text: string }[] = [];
    const skip = (element: Element | null) => Boolean(element?.closest("input, select, textarea, script, style, noscript, template"));
    const describe = (element: Element) => {
      const parts: string[] = [];
      for (let node: Element | null = element; node && parts.length < 3; node = node.parentElement) {
        parts.unshift(node.tagName.toLowerCase() + (node.className && typeof node.className === "string" ? "." + node.className.trim().split(/\s+/)[0] : ""));
      }
      return parts.join(" > ");
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const value = node.textContent?.replace(/\s+/g, " ").trim();
      if (!value || !parent || skip(parent)) continue;
      out.push({ where: describe(parent), text: value });
    }
    for (const element of document.querySelectorAll("[aria-label], [title]")) {
      if (skip(element)) continue;
      for (const name of ["aria-label", "title"]) {
        const value = element.getAttribute(name);
        if (value) out.push({ where: `${describe(element)} [${name}]`, text: value });
      }
    }
    return out;
  });
}

for (const width of [1440, 375]) {
  for (const screen of SCREENS) {
    test(`${screen.name} at ${width}: no "MYR" before a figure and no ISO date outside an input`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      await fakeBackend(page, screen.role, true);
      await page.goto(screen.url);
      await expect(page.locator("main").first()).toBeVisible({ timeout: 60_000 });
      await page.waitForLoadState("networkidle");
      // The landing page's opening scene and the dashboard's counter settle within 1.5 s.
      await page.waitForTimeout(1_500);
      const found = (await texts(page))
        .filter(({ text }) => MYR_FIGURE.test(text) || ISO_DATE.test(text))
        .map(({ where, text }) => `${where}: ${text.slice(0, 120)}`);
      expect([...new Set(found)], `${screen.name} at ${width}`).toEqual([]);
    });
  }
}
