/**
 * FE-07: the thirteen-week forecast on the real Insights page of a production build. The backend is faked inside the
 * page (ui-baseline.fixtures.ts, insights-mock.ts): synthetic data only. Bank and cash is RM 52,480.35 on 15 December
 * 2026. The expected figures below are worked out by hand from the made-up items, not by the code under test.
 *
 *   npx playwright test -c tests/browser/fe07-forecast.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { mockForecast } from "../../src/features/common/insights/insights-mock";
import { answer, USERS } from "./ui-baseline.fixtures";

test.skip(!process.env.FE07_OWN_CONFIG, "runs through tests/browser/fe07-forecast.config.ts");

const SIZES = [{ width: 1440, height: 1000 }, { width: 375, height: 812 }];
const THEMES = ["light", "dark"] as const;
const FORECAST = () => mockForecast("2026-12-15", 5248035);
type Forecast = ReturnType<typeof FORECAST>;
type Options = { theme?: (typeof THEMES)[number]; role?: "ACCOUNTANT" | "LOCAL_ADMIN"; forecast?: () => Promise<unknown> | unknown };

async function open(page: Page, { theme = "light", role = "ACCOUNTANT", forecast = FORECAST }: Options = {}) {
  const requests: string[] = [];
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && !/favicon|status of 503/.test(message.text()) && problems.push(message.text()));
  await page.clock.setFixedTime(new Date("2026-12-15T01:30:00Z"));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    requests.push(`${request.method()} ${path}${url.search}`);
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[role] });
    if (path === "/api/agents/forecast") {
      const reply = await forecast();
      return reply === null ? route.fulfill({ status: 503, json: { detail: "The forecast is not available." } }) : route.fulfill({ json: reply });
    }
    const reply = answer({ method: request.method(), path, query: url.searchParams, body: null, role });
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto(role === "ACCOUNTANT" ? "/workspace/insights" : "/company/insights");
  await expect(page.getByRole("heading", { name: "Cash forecast", exact: true })).toBeVisible({ timeout: 45_000 });
  return { requests, problems };
}

const panel = (page: Page) => page.locator(".ins-panel").filter({ has: page.getByRole("heading", { name: "Cash forecast", exact: true }) });
const chart = (page: Page) => panel(page).getByRole("application");
const strip = (page: Page) => panel(page).locator('[data-slot="chart-readout"]');
const minimum = (page: Page) => panel(page).getByLabel("Minimum cash (RM)");
const list = (page: Page, name: string) => panel(page).getByRole("list", { name, exact: true });
const week = (page: Page) => panel(page).getByLabel("Week", { exact: true });
const plain = (text: string) => text.replace(/\s+/g, " ").trim();
async function drawn(page: Page) {
  await expect(chart(page).locator(".recharts-line-curve")).toBeVisible();
  await page.waitForTimeout(600); // the marks draw in once
}
/** The closing balance of every week, from the table behind "Show as table". */
async function closings(page: Page) {
  const button = panel(page).getByRole("button", { name: "Show as table" });
  await button.click();
  const rows = await panel(page).locator("tbody tr").evaluateAll((all) => all.map((row) => row.children[3].textContent!.replace(/\s/g, " ")));
  await button.click();
  return rows;
}
const RECORDED = [
  "RM 59,459.85", "RM 49,310.35", "RM 36,570.10", "RM 40,470.10", "RM 40,770.10", "RM 40,770.10", "RM 40,770.10", "RM 43,420.10", "RM 39,440.10",
  "RM 44,640.10", "RM 44,640.10", "RM 44,640.10", "RM 44,640.10",
];

test("the warning is on the right week: the first that closes under the minimum", async ({ page }) => {
  const { problems } = await open(page);
  await drawn(page);
  await expect(panel(page)).toContainText("A projection, not a prediction");
  await expect(chart(page).locator(".chart-marker, .chart-limit, .chart-band")).toHaveCount(0);
  await expect(week(page)).toHaveValue("0");
  await expect(chart(page).locator(".recharts-bar")).toHaveCount(2);
  await expect(chart(page).locator(".chart-dot")).toHaveCount(13);

  await minimum(page).fill("40,000");
  await expect(chart(page).locator(".chart-limit")).toHaveCount(1);
  await expect(chart(page).locator(".chart-marker")).toHaveCount(1);
  await expect(panel(page)).toContainText(/Week 3 closes at RM\s36,570\.10, which is RM\s3,429\.90 under your minimum\./);
  await expect(panel(page)).toContainText("It first closes under your minimum in the week of 29 Dec 2026.");
  // The marker stands over the third column, and the list follows it.
  const [mark, column] = await Promise.all([chart(page).locator(".chart-marker").boundingBox(), chart(page).locator(".chart-pick").nth(2).boundingBox()]);
  expect(Math.abs(mark!.x + mark!.width / 2 - (column!.x + column!.width / 2))).toBeLessThan(1.5);
  await expect(week(page)).toHaveValue("2");
  await expect(list(page, "Money out").getByRole("listitem")).toHaveText([/Sampel Supplies Sdn Bhd.*PB-0142 · due 02 Jan 2027/]);

  // Strictly under: a week that closes on the minimum exactly is not a warning.
  await minimum(page).fill("36570.10");
  await expect(chart(page).locator(".chart-marker")).toHaveCount(0);
  await expect(panel(page)).toContainText("No week closes under your minimum.");
  await minimum(page).fill("36570.11");
  await expect(panel(page)).toContainText(/RM\s0\.01 under your minimum/);
  expect(problems).toEqual([]);
});

test("leaving one invoice out moves the balance by that invoice's amount, and nothing is saved or sent", async ({ page }) => {
  const { requests } = await open(page);
  await drawn(page);
  expect(await closings(page)).toEqual(RECORDED);
  const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, document.cookie]));
  const [before, sent] = [await stored(), requests.length];

  const invoice = list(page, "Money in").getByRole("listitem").filter({ hasText: "INV-0042" });
  await expect(invoice).toContainText(/RM\s8,450\.00/);
  await invoice.getByRole("button", { name: /^Leave out INV-0042/ }).click();
  await expect(invoice.getByRole("button", { name: /^Put back INV-0042/ })).toBeFocused();
  // RM 8,450.00 less in its own week and in every week after it.
  expect(await closings(page)).toEqual([
    "RM 51,009.85", "RM 40,860.35", "RM 28,120.10", "RM 32,020.10", "RM 32,320.10", "RM 32,320.10", "RM 32,320.10", "RM 34,970.10", "RM 30,990.10",
    "RM 36,190.10", "RM 36,190.10", "RM 36,190.10", "RM 36,190.10",
  ]);
  expect(plain(await strip(page).innerText())).toContain("Closing balance RM 51,009.85 Without your changes RM 59,459.85");
  await expect(panel(page).getByRole("heading", { name: /^Money in · 1 invoice · RM\s3,150\.00$/ })).toBeVisible();
  await expect(panel(page)).toContainText("Only on this screen. Nothing is saved.");

  await minimum(page).fill("30000");
  expect(await stored()).toBe(before);
  expect(requests.slice(sent).filter((line) => !line.startsWith("GET ") || line.includes("forecast"))).toEqual([]);
  await panel(page).getByRole("button", { name: "Reset" }).click();
  expect(await closings(page)).toEqual(RECORDED);
  await page.reload();
  await drawn(page);
  await expect(minimum(page)).toHaveValue("");
  await expect(panel(page).getByRole("button", { name: "Reset" })).toHaveCount(0);
});

test("a customer 30 days late and a supplier 14 days later: two changes, each taken back by itself", async ({ page }) => {
  await open(page);
  await drawn(page);
  await panel(page).getByLabel("What if a customer pays 30 days late?").selectOption({ label: "Syarikat Pelanggan Contoh Sdn Bhd" });
  // INV-0042 (8,450.00) goes from week 1 to week 5 and INV-0051 (9,800.00) from week 5 to week 10.
  expect(await closings(page)).toEqual([
    "RM 51,009.85", "RM 40,860.35", "RM 28,120.10", "RM 32,020.10", "RM 30,970.10", "RM 30,970.10", "RM 30,970.10", "RM 33,620.10", "RM 29,640.10",
    "RM 44,640.10", "RM 44,640.10", "RM 44,640.10", "RM 44,640.10",
  ]);
  await week(page).selectOption("4");
  await expect(list(page, "Money in")).toContainText("INV-0042 · due 19 Dec 2026, moved to 18 Jan 2027");

  await panel(page).getByLabel("What if a supplier is paid 14 days later?").selectOption({ label: "Sampel Supplies Sdn Bhd" });
  // PB-0142 (12,740.25) goes from week 3 to week 5, PB-0146 (9,500.00) from week 5 to week 7.
  expect((await closings(page)).slice(2, 7)).toEqual(["RM 40,860.35", "RM 44,760.35", "RM 40,470.10", "RM 40,470.10", "RM 30,970.10"]);
  const changes = panel(page).getByRole("group", { name: "Your changes" });
  await expect(changes.getByRole("button")).toHaveCount(3);
  await changes.getByRole("button", { name: "Syarikat Pelanggan Contoh Sdn Bhd pays 30 days late: remove" }).click();
  await expect(changes).toBeFocused();
  await changes.getByRole("button", { name: "Sampel Supplies Sdn Bhd paid 14 days later: remove" }).click();
  expect(await closings(page)).toEqual(RECORDED);
});

test("a click, a tap or Enter lists a week's invoices and bills; pointing and the arrows only read it", async ({ page }) => {
  await open(page);
  await drawn(page);
  const column = async (index: number) => (await chart(page).locator(".chart-pick").nth(index).boundingBox())!;
  await chart(page).scrollIntoViewIfNeeded();
  const fifth = await column(4);
  await page.mouse.move(fifth.x + fifth.width / 2, fifth.y + 80);
  await expect(strip(page)).toContainText("Week 5");
  await expect(week(page)).toHaveValue("0");
  await page.mouse.click(fifth.x + fifth.width / 2, fifth.y + 80);
  await expect(week(page)).toHaveValue("4");
  await expect(list(page, "Money in")).toContainText("INV-0051");
  await expect(list(page, "Money out")).toContainText("PB-0146");

  // A click on a mark itself counts too.
  const middle = async (mark: string, index: number) => {
    const at = (await chart(page).locator(mark).nth(index).boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  };
  await middle(".chart-dot", 7);
  await expect(week(page)).toHaveValue("7");
  await middle(".recharts-bar-rectangle path", 0);
  await expect(week(page)).toHaveValue("0");
  await middle(".chart-dot", 4);
  await expect(week(page)).toHaveValue("4");

  await page.mouse.move(2, 2);
  await chart(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(strip(page)).toContainText("Week 2");
  await expect(week(page)).toHaveValue("4");
  await page.keyboard.press("Enter");
  await expect(week(page)).toHaveValue("1");
  await expect(list(page, "Money in")).toContainText("INV-0045");
  await page.keyboard.press("ArrowRight"); // Enter did not stop the arrows
  await expect(strip(page)).toContainText("Week 3");
});

test("on a touch screen the first tap opens the week", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  await open(page);
  await drawn(page);
  await chart(page).locator(".chart-pick").nth(9).tap();
  await expect(week(page)).toHaveValue("9");
  await expect(strip(page)).toContainText("Week 10");
  await expect(list(page, "Money in")).toContainText("INV-0056");
  await context.close();
});

test("the table has the backend's own figures, and Payment history adds the band and says it is not checked", async ({ page }) => {
  await open(page);
  await drawn(page);
  const { lines } = FORECAST();
  const rm = (value: string) => value.replace(/^(-?)(\d+)/, (_, sign, whole) => `${sign}RM ${whole.replace(/\B(?=(\d{3})+$)/g, ",")}`);
  const cells = () => panel(page).locator("tbody tr").evaluateAll((rows) => rows.map((row) => [...row.children].slice(1).map((cell) => cell.textContent!.replace(/\s/g, " "))));
  await panel(page).getByRole("button", { name: "Show as table" }).click();
  expect(await cells()).toEqual(lines.committed.buckets.map((bucket) => [bucket.moneyIn, bucket.moneyOut, bucket.closingBalance].map(rm)));
  await expect(panel(page)).not.toContainText(/not yet checked against actuals/i);

  await panel(page).getByRole("button", { name: "Payment history" }).click();
  await expect(panel(page)).toContainText("Payment history: not yet checked against actuals.");
  const buckets = lines.expected.buckets as Array<Record<"moneyIn" | "moneyOut" | "closingBalance" | "closingLow" | "closingHigh", string>>;
  expect(await cells()).toEqual(buckets.map((bucket) => [bucket.moneyIn, bucket.moneyOut, bucket.closingBalance, bucket.closingLow, bucket.closingHigh].map(rm)));
  await panel(page).getByRole("button", { name: "Show as table" }).click();
  await expect(chart(page).locator(".chart-band path")).toHaveCount(1);
  await expect(strip(page)).toContainText("Usual range");
  await week(page).selectOption("2");
  await expect(list(page, "Money out")).toContainText("Expected, not yet billed · ");
});

test("the note goes when the backend no longer gives a reason", async ({ page }) => {
  const checked = FORECAST();
  (checked.lines.expected as { hiddenReason: string | null }).hiddenReason = null;
  await open(page, { forecast: () => checked });
  await panel(page).getByRole("button", { name: "Payment history" }).click();
  await expect(panel(page)).toContainText("On payment history, the bank and cash balance");
  await expect(panel(page)).not.toContainText(/not yet checked/i);
});

test("the basis is always on the page, with FC-01's two limits and what is not on the chart", async ({ page }) => {
  await open(page);
  const basis = panel(page).locator(".ins-basis");
  await expect(basis).toBeVisible();
  await expect(basis).toContainText("A regular bill counts as cash out on its usual bill day, not its usual payment day.");
  await expect(basis).toContainText("Lateness uses the day a payment was entered, not the day it was paid.");
  await expect(basis).toContainText(/no due date is recorded: RM\s1,250\.00 in and RM\s860\.50 out/);
});

test("loading, a failure with a retry, and nothing due; the rest of the page stays", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  const replies: Array<() => Promise<unknown> | unknown> = [async () => { await held; return null; }, FORECAST];
  await open(page, { forecast: () => (replies.length > 1 ? replies.shift()! : replies[0])() });
  await expect(panel(page).getByRole("status", { name: "Loading the chart" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Six-month trend" })).toBeVisible();
  release();
  await expect(panel(page).getByRole("alert")).toContainText("The forecast is not available.");
  await expect(page.getByRole("heading", { name: "Six-month trend" })).toBeVisible();
  await panel(page).getByRole("button", { name: "Try again" }).click();
  await expect(chart(page)).toBeVisible();
});

test("nothing due says so", async ({ page }) => {
  const none = FORECAST();
  none.items = [];
  for (const line of [none.lines.committed, none.lines.expected] as Array<Forecast["lines"]["committed"]>) {
    line.later = { moneyIn: "0.00", moneyOut: "0.00", count: 0 };
    line.buckets.forEach((bucket) => Object.keys(bucket).forEach((name) => {
      if (/^(moneyIn|moneyOut|net)$/.test(name)) (bucket as Record<string, unknown>)[name] = "0.00";
      if (name.startsWith("closing")) (bucket as Record<string, unknown>)[name] = "52480.35";
    }));
  }
  await open(page, { forecast: () => none });
  await expect(panel(page)).toContainText("No open invoices or bills have a recorded due date in the next 13 weeks.");
  await expect(chart(page)).toHaveCount(0);
});

test("a minimum that is not an amount is explained once the field is left", async ({ page }) => {
  await open(page);
  await minimum(page).fill("abc");
  await expect(panel(page).getByRole("alert")).toHaveCount(0);
  await minimum(page).blur();
  await expect(panel(page).getByRole("alert")).toHaveText("Enter an amount such as 30,000.00.");
  await expect(minimum(page)).toHaveAttribute("aria-invalid", "true");
  await expect(chart(page).locator(".chart-limit")).toHaveCount(0);
});

test("an earlier month keeps the 30, 60 and 90-day chart, and a local admin has the weekly one too", async ({ page }) => {
  const { requests } = await open(page, { role: "LOCAL_ADMIN" });
  await expect(panel(page)).toContainText("What this rests on");
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(panel(page).getByRole("group", { name: "Forecast horizon" })).toBeVisible();
  await expect(panel(page)).not.toContainText("What this rests on");
  expect(requests.filter((line) => line.includes("/agents/forecast"))).toHaveLength(1);
});

for (const theme of THEMES) {
  for (const size of SIZES) {
    test(`axe, no sideways scroll, whole labels: ${size.width} ${theme}`, async ({ page }) => {
      await page.setViewportSize(size);
      const long = "Syarikat Perniagaan Contoh Bersatu Antarabangsa dan Rakan Kongsi Pembekalan Sendirian Berhad";
      const named = JSON.parse(JSON.stringify(FORECAST()).replaceAll('"party":"Syarikat Pelanggan Contoh Sdn Bhd"', `"party":"${long}"`));
      const { problems } = await open(page, { theme, forecast: () => named });
      await panel(page).getByRole("button", { name: "Payment history" }).click();
      await minimum(page).fill("40000");
      await panel(page).getByLabel("What if a customer pays 30 days late?").selectOption({ label: long });
      await list(page, "Money out").getByRole("button").first().click();
      await drawn(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect(await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      const cut = await chart(page).evaluate((svg) => {
        const box = svg.getBoundingClientRect();
        return [...svg.querySelectorAll(".recharts-cartesian-axis-tick-value")].filter((text) => {
          const at = text.getBoundingClientRect();
          return at.left < box.left || at.right > box.right;
        }).map((text) => text.textContent);
      });
      expect(cut).toEqual([]);
      const small = await panel(page).getByRole("button").evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).filter((at) => at.width < 24 || at.height < 24).length);
      expect(small).toBe(0);
      const { violations } = await new AxeBuilder({ page }).include(".ins-weekly").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((found) => `${found.id}: ${found.nodes.map((node) => `${node.html} ${node.failureSummary}`).join(" ")}`)).toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}

// The pictures of the pull request. "before" is the panel an earlier month still has, which is what every
// month had; then the new one as it opens, with a minimum and two changes, and on payment history.
test.describe("pictures", () => {
  const folder = process.env.FE07_SHOTS;
  test.skip(!folder, "set FE07_SHOTS to a folder");
  for (const theme of THEMES) {
    for (const size of SIZES) {
      test(`${size.width} ${theme}`, async ({ page }) => {
        await page.setViewportSize(size);
        await open(page, { theme });
        const shoot = async (scene: string) => {
          await page.mouse.move(2, 2);
          await page.setViewportSize({ width: size.width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
          await page.waitForTimeout(800);
          const box = (await panel(page).boundingBox())!;
          mkdirSync(folder!, { recursive: true });
          await page.screenshot({
            path: join(folder!, `${scene}-${size.width}-${theme}.png`),
            clip: { x: Math.max(0, box.x - 8), y: box.y - 8, width: Math.min(size.width, box.width + 16), height: box.height + 16 },
          });
        };
        await expect(chart(page)).toBeVisible();
        await shoot("open");
        await panel(page).getByRole("button", { name: /^Leave out INV-0042/ }).click();
        await minimum(page).fill("30,000.00");
        await panel(page).getByLabel("What if a customer pays 30 days late?").selectOption({ label: "Restoran Sampel Bersatu" });
        await minimum(page).blur();
        await shoot("tried");
        await panel(page).getByRole("button", { name: "Reset" }).click();
        await panel(page).getByRole("button", { name: "Payment history" }).click();
        await shoot("history");
        await page.getByRole("button", { name: "Previous month" }).click();
        await expect(chart(page)).toBeVisible();
        await shoot("before");
      });
    }
  }
});
