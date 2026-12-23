/**
 * UI-05: the rebuilt DataTable in a real browser, on a standalone page (ui05-harness.tsx) built with esbuild, with the
 * app's tokens and Tailwind compiled for it. No backend, session or application route; 500 synthetic rows.
 *
 *   npx playwright test -c tests/browser/ui05-data-table.config.ts
 *
 * What it checks: the plan's measure (500 rows sort in under 100 ms); sorting, the page size and paging never change
 * which rows an action acts on; the header stays in view while the rows scroll; compact density; the rows fade in after
 * a filter and only then, on ten rows at most, and not at all with reduced motion; with every app stylesheet the sticky
 * header, the bar and the density keep their values in both themes, at 1440 and 375 pixels.
 */
import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildSync } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const cwd = resolve(process.cwd());
const root = [cwd, resolve(cwd, ".."), resolve(cwd, "../..")].find(
  (dir) => existsSync(join(dir, "package.json")) && existsSync(join(dir, "src")),
) ?? cwd;

declare global {
  interface Window {
    ui05: {
      acted: string[][];
      setDensity: (density: "comfortable" | "compact") => void;
      setNames: (names: Record<string, string>) => void;
    };
  }
}

let script$: string | undefined;
function script() {
  script$ ??= buildSync({
    absWorkingDir: root.replaceAll("\\", "/"),
    entryPoints: ["./tests/browser/ui05-harness.tsx"],
    bundle: true, write: false, format: "iife", jsx: "automatic",
    // Production React: the 100 ms measure is about the table, not React's development checks.
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles[0].text;
  return script$;
}

let tokenCss: string | undefined;
async function tokenStyles() {
  tokenCss ??= (await postcss([tailwind({ base: root })]).process([
    '@layer properties, theme, base, legacy, components, utilities;',
    '@import "tailwindcss";',
    '@import "./src/styles/tokens.css";',
    '@source "./src/components";',
    '@source "./tests/browser/ui05-harness.tsx";',
  ].join("\n"), { from: join(root, "ui05-harness.css") })).css;
  return tokenCss;
}

/** The app's own stylesheets, in the order src/app/layout.tsx imports them: every old rule, !important ones too. */
let appCss: string | undefined;
async function appStylesheets() {
  if (appCss) return appCss;
  const layout = readFileSync(join(root, "src/app/layout.tsx"), "utf8");
  const sheets = [...layout.matchAll(/import "@\/styles\/([\w-]+\.css)";/g)].map((match) => match[1]);
  appCss = (await postcss([tailwind({ base: root })]).process([
    ...sheets.map((sheet) => `@import "./src/styles/${sheet}";`),
    '@source "./src/components";',
    '@source "./tests/browser/ui05-harness.tsx";',
  ].join("\n"), { from: join(root, "ui05-app.css") })).css;
  return appCss;
}

async function open(page: Page, { app = false, theme = "light" }: { app?: boolean; theme?: "light" | "dark" } = {}) {
  const shell = app ? ` data-theme="${theme}" data-shell="${theme}"` : "";
  await page.setContent(`<!doctype html><html${shell}><head></head><body><div id="root"></div></body></html>`);
  await page.addStyleTag({ content: app ? await appStylesheets() : await tokenStyles() });
  await page.addScriptTag({ content: script() });
  await expect(page.getByRole("region", { name: "Data table" })).toBeVisible();
}

const firstCells = (page: Page) => page.locator("tbody tr td:nth-child(2)").allTextContents();

test("500 rows sort in under 100 ms (the plan's measure), each way and back", async ({ page }) => {
  await open(page);
  const timings = await page.evaluate(async () => {
    const button = [...document.querySelectorAll("th button")].find((el) => el.textContent?.includes("Amount")) as HTMLButtonElement;
    const body = document.querySelector("tbody")!;
    const times: number[] = [];
    // Ascending, descending, back to the list's order: three sorts, five times over.
    for (let i = 0; i < 15; i++) {
      const before = body.innerHTML;
      const started = performance.now();
      button.click();
      // The new order is in the DOM by the end of the click (React flushes a click's update at once); wait one frame
      // only if it is not, so a slow path would still be counted.
      if (body.innerHTML === before) await new Promise((done) => requestAnimationFrame(done));
      times.push(performance.now() - started);
    }
    return times;
  });
  const sorted = [...timings].sort((a, b) => a - b);
  console.log(`UI-05 sort of 500 rows, ms: median ${sorted[7].toFixed(1)}, worst ${sorted[14].toFixed(1)}`);
  expect(sorted[14]).toBeLessThan(100);
});

test("sorting cycles ascending, descending and the list's order, and says so in aria-sort", async ({ page }) => {
  await open(page);
  const invoice = page.getByRole("columnheader", { name: "Invoice" });
  await expect(invoice).toHaveAttribute("aria-sort", "none");
  await invoice.getByRole("button").click();
  await expect(invoice).toHaveAttribute("aria-sort", "ascending");
  expect((await firstCells(page)).slice(0, 3)).toEqual(["INV-0001", "INV-0002", "INV-0003"]);
  await invoice.getByRole("button").click();
  await expect(invoice).toHaveAttribute("aria-sort", "descending");
  expect((await firstCells(page))[0]).toBe("INV-0500");
  await invoice.getByRole("button").click();
  await expect(invoice).toHaveAttribute("aria-sort", "none");
  // Empty due dates go last in both directions.
  const due = page.getByRole("columnheader", { name: "Due" });
  await due.getByRole("button").click();
  await page.getByLabel("Rows per page").selectOption("100");
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  const lastDue = await page.locator("tbody tr td:nth-child(4)").allTextContents();
  expect(lastDue.at(-1)).toBe("—");
  await due.getByRole("button").click();
  // Each sort starts at the first page.
  await expect(page.getByText("Page 1 of 5")).toBeVisible();
});

test("cells and sorting use state the columns close over that loads after the first render", async ({ page }) => {
  await open(page);
  const customers = () => page.locator("tbody tr td:nth-child(3)").allTextContents();
  const before = await customers();
  expect(before).toContain("Test Printing Co");
  await page.evaluate(() => window.ui05.setNames({ "Test Printing Co": "Aardvark Press" }));
  await expect.poll(customers).toEqual(before.map((name) => (name === "Test Printing Co" ? "Aardvark Press" : name)));
  // The loaded name sorts first; the old one would sort last.
  await page.getByRole("columnheader", { name: "Customer" }).getByRole("button").click();
  await expect.poll(customers).toEqual(Array(8).fill("Aardvark Press"));
  await expect(page.getByText("Page 1 of 63")).toBeVisible();
});

test("sorting, the page size and paging never change which rows the bar's action acts on", async ({ page }) => {
  await open(page);
  const pick = (number: string) => page.getByRole("checkbox", { name: `Select ${number}` }).check();
  const firstPage = await firstCells(page);
  await pick(firstPage[0]);
  await pick(firstPage[3]);
  await page.getByRole("button", { name: "Next page" }).click();
  const secondPage = await firstCells(page);
  await pick(secondPage[1]);
  await page.getByRole("button", { name: "Amount" }).click();
  await page.getByLabel("Rows per page").selectOption("50");
  await page.getByRole("button", { name: "Invoice" }).click();
  await expect(page.getByRole("status")).toHaveText("3 selected");
  await page.getByRole("button", { name: "Mark selected" }).click();
  const acted = await page.evaluate(() => window.ui05.acted);
  // INV-0042 is row-042 (ui05-harness.tsx).
  const ids = (numbers: string[]) => numbers.map((number) => `row-${number.slice(-3)}`);
  expect(acted).toHaveLength(1);
  expect(new Set(acted[0])).toEqual(new Set(ids([firstPage[0], firstPage[3], secondPage[1]])));

  // Select all takes the first 100 rows of the list, whatever page is shown, and the rest of the boxes stop.
  await page.getByRole("button", { name: "Clear selection" }).click();
  // With nothing picked the bar is gone, so its action cannot run on none.
  await expect(page.locator('[data-slot="data-table-bulk-bar"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark selected" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Select all (first 100)" }).check();
  await expect(page.getByRole("status")).toHaveText("100 selected");
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Next page" }).click();
  const unpicked = page.locator('tbody input[type="checkbox"]:not(:checked)').first();
  await expect(unpicked).toBeDisabled();
});

test("the header stays in view while the rows scroll, and compact density makes shorter rows", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await open(page, { app: true });
  await page.getByLabel("Rows per page").selectOption("50");
  const region = page.getByRole("region", { name: "Data table" });
  const head = page.getByRole("columnheader", { name: "Invoice" });
  const before = await head.boundingBox();
  await region.evaluate((el) => { el.scrollTop = 600; });
  const regionBox = (await region.boundingBox())!;
  const after = (await head.boundingBox())!;
  // The header sits at the top of the scrolled region (to a pixel: borders round differently), and the first row
  // has gone up under it.
  expect(before).not.toBeNull();
  expect(Math.abs(after.y - regionBox.y)).toBeLessThanOrEqual(1.5);
  const firstRow = (await page.locator("tbody tr").first().boundingBox())!;
  expect(firstRow.y).toBeLessThan(regionBox.y);

  const rowHeight = () => page.locator("tbody tr").first().evaluate((el) => el.getBoundingClientRect().height);
  const comfortable = await rowHeight();
  await page.evaluate(() => window.ui05.setDensity("compact"));
  await expect(region).toHaveAttribute("data-density", "compact");
  const compact = await rowHeight();
  expect(compact).toBeLessThan(comfortable);
});

/** Each body row's transition and whether it is set to fade in. */
const rowMotion = (page: Page) => page.locator("tbody tr").evaluateAll((rows) => rows.map((row) => ({
  fades: row.className.includes("starting:opacity-0"),
  duration: getComputedStyle(row).transitionDuration,
  property: getComputedStyle(row).transitionProperty,
})));

test("rows fade in after a filter, on ten rows at most, and not after sorting or paging", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  await page.getByLabel("Rows per page").selectOption("25");
  // The first render does not fade.
  expect((await rowMotion(page)).filter((row) => row.fades)).toHaveLength(0);
  await page.getByLabel("Customer filter").fill("demo");
  const after = await rowMotion(page);
  expect(after.filter((row) => row.fades)).toHaveLength(10);
  expect(after.slice(0, 10).every((row) => row.fades && row.duration === "0.2s")).toBe(true);
  expect(after.slice(10).some((row) => row.fades)).toBe(false);
  // Sorting and paging stay still (design rule 7).
  await page.getByRole("button", { name: "Amount" }).click();
  expect((await rowMotion(page)).filter((row) => row.fades)).toHaveLength(0);
  await page.getByLabel("Customer filter").fill("");
  await page.getByRole("button", { name: "Next page" }).click();
  expect((await rowMotion(page)).filter((row) => row.fades)).toHaveLength(0);
});

test("with reduced motion the rows after a filter do not move or fade", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await page.getByLabel("Customer filter").fill("demo");
  const after = await rowMotion(page);
  expect(after.filter((row) => row.fades).length).toBeGreaterThan(0);
  // motion-reduce:transition-none: nothing transitions, so @starting-style has no effect and the rows just appear.
  expect(after.every((row) => row.property === "none")).toBe(true);
});

test("the keyboard moves between the row boxes with the arrow keys, Home and End", async ({ page }) => {
  await open(page);
  const boxes = page.locator('tbody input[type="checkbox"]');
  // From the select-all box, Tab passes the four sort buttons in the header, then reaches the rows.
  await page.getByRole("checkbox", { name: "Select all (first 100)" }).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  await expect(boxes.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(boxes.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(boxes.last()).toBeFocused();
  await page.keyboard.press("Space");
  await expect(boxes.last()).toBeChecked();
  await page.keyboard.press("Home");
  await expect(boxes.first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(boxes.first()).toBeFocused();
  // Tab leaves the rows: only one box is in the Tab order.
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Rows per page")).toBeFocused();
});

for (const theme of ["light", "dark"] as const) {
  for (const width of [1440, 375]) {
    test(`with every app stylesheet the header sticks, and compact cells keep 6 px (${theme}, ${width} px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, { app: true, theme });
      await page.screenshot({ path: testInfo.outputPath(`ui05-table-${width}-${theme}.png`) });
      const head = page.getByRole("columnheader", { name: "Invoice" });
      expect(await head.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
      expect(await head.evaluate((el) => getComputedStyle(el).top)).toBe("0px");
      // The header keeps a solid background, so rows scrolling under it do not show through.
      expect(await head.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
      await page.evaluate(() => window.ui05.setDensity("compact"));
      const cell = page.locator("tbody tr td").nth(1);
      expect(await cell.evaluate((el) => getComputedStyle(el).paddingTop)).toBe("6px");
      await page.getByRole("checkbox", { name: "Select all (first 100)" }).check();
      await page.screenshot({ path: testInfo.outputPath(`ui05-table-compact-selected-${width}-${theme}.png`) });
    });
  }
}
