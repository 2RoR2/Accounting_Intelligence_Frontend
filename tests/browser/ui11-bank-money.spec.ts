/**
 * UI-11: bank reconciliation, money in and out, bank entries and collections. The backend is faked inside the page
 * (ui11-bank-money.fixtures.ts); run with `npx playwright test -c tests/browser/ui11-bank-money.config.ts`.
 */
import { test, expect, type Page } from "@playwright/test";
import { USERS } from "./ui-baseline.fixtures";
import { reply } from "./ui11-bank-money.fixtures";

test.skip(!process.env.UI11_OWN_CONFIG, "run with: npx playwright test -c tests/browser/ui11-bank-money.config.ts");

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };
const SCREENS = [
  { name: "reconciliation", url: "/workspace/reconciliation", ready: ".bank-transaction-row" },
  { name: "money-in", url: "/workspace/money-in", ready: "table tbody tr td" },
  { name: "money-out", url: "/workspace/money-out", ready: "table tbody tr td" },
  { name: "bank-entries", url: "/workspace/bank-entries", ready: "table tbody tr td" },
  { name: "collections", url: "/workspace/collections", ready: ".col-row" },
];

async function open(page: Page, url: string, ready: string, { theme = "light", mixed = false } = {}) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.clock.setFixedTime(new Date("2026-12-15T01:30:00Z"));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request(), target = new URL(request.url()), path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS.ACCOUNTANT });
    const body = reply({ method: request.method(), path, query: target.searchParams, body: null, role: "ACCOUNTANT" }, mixed);
    return route.fulfill({ json: body ?? [] });
  });
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 60_000 });
  return problems;
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const spread = (values: number[]) => Math.max(...values) - Math.min(...values);

/** Opens the review of the one line with an amount alert (also used on the old screen). */
async function flaggedReview(page: Page) {
  await page.locator("select").filter({ has: page.locator('option[value="anomaly"]') }).selectOption("anomaly");
  await page.locator("tbody").getByRole("button", { name: "Review" }).first().click();
}

test("every amount ends on one right edge, across statuses, signs and currencies", async ({ page }, info) => {
  await page.setViewportSize(DESKTOP);
  const problems = await open(page, "/workspace/reconciliation", ".bank-transaction-row", { mixed: true });
  const amounts = page.locator(".bank-lines .bank-amount");
  const edges = await amounts.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right));
  const texts = await amounts.allInnerTexts();
  expect(edges.length).toBeGreaterThan(20);
  expect(texts.some((text) => text.includes("USD"))).toBe(true);
  expect(await page.locator(".bank-lines .bank-amount.in").count()).toBeGreaterThan(0);
  expect(await page.locator(".bank-lines .bank-amount.out").count()).toBeGreaterThan(0);
  info.annotations.push({ type: "measure", description: `${edges.length} amounts, right edges differ by ${spread(edges)} px` });
  console.log(`right edge spread: ${spread(edges)} px over ${edges.length} amounts`);
  expect(spread(edges)).toBeLessThanOrEqual(0.5);
  expect(problems).toEqual([]);
});

test("the header and 22 bank lines take under 1,000 px", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page, "/workspace/reconciliation", ".bank-transaction-row");
  const header = (await page.locator(".bank-lines thead tr").boundingBox())!;
  const rows = page.locator(".bank-lines tbody tr:visible");
  expect(await rows.count()).toBeGreaterThanOrEqual(22);
  const last = (await rows.nth(21).boundingBox())!;
  const height = last.y + last.height - header.y;
  console.log(`header plus 22 rows: ${height} px`);
  expect(height).toBeLessThan(1000);
});

for (const width of [851, 1024, 1100, 1280, 1366, 1440]) {
  test(`date, description, amount and status show without sideways scrolling at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "/workspace/reconciliation", ".bank-transaction-row", { mixed: true });
    const rows = await page.locator(".bank-lines tbody tr").evaluateAll((items) => items.map((row) => {
      const area = row.closest("table")!.parentElement!;
      const box = area.getBoundingClientRect();
      const cells = [...row.querySelectorAll("td")].map((cell) => cell.getBoundingClientRect());
      return { cells: cells.length, scroll: area.scrollWidth - area.clientWidth, past: cells[cells.length - 1].right - box.right, description: cells[1]?.width ?? 0 };
    }));
    expect(rows.length).toBeGreaterThan(20);
    for (const row of rows) {
      expect(row.cells).toBe(4);
      expect(row.scroll).toBeLessThanOrEqual(0);
      expect(row.past).toBeLessThanOrEqual(0.5);
      expect(row.description).toBeGreaterThanOrEqual(120);
    }
  });
}

test("a filter that hides the selected line also clears the selection", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page, "/workspace/reconciliation", ".bank-transaction-row");
  const out = page.locator(".bank-lines tbody tr").filter({ has: page.locator(".bank-amount.out") }).first().locator(".bank-transaction-row");
  await out.focus();
  await page.keyboard.press("Enter");
  await expect(out).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Open review" })).toBeVisible();
  await page.locator(".bank-transaction-filters button", { hasText: "Money In" }).click();
  await expect(page.locator('.bank-transaction-row[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open review" })).toHaveCount(0);
  await page.locator(".bank-transaction-filters button", { hasText: "All" }).click();
  await expect(page.locator('.bank-transaction-row[aria-pressed="true"]')).toHaveCount(0);
});

test("money out: one summary line per currency, seven columns, and the amount chart in the review", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const problems = await open(page, "/workspace/money-out", "table.money-summary-table", { mixed: true });
  await expect(page.locator(".money-summary-table tbody th")).toHaveText(["MYR", "USD"]);
  await expect(page.locator(".money-lines thead th")).toHaveCount(7);
  const right = await page.locator(".money-lines tbody td:nth-child(3) strong").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right));
  expect(spread(right)).toBeLessThanOrEqual(0.5);
  await flaggedReview(page);
  const chart = page.locator(".bank-anomaly-chart");
  await expect(chart.locator(".bank-anomaly-bars > div")).toHaveCount(3);
  await expect(chart).toContainText("it does not prove fraud");
  await chart.getByRole("button", { name: "Show as table" }).click();
  await expect(chart.getByRole("table")).toContainText("Review threshold");
  expect(problems).toEqual([]);
});

for (const screen of SCREENS) {
  for (const theme of ["light", "dark"]) {
    test(`${screen.name} fits a 375 px phone, ${theme}`, async ({ page }) => {
      await page.setViewportSize(PHONE);
      const problems = await open(page, screen.url, screen.ready, { theme });
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      if (screen.name === "bank-entries") {
        const view = (await page.getByRole("link", { name: "View" }).first().boundingBox())!;
        expect(view.x + view.width).toBeLessThanOrEqual(PHONE.width);
      }
      expect(problems).toEqual([]);
    });
  }
}

// The pictures for the pull request. Also run against a build of the old code, so it uses no new class names.
test("pictures", async ({ page }) => {
  const folder = process.env.UI11_SHOTS;
  test.skip(!folder, "set UI11_SHOTS to a folder");
  test.setTimeout(600_000);
  for (const [size, viewport] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
    await page.setViewportSize(viewport);
    for (const theme of ["light", "dark"]) {
      for (const screen of SCREENS) {
        if (screen.name === "money-in") continue;
        const fresh = await page.context().newPage();
        await fresh.setViewportSize(viewport);
        await open(fresh, screen.url, screen.ready, { theme });
        await fresh.waitForTimeout(800);
        await fresh.screenshot({ path: `${folder}/${screen.name}-${size}-${theme}.png`, animations: "disabled" });
        if (screen.name === "money-out") {
          await flaggedReview(fresh);
          const chart = fresh.locator(".bank-anomaly-chart");
          await expect(chart).toBeVisible();
          await chart.screenshot({ path: `${folder}/chart-${size}-${theme}.png`, animations: "disabled" });
        }
        await fresh.close();
      }
    }
  }
});
