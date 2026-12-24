/**
 * FE-14: the books-balance strip on Home and on the Close page. The backend is faked inside the page (UI-09's synthetic
 * dashboard answers and FE-06's close month), so nothing here reaches a real backend or database.
 *
 *   npx playwright test -c tests/browser/fe14-books-balance.config.ts
 */
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { Backend, USERS as CLOSE_USERS } from "./fe06-close-board.fixtures";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";
import { booksBalance } from "./ui-baseline.fixtures-dashboards";

test.skip(!process.env.FE14_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe14-books-balance.config.ts");

type Books = ReturnType<typeof booksBalance>;
type Check = Record<string, unknown> & { key: string; figures: Array<{ label: string; amount: number | null }>; lines?: Check[] };
type Screen = "home" | "close";

const DAY = "2026-12-15T01:30:00Z";
const BALANCED = (): Books => booksBalance();
const change = (key: string, edit: (check: Check) => void) => {
  const books = booksBalance();
  edit(books.checks.find((item) => item.key === key) as unknown as Check);
  return books;
};
/** A planted error: one sen more in the receivables account than in the open invoices. */
const PLANTED = () => change("receivables-control", (check) => {
  Object.assign(check, { state: "differs", difference: 0.01 });
  check.figures[0].amount = 41910.01;
});
const HINT = "Either an entry was dated into that month after the reconciliation, or the balance was typed in wrongly or before the month's last postings.";
const DIFFERS_OPENING = () => change("opening-continuity", (check) => {
  const books = check.lines![1];
  Object.assign(check, { state: "differs", difference: 250, hint: HINT });
  Object.assign(books, { state: "differs", hint: HINT });
  books.figures = [{ ...books.figures[0], amount: 48900 }, { ...books.figures[1], amount: 49150 }];
});
const NO_STATEMENT = "No statement closing balance is entered for account …0001 at 30 Nov 2026. The latest one is at 31 Oct 2026.";
const UNCHECKED = () => {
  const books = change("bank-balance", (check) => {
    Object.assign(check, { state: "cannot be checked yet", difference: null, reason: NO_STATEMENT, lines: [] });
    check.figures.forEach((figure) => { figure.amount = null; });
  });
  const opening = books.checks[4] as unknown as Check;
  Object.assign(opening, { state: "cannot be checked yet", difference: null, reason: "The last period is not closed.", lines: [] });
  opening.figures.forEach((figure) => { figure.amount = null; });
  return books;
};

interface Options {
  role?: Exclude<Role, "SUPER_ADMIN">; theme?: "light" | "dark"; width?: number;
  books?: (period: string) => { status?: number; body?: unknown; wait?: number }; url?: string;
}

async function open(page: Page, screen: Screen, { role = "ACCOUNTANT", theme = "light", width = 1440, books = () => ({ body: BALANCED() }), url }: Options = {}) {
  const problems: string[] = [], writes: string[] = [], asked: string[] = [];
  const backend = new Backend(role);
  backend.today = "2026-12-15";
  page.on("pageerror", (error) => problems.push(error.message));
  await page.setViewportSize({ width, height: width < 600 ? 812 : 1000 });
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request(), target = new URL(request.url()), path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: screen === "home" ? USERS[role] : CLOSE_USERS[role] });
    if (request.method() !== "GET") writes.push(`${request.method()} ${path}`);
    const month = /^\/api\/close\/([^/]+)\/books-balance$/.exec(path);
    if (month) {
      asked.push(month[1]);
      const reply = books(month[1]);
      if (reply.wait) await new Promise((resolve) => setTimeout(resolve, reply.wait));
      return reply.status ? route.fulfill({ status: reply.status, json: { detail: "Synthetic failure." } }) : route.fulfill({ json: reply.body });
    }
    if (screen === "close" && (path.startsWith("/api/close") || path.startsWith("/api/agents/close-board") || path.startsWith("/api/agents/evidence-packs"))) {
      const reply = backend.handle({ method: request.method(), path, query: target.searchParams, body: null });
      // FE-06's month is November; asked for October, it answers as October.
      if (reply && path === "/api/close/2026-10") {
        const state = { ...(reply.json as Record<string, unknown>) } as { period: Record<string, unknown> };
        state.period = { ...state.period, code: "2026-10", label: "October 2026", startsOn: "2026-10-01", endsOn: "2026-10-31" };
        return route.fulfill({ json: state });
      }
      return reply ? route.fulfill(reply) : route.fulfill({ body: "" });
    }
    const usual = answer({ method: request.method(), path, query: target.searchParams, body: null, role }) ?? (request.method() === "GET" ? [] : {});
    return route.fulfill({ json: usual });
  });
  const prefix = role === "LOCAL_ADMIN" ? "company" : "workspace";
  await page.goto(url ?? (screen === "home" ? `/${prefix}/dashboard` : `/${prefix}/close?period=2026-11`));
  await expect(strip(page)).toBeVisible({ timeout: 60_000 });
  return { problems, writes, asked, prefix };
}

const strip = (page: Page) => page.locator('[data-slot="books-balance"]');
const toggle = (page: Page) => strip(page).locator("summary");
const row = (page: Page, key: string) => strip(page).locator(`[data-check="${key}"]`);
const flat = async (page: Page) => (await strip(page).innerText()).replace(/\u00a0/g, " ");
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(DAY)); });

for (const screen of ["home", "close"] as const) {
  test(`${screen}: a company that balances says so, and opens by keyboard into five rows with figures and links`, async ({ page }) => {
    const { problems, writes, asked, prefix } = await open(page, screen);
    await expect(toggle(page)).toContainText("Books balance");
    await expect(toggle(page)).toContainText("November 2026 · all 5 checks agree");
    await expect(toggle(page).locator('[data-state-icon="balances"]')).toBeVisible();
    await expect(strip(page).locator("details")).not.toHaveAttribute("open");
    await expect(row(page, "bank-balance")).toHaveCount(0);
    expect(asked[0]).toBe(screen === "home" ? "FY26-11" : "2026-11");

    await toggle(page).focus();
    await page.keyboard.press("Enter");
    await expect(strip(page).locator("details")).toHaveAttribute("open");
    await expect(strip(page).locator("li[data-check]")).toHaveCount(5);
    for (const item of await strip(page).locator("li[data-check]").all()) {
      await expect(item).toContainText("Balances");
      await expect(item.getByRole("link").first()).toBeVisible();
    }
    const words = await flat(page);
    for (const figure of ["RM 486,210.45", "RM 37,265.30", "RM 41,910.00", "RM 52,380.15", "RM 49,120.00"]) expect(words).toContain(figure);
    expect(words).not.toContain("RM 98,240.00"); // the opening check shows its lines, never their sum
    await expect(row(page, "debits-equal-credits").getByRole("link", { name: "Trial balance" })).toHaveAttribute("href", `/${prefix}/reports?view=trial-balance`);
    await expect(row(page, "debits-equal-credits")).toContainText("opens on its own date; this check is at 30 Nov 2026");
    await expect(row(page, "payables-control").getByRole("link", { name: "General ledger" }))
      .toHaveAttribute("href", `/${prefix}/reports?view=general-ledger&fromDate=2026-11-01&toDate=2026-11-30`);
    await expect(row(page, "payables-control").getByRole("link", { name: "Open bills" })).toHaveAttribute("href", `/${prefix}/reports?view=payables-ageing&asOf=2026-11-30`);
    await expect(row(page, "receivables-control").getByRole("link", { name: "Open invoices" })).toHaveAttribute("href", `/${prefix}/reports?view=receivables-ageing&asOf=2026-11-30`);
    await expect(row(page, "bank-balance").getByRole("link", { name: "Reconciliation" })).toHaveAttribute("href", `/${prefix}/reconciliation?period=2026-11`);
    await expect(row(page, "opening-continuity").getByRole("link", { name: "Reconciliation" })).toHaveAttribute("href", `/${prefix}/reconciliation`);
    await page.keyboard.press("Enter");
    await expect(strip(page).locator("details")).not.toHaveAttribute("open");
    expect(writes).toEqual([]);
    expect(problems).toEqual([]);
  });

  test(`${screen}: a planted error of one sen shows the exact amount`, async ({ page }) => {
    await open(page, screen, { books: () => ({ body: PLANTED() }) });
    await expect(toggle(page)).toContainText(/Books differ by RM\s0\.01/);
    await expect(toggle(page)).toContainText("receivables · the other 4 checks agree");
    await expect(toggle(page).locator('[data-state-icon="differs"]')).toBeVisible();
    await toggle(page).click();
    await expect(row(page, "receivables-control")).toContainText("Differs");
    await expect(row(page, "receivables-control")).toContainText(/Difference RM\s0\.01/);
    await expect(row(page, "receivables-control")).toContainText(/RM\s41,910\.01/);
  });

  test(`${screen}: what cannot be checked gives its reason and never a zero`, async ({ page }) => {
    await open(page, screen, { books: () => ({ body: UNCHECKED() }) });
    await expect(toggle(page)).toContainText("Books cannot be checked yet");
    await expect(toggle(page)).toContainText(`3 of 5 agree. Bank: ${NO_STATEMENT} And 1 more reason.`);
    await expect(toggle(page).locator('[data-state-icon="cannot"]')).toBeVisible();
    await toggle(page).click();
    await expect(row(page, "bank-balance")).toContainText("Cannot be checked yet");
    await expect(row(page, "bank-balance")).toContainText(NO_STATEMENT);
    await expect(row(page, "bank-balance").getByText("No figure")).toHaveCount(2);
    expect(await flat(page)).not.toContain("RM 0.00");
  });

  test(`${screen}: loading, then a failure with another go, then the answer`, async ({ page }) => {
    let fail = true;
    await open(page, screen, { books: () => (fail ? { status: 500, wait: 1_500 } : { body: BALANCED() }) });
    await expect(strip(page)).toContainText("Checking the books…");
    await expect(strip(page)).toContainText("Books balance could not be loaded");
    await expect(strip(page)).not.toContainText("checks agree");
    fail = false;
    await strip(page).getByRole("button", { name: "Check again" }).click();
    await expect(toggle(page)).toContainText("all 5 checks agree");
  });

  test(`${screen}: an empty answer is not a balance`, async ({ page }) => {
    await open(page, screen, { books: () => ({ body: { checks: [] } }) });
    await expect(strip(page)).toContainText("No checks came back for November 2026");
    await expect(strip(page)).not.toContainText("Books balance");
  });
}

test("a differing opening balance shows both comparisons and what may explain it", async ({ page }) => {
  await open(page, "home", { books: () => ({ body: DIFFERS_OPENING() }) });
  await toggle(page).click();
  const opening = row(page, "opening-continuity");
  await expect(opening.locator("[data-line]")).toHaveCount(2);
  await expect(opening).toContainText(`What may explain it: ${HINT}`);
  await expect(opening).toContainText("Compared for the bank accounts only");
  await expect(opening).toContainText(/RM\s48,900\.00/);
  await expect(opening).toContainText(/RM\s49,150\.00/);
});

test("at 1440 the account lines sit under the title, their figures in the same columns as the checks above", async ({ page }) => {
  await open(page, "home", { width: 1440, books: () => ({ body: DIFFERS_OPENING() }) });
  await toggle(page).click();
  const left = async (target: Locator) => Math.round((await target.boundingBox())!.x);
  const above = row(page, "debits-equal-credits");
  const line = row(page, "opening-continuity").locator("[data-line]").first();
  expect(await left(line)).toBe(await left(above.locator("b").first()));
  for (const side of [0, 1]) {
    const figure = (of: Locator, label: string) => of.getByText(label, { exact: true });
    const [upper, lower] = [["Debit balances", "Credit balances"], ["Last statement closing balance", "This statement opening balance"]];
    expect(await left(figure(line, lower[side]))).toBe(await left(figure(above, upper[side])));
  }
});

test("the Close page's next month starts closed and never shows the last month's answer", async ({ page }) => {
  const { asked } = await open(page, "close", { books: (period) => (period === "2026-10" ? { body: BALANCED(), wait: 1_500 } : { body: PLANTED() }) });
  await toggle(page).click();
  await page.getByRole("combobox", { name: "Period to close" }).selectOption("2026-10");
  await expect(strip(page)).toContainText("Checking the books…");
  await expect(strip(page)).not.toContainText("Books differ");
  await expect(toggle(page)).toContainText("October 2026 · all 5 checks agree");
  await expect(strip(page).locator("details")).not.toHaveAttribute("open");
  expect(asked).toContain("2026-10");
});

test("Refresh on the Close page reads the checks again", async ({ page }) => {
  let planted = false;
  await open(page, "close", { books: () => ({ body: planted ? PLANTED() : BALANCED() }) });
  await expect(toggle(page)).toContainText("Books balance");
  planted = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(toggle(page)).toContainText("Books differ");
});

test("the strip is under the banner and above the panels, and Edit layout does not move it", async ({ page }) => {
  await open(page, "home", { role: "LOCAL_ADMIN" });
  const banner = (await page.locator('[data-slot="day-banner"]').boundingBox())!;
  const own = (await strip(page).boundingBox())!;
  const first = (await page.locator("[data-widget]").first().boundingBox())!;
  expect(own.y).toBeGreaterThanOrEqual(banner.y + banner.height);
  expect(first.y).toBeGreaterThanOrEqual(own.y + own.height);
  await page.getByRole("button", { name: "Edit layout" }).click();
  await expect(strip(page).locator("[data-control]")).toHaveCount(0);
});

for (const width of [1440, 375]) {
  for (const theme of ["light", "dark"] as const) {
    test(`${width} ${theme}: open and closed, nothing scrolls sideways, the words keep their colour, axe is clean`, async ({ page }) => {
      for (const screen of ["home", "close"] as const) {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await open(page, screen, { width, theme, books: () => ({ body: DIFFERS_OPENING() }) });
        expect(await noSideScroll(page)).toBe(true);
        // A closed strip is a few lines, never a tall block: on a phone a width rule once became its height.
        await expect(toggle(page)).toContainText("Books differ"); // the answer is in, not the loading line
        expect((await strip(page).boundingBox())!.height).toBeLessThanOrEqual(width === 375 ? 130 : 60);
        await toggle(page).click();
        await toggle(page).hover(); // the old dark theme repaints what is under the pointer
        expect(await noSideScroll(page)).toBe(true);
        // The old dark theme paints spans near-white; a state word must keep its own colour in both themes.
        const colours = await strip(page).locator("li[data-check] [data-state-icon] ~ div > b:nth-child(2)")
          .evaluateAll((tags) => tags.map((tag) => getComputedStyle(tag).color));
        expect(new Set(colours).size).toBe(2);
        const found = await new AxeBuilder({ page }).include('[data-slot="books-balance"]').analyze();
        expect(found.violations.map((item) => `${item.id}: ${item.nodes[0]?.target}`)).toEqual([]);
      }
    });
  }
}

test("pictures", async ({ page }) => {
  const folder = process.env.FE14_PICTURES;
  test.skip(!folder, "set FE14_PICTURES to the folder to draw into");
  mkdirSync(folder!, { recursive: true });
  const BEFORE = '[data-slot="books-balance"], div:has(> [data-slot="books-balance"]):not([data-slot="dashboard"]) { display: none !important; }';
  const shot = async (name: string) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
    await page.screenshot({ path: `${folder}/${name}.png` });
  };
  for (const width of [1440, 375]) {
    for (const theme of ["light", "dark"] as const) {
      for (const screen of ["home", "close"] as const) {
        const times = screen === "home" ? [["day", "2026-12-15T05:00:00Z"], ["night", "2026-12-15T14:00:00Z"]] : [["day", DAY]];
        for (const [time, at] of times) {
          await page.unrouteAll({ behavior: "ignoreErrors" });
          await page.clock.setFixedTime(new Date(at));
          await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
          await open(page, screen, { width, theme, books: () => ({ body: DIFFERS_OPENING() }) });
          const name = `${screen}-${time}-${width}-${theme}`;
          await expect(toggle(page)).toContainText("Books differ");
          const hidden = await page.addStyleTag({ content: BEFORE });
          await shot(`before-${name}`);
          await hidden.evaluate((element) => (element as HTMLElement).remove());
          await shot(`after-${name}`);
          await toggle(page).click();
          await strip(page).screenshot({ path: `${folder}/open-${name}.png` });
        }
      }
      for (const [state, books] of [["balances", BALANCED], ["cannot", UNCHECKED]] as const) {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        await open(page, "close", { width, theme, books: () => ({ body: books() }) });
        await expect(toggle(page)).toBeVisible();
        await strip(page).screenshot({ path: `${folder}/closed-${state}-${width}-${theme}.png` });
      }
    }
  }
});
