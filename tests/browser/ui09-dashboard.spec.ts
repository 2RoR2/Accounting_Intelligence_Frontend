/**
 * UI-09: the dashboards' Done-when lines, in the browser. The backend is a fake inside the page (ui-baseline's
 * synthetic answers), the clock is fixed at 15 December 2026, and nothing here reaches a real backend or database.
 *
 *   npx playwright test -c tests/browser/ui09-dashboard.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

test.skip(!process.env.UI09_OWN_CONFIG, "Runs through tests/browser/ui09-dashboard.config.ts.");

const URLS: Record<Role, string> = { ACCOUNTANT: "/workspace/dashboard", LOCAL_ADMIN: "/company/dashboard", SUPER_ADMIN: "/admin/dashboard" };
const ROLES = Object.keys(URLS) as Role[];
const SIZES = [{ width: 1440, height: 1000 }, { width: 375, height: 812 }];

/** What a test changes about one request: a status, another body, or a wait. Undefined keeps the usual answer. */
type Change = (path: string, query: URLSearchParams, usual: unknown) => { status?: number; body?: unknown; wait?: number } | undefined;

async function open(page: Page, role: Role, change?: Change, ready = '[data-slot="dashboard"]') {
  const problems: string[] = [];
  const asked: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[role] });
    asked.push(path);
    const usual = answer({ method: request.method(), path, query: url.searchParams, body: null, role }) ?? (request.method() === "GET" ? [] : {});
    const other = change?.(path, url.searchParams, usual);
    if (other?.wait) await new Promise((resolve) => setTimeout(resolve, other.wait));
    if (other?.status) return route.fulfill({ status: other.status, json: { detail: "Synthetic failure." } });
    return route.fulfill({ json: other && "body" in other ? other.body : usual });
  });
  await page.goto(URLS[role]);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  return { problems, asked };
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-15T01:30:00Z"));
});

for (const role of ROLES) {
  for (const size of SIZES) {
    test(`${role} at ${size.width}: the first thing that waits is on the first screen, and nothing scrolls sideways`, async ({ page }) => {
      await page.setViewportSize(size);
      const { problems } = await open(page, role);
      const row = page.locator('[data-slot="attention-row"]').first();
      await expect(row).toBeVisible();
      const box = (await row.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(problems).toEqual([]);
    });
  }

  test(`${role}: no picture, background image, gradient or looping animation, and no box inside a box`, async ({ page }) => {
    await open(page, role);
    // The Super Admin's dashboard has no chart: its figures belonged to one company (FIXES-18F2).
    await page.locator(role === "SUPER_ADMIN" ? "[data-slot='dashboard'] table" : "[data-chart] svg").first().waitFor();
    const found = await page.locator('[data-slot="dashboard"]').evaluate((root) => {
      const name = (element: Element) => `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""}`.slice(0, 80);
      const boxed = (element: Element) => {
        const style = getComputedStyle(element);
        return (["Top", "Right", "Bottom", "Left"] as const).every((side) =>
          parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none"
          && !/rgba\([^)]*,\s*0\)|transparent/.test(style[`border${side}Color`]));
      };
      const all = [root, ...root.querySelectorAll("*")].filter((element) => !element.closest('[data-slot="day-banner"]'));
      return {
        pictures: all.filter((element) => ["IMG", "PICTURE", "VIDEO", "CANVAS"].includes(element.tagName)).map(name),
        backgrounds: all.filter((element) => !(element instanceof SVGElement) && element.tagName !== "SELECT" && getComputedStyle(element).backgroundImage !== "none").map(name),
        looping: document.getAnimations().filter((animation) => {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          return target && root.contains(target) && animation.effect!.getTiming().iterations === Infinity;
        }).length,
        nested: all.filter((element) => {
          if (!boxed(element)) return false;
          for (let up = element.parentElement; up && root.contains(up); up = up.parentElement) if (boxed(up)) return true;
          return false;
        }).map(name),
      };
    });
    expect(found).toEqual({ pictures: [], backgrounds: [], looping: 0, nested: [] });
  });
}

for (const [time, scene, greeting] of [
  ["2026-12-15T01:30:00Z", "morning", "Good morning"], ["2026-12-15T05:00:00Z", "noon", "Good afternoon"],
  ["2026-12-15T09:30:00Z", "evening", "Good evening"], ["2026-12-15T14:00:00Z", "night", "Good evening"],
]) {
  test(`the banner in the ${scene}: greeting, one line, actions, and still after it opens`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(time));
    await page.setViewportSize(SIZES[0]);
    await open(page, "ACCOUNTANT");
    const banner = page.locator('[data-slot="day-banner"]');
    await expect(banner).toHaveAttribute("data-scene", scene);
    await expect(banner.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^${greeting}, \\S+$`));
    await expect(banner.getByRole("link", { name: "Upload documents" })).toBeVisible();
    await expect(banner.getByRole("button", { name: "Edit layout" })).toBeVisible();
    expect((await banner.boundingBox())!.height).toBeLessThanOrEqual(130);
    await expect.poll(() => banner.evaluate((root) => root.getAnimations({ subtree: true }).length), { timeout: 8_000 }).toBe(0);
    expect((await banner.getByRole("heading", { level: 1 }).boundingBox())!.x).toBeGreaterThan((await banner.boundingBox())!.x + 12);
  });
}

for (const theme of ["light", "dark"]) {
  for (const [time, scene] of [["2026-12-15T01:30:00Z", "morning"], ["2026-12-15T05:00:00Z", "noon"], ["2026-12-15T09:30:00Z", "evening"], ["2026-12-15T14:00:00Z", "night"]]) {
    test(`the banner in the ${scene}, ${theme}: white greeting, and no sun or moon on the words`, async ({ page }) => {
      await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
      await page.emulateMedia({ colorScheme: theme as "light" | "dark", reducedMotion: "reduce" });
      await page.clock.setFixedTime(new Date(time));
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await open(page, "ACCOUNTANT");
        const words = page.locator(".day-ink");
        await expect(words).toHaveCount(2);
        // Near-white: the dark theme tints it slightly.
        for (const word of await words.all()) {
          const channels = await word.evaluate((element) => getComputedStyle(element).color.match(/\d+/g)!.slice(0, 3).map(Number));
          expect(Math.min(...channels)).toBeGreaterThan(230);
        }
        await expect(page.locator(".day-banner")).not.toHaveClass(/is-rising/);
        const orb = (await page.locator(scene === "night" ? ".day-moon" : ".day-sun").boundingBox())!;
        for (const word of await words.all()) {
          for (const line of await word.evaluate((element) => [...element.getClientRects()].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })))) {
            const touching = orb.x < line.x + line.width && orb.x + orb.width > line.x && orb.y < line.y + line.height && orb.y + orb.height > line.y;
            expect(touching, `${size.width}px`).toBe(false);
          }
        }
        for (const action of await page.locator(".day-banner-actions > *").all()) {
          const box = (await action.boundingBox())!;
          const hidden = orb.x < box.x + box.width && orb.x + orb.width > box.x && orb.y < box.y + box.height && orb.y + orb.height > box.y;
          expect(hidden, `behind a button at ${size.width}px`).toBe(false);
        }
      }
    });
  }
}

test("the banner's photo is fetched while the figures are still loading", async ({ page }) => {
  let answered = false;
  let early = false;
  page.on("request", (request) => { if (/dashboard-day.*\.webp/.test(request.url()) && !answered) early = true; });
  page.on("response", (response) => { if (response.url().includes("/api/home/summary")) answered = true; });
  await open(page, "ACCOUNTANT", (path) => (path === "/api/home/summary" ? { wait: 2_000 } : undefined), '[data-slot="dashboard"]');
  expect(early).toBe(true);
});

test("with reduced motion the banner does not move at all", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "ACCOUNTANT");
  // The project's reduced-motion rule forces a short duration on everything, so what counts is that nothing is transitioned.
  const moving = await page.locator('[data-slot="day-banner"] > svg').evaluate((art) =>
    [art, ...art.querySelectorAll("*")].filter((element) => getComputedStyle(element).transitionProperty !== "none").length);
  expect(moving).toBe(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await page.locator(".day-sun").evaluate((sun) => getComputedStyle(sun).transitionDuration)).toBe("2.2s, 2.2s");
});

test("handles and Reset layout are there only in edit mode", async ({ page }) => {
  await open(page, "ACCOUNTANT");
  await expect(page.locator("[data-control]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset layout" })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit layout" }).click();
  await expect(page.locator('[data-control="grip"]')).toHaveCount(8);
  await expect(page.getByRole("button", { name: "Reset layout" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("[data-control]")).toHaveCount(0);
});

test("an order saved before the new layout neither breaks the page nor comes back", async ({ page }) => {
  const user = (USERS.ACCOUNTANT as { id: string }).id;
  await page.addInitScript((id) => {
    window.localStorage.setItem(`accordai-dashboard-layout-v1:${id}`, JSON.stringify(["recentDocuments", "income", "monthlySummary", "attention"]));
  }, user);
  const { problems } = await open(page, "ACCOUNTANT");
  const order = await page.locator("[data-widget]").evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.widget));
  expect(order.slice(0, 3)).toEqual(["attention", "monthEnd", "money"]);
  expect(order).toHaveLength(8);
  expect(problems).toEqual([]);
});

test("each chart has a title, a sentence, its figures as a table and a read-out the arrow keys move", async ({ page }) => {
  await open(page, "ACCOUNTANT");
  for (const title of ["Income", "Profit and loss", "Cashflow trend"]) {
    const chart = page.locator(`[data-chart="${title}"]`);
    await expect(chart.locator("figcaption")).toHaveText(title);
    await chart.locator("svg").first().waitFor();
    const readout = chart.locator('[data-slot="chart-readout"]');
    const before = await readout.innerText();
    await chart.locator('[data-slot="series-plot"] [tabindex="0"]').first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect(readout).not.toHaveText(before);
    await chart.getByRole("button", { name: "Show as table" }).click();
    await expect(chart.getByRole("table")).toBeVisible();
  }
});

test("a loss is drawn below the line and said in words and a sign", async ({ page }) => {
  await open(page, "ACCOUNTANT", (path, _query, usual) => {
    if (path !== "/api/ledger/profit-and-loss") return undefined;
    const report = usual as { periods: Array<Record<string, string>> };
    return { body: { ...report, periods: report.periods.map((row, index) => (index === report.periods.length - 1 ? { ...row, netProfit: "-250.00" } : row)) } };
  });
  const chart = page.locator('[data-chart="Profit and loss"]');
  await chart.locator("svg").first().waitFor();
  await expect(chart.locator('[data-slot="chart-readout"]')).toContainText("Net loss");
  await expect(chart.locator(".recharts-cartesian-axis-tick-value").filter({ hasText: "-" }).first()).toBeVisible();
});

test("a section that fails says so in one line and loads on Try again, and the others stay", async ({ page }) => {
  let down = true;
  await open(page, "ACCOUNTANT", (path) => (down && path === "/api/ledger/profit-and-loss" ? { status: 500 } : undefined));
  const money = page.locator('[data-widget="money"]');
  const chart = money.locator('[data-chart="Income"]');
  await expect(chart.getByRole("alert")).toContainText("The profit-and-loss report could not be loaded.");
  await expect(page.locator('[data-slot="attention-row"]').first()).toBeVisible();
  down = false;
  await chart.getByRole("button", { name: "Try again" }).click();
  await chart.locator("svg").first().waitFor();
});

test("a slow answer for the last period never shows under the new one", async ({ page }) => {
  let slow = false;
  await open(page, "ACCOUNTANT", (path, query) => {
    if (path !== "/api/ledger/profit-and-loss" || !slow) return undefined;
    // The first change of period answers late, the second at once.
    return query.get("granularity") === "month" ? { wait: 2500 } : undefined;
  });
  slow = true;
  const period = page.locator('[data-widget="money"] select').first();
  await period.selectOption("lastYear");
  await period.selectOption("month");
  const sentence = page.locator('[data-chart="Income"] figure p').first();
  await expect(sentence).toContainText(/this month/i);
  await page.waitForTimeout(3000);
  await expect(sentence).toContainText(/this month/i);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByRole("button", { name: "Clear" })).toHaveCount(0);
});

test("with nothing waiting the dashboard says so and offers the next step", async ({ page }) => {
  await open(page, "SUPER_ADMIN", (path) => (path.includes("company-requests") || path.includes("requests") ? { body: [] } : undefined));
  await expect(page.getByText("Nothing needs you today")).toBeVisible();
  await expect(page.getByRole("link", { name: "View all tenants" }).first()).toBeVisible();
});

test("the Super Admin sees the stops in force, not the lifted ones, and a failed list is not an empty one", async ({ page }) => {
  await open(page, "SUPER_ADMIN");
  await expect(page.locator('[data-slot="hold-row"]')).toHaveCount(1);
  await expect(page.locator('[data-slot="hold-row"]')).toContainText("Synthetic Trading Sdn Bhd: stopped");
  await expect(page.getByRole("link", { name: "Open Platform Stop" })).toHaveAttribute("href", "/admin/platform-stop");

  await page.unrouteAll();
  await open(page, "SUPER_ADMIN", (path) => (path === "/api/agents/policy/platform/holds" ? { status: 500 } : undefined));
  await expect(page.getByText("The platform stops could not be loaded.")).toBeVisible();
  await expect(page.getByText("No stop is in force.")).toHaveCount(0);
});

test("the dashboard refreshes every 30 seconds while it can be seen, and not while hidden", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2026-12-15T01:30:00Z") });
  const { asked } = await open(page, "ACCOUNTANT");
  const summaries = () => asked.filter((path) => path === "/api/home/summary").length;
  const first = summaries();
  await page.clock.fastForward(31_000);
  await expect.poll(summaries).toBeGreaterThan(first);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hidden = summaries();
  await page.clock.fastForward(95_000);
  await page.waitForTimeout(500);
  expect(summaries()).toBe(hidden);
  await context.close();
});

// The pictures of the pull request: each role's whole dashboard at both widths and themes, and one chart with its
// read-out. "before" runs against a build of features without this package (UI09_BASE_URL).
test.describe("pictures", () => {
  const name = process.env.UI09_PICTURES;
  test.skip(!name, "set UI09_PICTURES=before or after to write docs/screenshots/ui09");
  const ready = name === "before" ? "h1" : '[data-slot="dashboard"]';
  const folder = "docs/screenshots/ui09";
  for (const role of ROLES) {
    for (const size of SIZES) {
      for (const theme of ["light", "dark"] as const) {
        test(`${role} ${size.width} ${theme}`, async ({ page }) => {
          await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
          await page.setViewportSize(size);
          await open(page, role, undefined, ready);
          await page.waitForTimeout(900); // the marks draw in once, for 400 ms
          // A window tall enough for all of it, so the sticky top bar is in one place only.
          await page.setViewportSize({ width: size.width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
          await page.waitForTimeout(900);
          mkdirSync(folder, { recursive: true });
          await page.screenshot({ path: `${folder}/${name}-${role.toLowerCase().replace("_", "-")}-${size.width}-${theme}.png` });
        });
      }
    }
  }
});
