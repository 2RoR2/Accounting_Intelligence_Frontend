/**
 * UI-17: the chart parts on a page of their own (ui17-harness.tsx), built with esbuild and the app's tokens: an area
 * series, a dashed line, eleven slices and the frame's states. No server.
 *
 *   npx playwright test -c tests/browser/ui17-charts.config.ts ui17-parts
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { join, resolve } from "node:path";
import { buildSync } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

test.skip(!process.env.UI17_OWN_CONFIG, "runs through tests/browser/ui17-charts.config.ts");
const root = resolve(process.cwd());

let script: string | undefined;
let styles: string | undefined;
async function open(page: Page, theme = "light") {
  script ??= buildSync({
    absWorkingDir: root.replaceAll("\\", "/"),
    entryPoints: ["./tests/browser/ui17-harness.tsx"],
    bundle: true, write: false, format: "iife", jsx: "automatic",
    // The app router's own next/dynamic, as in the app; the bare package name gives the old router's.
    alias: { "next/dynamic": "next/dist/shared/lib/app-dynamic" },
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_DEPLOYMENT_ID": '""', "process.env.__NEXT_DIST_DIR": '""' },
  }).outputFiles[0].text;
  styles ??= (await postcss([tailwind({ base: root })]).process([
    "@layer properties, theme, base, legacy, components, utilities;",
    '@import "tailwindcss";',
    '@import "./src/styles/tokens.css";',
    '@source "./src/components";',
  ].join("\n"), { from: join(root, "ui17-harness.css") })).css;
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  await page.setContent(`<!doctype html><html lang="en" data-theme="${theme}"><head><title>Chart parts</title></head><body style="background:var(--color-surface)"><div id="root"></div></body></html>`);
  await page.addStyleTag({ content: styles });
  await page.addScriptTag({ content: script });
  await expect(page.locator(".recharts-area-area")).toBeVisible();
  await expect(page.locator(".recharts-pie-sector")).toHaveCount(11);
  await page.waitForTimeout(600);
  return problems;
}

test("an area with a gap and a negative point, and a dashed line, are drawn and read by keyboard", async ({ page }) => {
  const problems = await open(page);
  const chart = page.getByRole("application", { name: "Sales against target" });
  expect(await chart.locator(".chart-dot").count()).toBe(3 + 4); // no dot where there is no figure
  await expect(chart.locator('.chart-dot[stroke="var(--color-danger)"]')).toHaveCount(1);
  await expect(chart.locator('.recharts-line-curve[stroke-dasharray="6 4"]')).toHaveCount(1);
  await chart.focus();
  // Recharts moves on the next animation frame after the key, so each figure is waited for before the next key: an
  // immediate read can see the old one, and a key pressed before that frame replaces the one still waiting.
  const readout = page.locator('[data-slot="chart-readout"]');
  for (const [label, sales] of [["Jan", "10"], ["Feb", "-4"], ["Mar", "None"], ["Apr", "15"]]) {
    await expect(readout).toHaveText(new RegExp(`^${label}\\s*Sales\\s*${sales}$`));
    await page.keyboard.press("ArrowRight");
  }
  expect(problems).toEqual([]);
});

test("eleven slices: five colours, then grey, each numbered as in its list", async ({ page }) => {
  await open(page);
  const fills = await page.locator(".recharts-pie-sector path").evaluateAll((paths) => paths.map((path) => path.getAttribute("fill")));
  expect(fills.slice(0, 5)).toEqual([1, 2, 3, 4, 5].map((slot) => `var(--color-chart-${slot})`));
  expect(new Set(fills.slice(5))).toEqual(new Set(["var(--color-ink-faint)"]));
  await expect(page.locator('[data-slot="donut"] text')).toHaveText(Array.from({ length: 11 }, (_, index) => String(index + 1)));
  await page.getByRole("list", { name: "Eleven categories" }).getByText("Category 7").hover();
  await expect(page.locator('[data-slot="donut"] + div')).toHaveText("Category 7RM 14.00");
});

test("the frame's error, loading and empty states", async ({ page }) => {
  await open(page);
  const error = page.getByRole("figure", { name: "Failed" });
  await expect(error.getByRole("alert")).toContainText("Sales could not be loaded.");
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("output")).toHaveText("1");
  const waiting = page.getByRole("figure", { name: "Waiting" }).getByRole("status", { name: "Loading the chart" });
  expect((await waiting.boundingBox())!.height).toBe(120);
  await expect(page.getByRole("figure", { name: "Nothing" })).toContainText("No sales yet.");
});

for (const theme of ["light", "dark"]) {
  test(`axe finds nothing: ${theme}`, async ({ page }) => {
    await open(page, theme);
    const { violations } = await new AxeBuilder({ page }).include("figure").analyze();
    expect(violations.map((item) => `${item.id}: ${item.nodes.map((node) => node.html).join(" ")}`)).toEqual([]);
  });
}
