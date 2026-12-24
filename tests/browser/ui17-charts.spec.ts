/**
 * UI-17: the four insights charts on the shared chart parts, on the real page of a production build. The backend is
 * faked inside the page from ui-baseline.fixtures.ts: synthetic data only.
 *
 *   npx playwright test -c tests/browser/ui17-charts.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answer, USERS } from "./ui-baseline.fixtures";

test.skip(!process.env.UI17_OWN_CONFIG, "runs through tests/browser/ui17-charts.config.ts");

const NOW = new Date("2026-12-15T01:30:00Z");
const SIZES = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "375", width: 375, height: 812 },
];
const THEMES = ["light", "dark"] as const;

type Options = { theme?: (typeof THEMES)[number]; overview?: (body: Record<string, unknown>) => unknown; weekly?: boolean };

async function open(page: Page, { theme = "light", overview, weekly = true }: Options = {}) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/favicon|React DevTools/i.test(message.text())) problems.push(`console: ${message.text()}`);
  });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS.ACCOUNTANT });
    if (path === "/api/agents/forecast" && !weekly) return route.fulfill({ status: 503, json: { detail: "Not in this test." } });
    const reply = answer({ method: request.method(), path, query: url.searchParams, body: null, role: "ACCOUNTANT" });
    if (path === "/api/insights/overview" && overview) return route.fulfill({ json: overview(reply as Record<string, unknown>) });
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto("/workspace/insights");
  await expect(page.getByRole("heading", { name: "Six-month trend" })).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return problems;
}

const panel = (page: Page, title: string) => page.locator(".ins-panel").filter({ has: page.getByRole("heading", { name: title, exact: true }) });

type Trend = Array<{ month: string; revenue: string; expenses: string; net: string; partial?: boolean }>;
const rm = (value: string) => {
  const [whole, cents] = value.replace("-", "").split(".");
  return `${value.startsWith("-") ? "-" : ""}RM ${whole.replace(/\B(?=(\d{3})+$)/g, ",")}.${cents}`;
};
const plain = (text: string) => text.replace(/\s+/g, " ").trim();
const strip = (page: Page, title: string) => panel(page, title).locator('[data-slot="chart-readout"]');

/** The fixture's own six months, taken from the reply the page got. */
async function openWithTrend(page: Page, options: Options = {}) {
  let trend: Trend = [];
  const problems = await open(page, { ...options, overview: (body) => { trend = (body.trend as { months: Trend }).months; return body; } });
  await expect(panel(page, "Six-month trend").locator(".recharts-bar-rectangle").first()).toBeVisible();
  return { trend, problems };
}

test("by keyboard: one Tab stop with a focus ring, and the arrows read all six months from the fixture", async ({ page }) => {
  const { trend, problems } = await openWithTrend(page);
  const trendPanel = panel(page, "Six-month trend");
  const chart = trendPanel.getByRole("application", { name: /^Six-month trend chart/ });
  await trendPanel.getByRole("button", { name: "Show as table" }).focus();
  await page.keyboard.press("Tab");
  await expect(chart).toBeFocused();
  expect(await chart.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  expect(trend).toHaveLength(6);
  for (const [index, month] of trend.entries()) {
    if (index) await page.keyboard.press("ArrowRight");
    const expected = `Sales ${rm(month.revenue)} Expenses ${rm(month.expenses)} Net result ${rm(month.net)}`;
    await expect.poll(async () => plain(await strip(page, "Six-month trend").innerText())).toContain(expected);
    const flagged = await strip(page, "Six-month trend").getByText("Flagged").count();
    expect(flagged).toBe(month.month.startsWith("2026-11") ? 1 : 0);
  }
  await page.keyboard.press("ArrowLeft");
  await expect(strip(page, "Six-month trend")).toContainText("November 2026");
  await page.keyboard.press("Tab");
  expect(await chart.evaluate((el) => el.contains(document.activeElement))).toBe(false);
  await expect(strip(page, "Six-month trend")).toContainText("November 2026"); // the pick stays
  expect(problems).toEqual([]);
});

test("a screen reader gets the figure's name, its sentence, the chart and a polite read-out", async ({ page }) => {
  await openWithTrend(page);
  const figure = page.getByRole("figure", { name: "Six-month trend" });
  await expect(figure).toHaveAccessibleDescription(/^Of the full months, net result was highest at RM\s.+ and lowest at RM\s.+; 1 flagged item is marked\.$/);
  await expect(figure.getByRole("application")).toHaveCount(1);
  await expect(figure.getByRole("status")).toHaveAttribute("aria-live", "polite");
  await expect(page.getByRole("figure", { name: /^Spend by category/ }).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("figure", { name: /^Spend by supplier/ }).getByRole("application")).toHaveCount(0);
});

test("pointing at a month reads it, and leaving the chart keeps it", async ({ page }) => {
  await openWithTrend(page);
  const plot = panel(page, "Six-month trend").locator(".recharts-cartesian-grid");
  await plot.scrollIntoViewIfNeeded();
  const box = (await plot.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2);
  await expect(strip(page, "Six-month trend")).toContainText("August 2026");
  await page.mouse.move(5, 5);
  await expect(strip(page, "Six-month trend")).toContainText("August 2026");
});

test("Show as table has the chart's own figures", async ({ page }) => {
  const { trend } = await openWithTrend(page);
  const figure = page.getByRole("figure", { name: "Six-month trend" });
  await figure.getByRole("button", { name: "Show as table" }).click();
  await expect(figure.getByRole("application")).toHaveCount(0);
  const rows = (await figure.locator("tbody tr").allInnerTexts()).map(plain);
  expect(rows).toHaveLength(6);
  trend.forEach((month, index) => expect(rows[index]).toContain(`${rm(month.revenue)} ${rm(month.expenses)} ${rm(month.net)}`));
  await figure.getByRole("button", { name: "Show as table" }).click();
  await expect(figure.getByRole("application")).toHaveCount(1);
});

// Every frame for 600 ms from the first bar: how many different drawings there were.
async function drawings(page: Page) {
  await page.addInitScript(() => {
    const seen = new Set<string>();
    let first = 0;
    const look = () => {
      const marks = [...document.querySelectorAll('[data-slot="chart"] .recharts-rectangle, [data-slot="chart"] .recharts-line-curve, [data-slot="chart"] .recharts-sector')];
      if (marks.length) {
        first ||= performance.now();
        // One kind at a time would do; all of them together also catches the donut.
        for (const mark of marks) {
          const dash = mark.getAttribute("stroke-dasharray");
          // A dash as long as the line is the whole line: Recharts writes it for a frame before it removes it.
          const whole = !dash || (mark instanceof SVGPathElement && parseFloat(dash) >= mark.getTotalLength() - 0.5);
          seen.add(`${mark.getAttribute("class")}|${whole ? "" : dash}|${mark.getAttribute("d")}`);
        }
      }
      if (!first || performance.now() - first < 600) requestAnimationFrame(look);
      else (window as unknown as { marks: object }).marks = { seen: seen.size, last: marks.length };
    };
    requestAnimationFrame(look);
  });
}

for (const reduced of [true, false]) {
  test(reduced ? "with reduced motion every mark is in its place from the first frame" : "without it the marks draw in (the control)", async ({ page }) => {
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await drawings(page);
    // The bar below is per mark, set for the page before FE-07: the control leaves the weekly chart out.
    await open(page, { weekly: reduced });
    await page.waitForFunction(() => "marks" in window);
    const { seen, last } = await page.evaluate(() => (window as unknown as { marks: { seen: number; last: number } }).marks);
    expect(last).toBeGreaterThan(10);
    if (reduced) expect(seen).toBeLessThanOrEqual(last);
    else expect(seen).toBeGreaterThan(last * 2);
  });
}

/** Finds the chart library's file by its text, and lets the test decide what happens to it. */
async function onLibrary(page: Page, act: () => Promise<"send" | "fail">) {
  await page.route("**/_next/static/chunks/**", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes("recharts-responsive-container") && (await act()) === "fail") return route.abort();
    return route.fulfill({ response, body });
  });
}

test("the page does not move when the chart code arrives", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await onLibrary(page, async () => { await held; return "send"; });
  await page.clock.setFixedTime(NOW);
  const opening = open(page);
  await expect(page.getByLabel("Loading the chart").first()).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const tops = () => page.locator(".ins-panel").evaluateAll((panels) => panels.map((item) => Math.round(item.getBoundingClientRect().top + window.scrollY)));
  await page.waitForTimeout(500);
  const before = await tops();
  release();
  await opening;
  await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
  expect(await tops()).toEqual(before);
});

test("chart code that does not download leaves the figures as text, and Try again brings the chart", async ({ page }) => {
  let failing = true;
  await onLibrary(page, async () => (failing ? "fail" : "send"));
  await open(page);
  const figure = page.getByRole("figure", { name: "Six-month trend" });
  await expect(figure.getByRole("alert")).toContainText("The chart could not be loaded. Its figures are in the table below.");
  await expect(figure.locator("tbody tr")).toHaveCount(6);
  await expect(page.getByRole("heading", { name: "Month-end commentary" })).toBeVisible();
  failing = false;
  await figure.getByRole("button", { name: "Try again" }).click();
  await expect(figure.getByRole("application")).toBeVisible();
});

test("a balance below zero is marked, in the drawing and in the strip", async ({ page }) => {
  await open(page, {
    overview: (body) => {
      const forecast = body.forecast as { horizons: Array<Record<string, unknown>> };
      const key = Object.keys(forecast.horizons[0]).find((name) => /projected/i.test(name))!;
      forecast.horizons.forEach((horizon) => { horizon[key] = "-1234.50"; });
      return body;
    },
  });
  await page.getByRole("button", { name: "Previous month" }).click(); // the current month has the weekly forecast (FE-07)
  const chart = panel(page, "Cash forecast");
  await expect(chart.locator('.chart-dot[stroke="var(--color-danger)"]')).toHaveCount(1);
  await expect(strip(page, "Cash forecast").locator(".text-danger")).toHaveText(/-RM\s1,234\.50/);
});

for (const theme of THEMES) {
  for (const size of SIZES) {
    test(`axe, no sideways scroll, a long supplier name: ${size.name} ${theme}`, async ({ page }) => {
      await page.setViewportSize(size);
      const long = "Syarikat Perniagaan Contoh Bersatu Antarabangsa dan Rakan Kongsi Pembekalan Sendirian Berhad";
      await open(page, {
        theme,
        overview: (body) => JSON.parse(JSON.stringify(body).replaceAll('"name":"Example Supplies Sdn Bhd"', `"name":"${long}"`)),
      });
      await page.waitForTimeout(600);
      await expect(page.getByTitle(long)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      for (const item of await page.locator('[data-slot="chart-frame"]').all()) {
        expect(await item.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      }
      // axe does not read text inside a drawing: every axis label must be whole, and in the token's colour.
      const labels = await page.locator('[data-slot="series-plot"] svg').evaluateAll((drawings) => drawings.flatMap((svg) => {
        const box = svg.getBoundingClientRect();
        const axis = document.createElement("i");
        axis.style.color = "var(--color-chart-axis)";
        svg.parentElement!.append(axis);
        const color = getComputedStyle(axis).color;
        axis.remove();
        return [...svg.querySelectorAll(".recharts-cartesian-axis-tick-value")].map((text) => {
          const at = text.getBoundingClientRect();
          return { text: text.textContent, whole: at.left >= box.left && at.right <= box.right && at.bottom <= box.bottom + 1, token: getComputedStyle(text).fill === color };
        });
      }));
      expect(labels.length).toBeGreaterThan(12);
      expect(labels.filter((label) => !label.whole || !label.token)).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).include('[data-slot="chart-frame"]').analyze();
      expect(violations.map((found) => `${found.id}: ${found.nodes.map((node) => `${node.html} ${node.failureSummary}`).join(" ")}`)).toEqual([]);
    });
  }
}

// The pictures of the pull request: the four chart panels, from the top of the forecast to the end of the trend.
test.describe("pictures", () => {
  const name = process.env.UI17_PICTURES;
  test.skip(!name, "set UI17_PICTURES=before or after to write docs/screenshots/ui17");
  for (const theme of THEMES) {
    for (const size of SIZES) {
      test(`${size.name} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await open(page, { theme });
        await page.waitForTimeout(700); // the marks draw in once, for 400 ms
        // A window tall enough for all of it, so the sticky top bar is in one place only.
        await page.setViewportSize({ width: size.width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
        await page.waitForTimeout(700);
        const top = (await panel(page, "Cash forecast").boundingBox())!;
        const end = (await panel(page, "Six-month trend").boundingBox())!;
        const folder = "docs/screenshots/ui17";
        mkdirSync(folder, { recursive: true });
        await page.screenshot({
          path: join(folder, `${name}-${size.name}-${theme}.png`),
          clip: { x: Math.max(0, top.x - 8), y: top.y - 8, width: Math.min(size.width, top.width + 16), height: end.y + end.height - top.y + 16 },
        });
        if (process.env.UI17_TEXTS && theme === "light") {
          writeFileSync(join(process.env.UI17_TEXTS, `${name}-${size.name}.txt`), await page.locator(".insights").innerText());
        }
      });
    }
  }
});
