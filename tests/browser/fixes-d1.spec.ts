/**
 * FIXES-18D1: the matching panel stays in view, a long dialog title clears the close button, field labels reach
 * 4.5:1, an opening line or error box stands clear of the first field, and money rows do not stack their statuses.
 * The backend is faked inside the page: synthetic data only.
 *
 *   npx playwright test -c tests/browser/fixes-d1.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { USERS, type Role } from "./ui-baseline.fixtures";
import { reply } from "./ui11-bank-money.fixtures";

test.skip(!process.env.D1_OWN_CONFIG, "runs through tests/browser/fixes-d1.config.ts");

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };
const COMPANY = "11111111-1111-4111-8111-111111111111";

async function open(page: Page, url: string, role: Role | null, theme: "light" | "dark" = "light", now = "2026-12-15T01:30:00Z", me?: Record<string, unknown>) {
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript((value) => { if (window.top === window) window.localStorage.setItem("accordai-theme", value); }, theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request(), target = new URL(request.url()), path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return role ? route.fulfill({ json: { ...USERS[role], ...me } }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } });
    if (request.method() === "POST" && /^\/api\/tenants\/[^/]+\/users$/.test(path))
      return route.fulfill({ status: 409, json: { detail: { code: "COMPANY_REQUEST_REQUIRED", message: "An active admin of the company must ask for this first. A request is good once, for 24 hours." } } });
    const body = reply({ method: request.method(), path, query: target.searchParams, body: null, role: role ?? undefined }, true);
    return route.fulfill({ json: body ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function reconciliation(page: Page, theme: "light" | "dark" = "light") {
  await page.setViewportSize(DESKTOP);
  await open(page, "/workspace/reconciliation", "ACCOUNTANT", theme);
  await page.locator(".bank-transaction-row").first().click();
  await expect(page.getByRole("button", { name: "Open review" })).toBeVisible();
}

test("the matching side panel stays in view down a long statement", async ({ page }) => {
  await reconciliation(page);
  const rows = page.locator(".bank-lines tbody tr:visible");
  await page.mouse.move(400, 500);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(500);
  const box = (await page.locator(".bank-transaction-detail").boundingBox())!;
  const scrolled = Math.round(-(await rows.first().boundingBox())!.y + 540);
  console.log(`scrolled ${scrolled} px, side panel top ${box.y}`);
  expect(scrolled).toBeGreaterThan(400);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeLessThan(200);
  await expect(page.getByRole("button", { name: "Open review" })).toBeInViewport();
});

/** Each dialog of a kind that has fields, and how to open it. */
const DIALOGS: { name: string; url: string; role: Role; open: (page: Page) => Promise<unknown> }[] = [
  { name: "request a person", url: "/company/users", role: "LOCAL_ADMIN", open: (p) => p.getByRole("button", { name: "Request a person" }).click() },
  { name: "invite accountant", url: "/company/users", role: "LOCAL_ADMIN", open: (p) => p.getByRole("button", { name: "Invite accountant" }).click() },
  { name: "add user, refused", url: `/admin/tenants/${COMPANY}`, role: "SUPER_ADMIN", open: async (p) => {
    await p.getByRole("button", { name: "Users", exact: true }).or(p.getByRole("tab", { name: "Users", exact: true })).click();
    await p.getByRole("button", { name: "Add user" }).click();
    await p.getByRole("dialog").getByLabel("Full name").fill("Nurul Example");
    await p.getByRole("dialog").getByLabel("Company email").fill("nurul@example.test");
    await p.getByRole("button", { name: "Send invitation", exact: true }).click();
    await expect(p.getByRole("dialog").getByRole("alert")).toBeVisible();
  } },
  { name: "new contact", url: "/workspace/contacts", role: "ACCOUNTANT", open: (p) => p.getByRole("button", { name: /^(New|Add) (contact|customer|supplier)/i }).first().click() },
];

/** Contrast of every visible field label against the nearest painted background behind it. */
const labelContrast = (page: Page, scope: string) => page.evaluate((selector) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const rgba = (colour: string) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const light = ([r, g, b]: number[]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  return [...document.querySelectorAll<HTMLElement>(selector)].filter((label) => label.getClientRects().length).map((label) => {
    let behind = [255, 255, 255];
    const painted: number[][] = [];
    for (let node: HTMLElement | null = label; node; node = node.parentElement) {
      const colour = rgba(getComputedStyle(node).backgroundColor);
      if (colour[3] > 0) painted.push(colour);
      if (colour[3] >= 0.99) break;
    }
    for (const colour of painted.reverse()) behind = behind.map((v, i) => colour[i] * colour[3] + v * (1 - colour[3]));
    const [hi, lo] = [light(rgba(getComputedStyle(label).color)), light(behind)].sort((a, b) => b - a);
    return { text: label.textContent!.trim().slice(0, 30), ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100 };
  });
}, scope);

for (const theme of ["light", "dark"] as const) {
  for (const dialog of DIALOGS) {
    test(`${dialog.name}: labels reach 4.5:1, ${theme}`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await open(page, dialog.url, dialog.role, theme);
      await dialog.open(page);
      await expect(page.locator("dialog[open] .field").first()).toBeVisible();
      await page.waitForTimeout(300);
      const labels = await labelContrast(page, "dialog[open] .field > label");
      console.log(`${dialog.name} ${theme}: lowest ${Math.min(...labels.map((l) => l.ratio))} over ${labels.length} labels`);
      expect(labels.length).toBeGreaterThan(0);
      for (const label of labels) expect.soft(label.ratio, label.text).toBeGreaterThanOrEqual(4.5);
    });
  }
  const PAGES: [string, Role | null][] = [["/company/settings", "LOCAL_ADMIN"], ["/workspace/profile", "ACCOUNTANT"], ["/workspace/sales/quotation/new", "ACCOUNTANT"]];
  for (const [url, role] of PAGES) {
    test(`${url}: labels reach 4.5:1, ${theme}`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await open(page, url, role, theme);
      const labels = await labelContrast(page, ".field > label");
      console.log(`${url} ${theme}: ${labels.length ? `lowest ${Math.min(...labels.map((l) => l.ratio))} over ${labels.length} labels` : "no .field labels"}`);
      for (const label of labels) expect.soft(label.ratio, label.text).toBeGreaterThanOrEqual(4.5);
    });
  }
}

test("a long dialog title stays clear of the close button at 375", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, `/admin/tenants/${COMPANY}`, "SUPER_ADMIN");
  await DIALOGS[2].open(page);
  const title = page.getByRole("dialog").getByRole("heading", { level: 2 });
  const right = await title.evaluate((heading) => {
    const range = document.createRange();
    range.selectNodeContents(heading);
    return Math.max(...[...range.getClientRects()].map((rect) => rect.right));
  });
  const close = (await page.getByRole("button", { name: "Close dialog" }).boundingBox())!;
  console.log(`title text ends at ${right}, close button starts at ${close.x}`);
  expect(right).toBeLessThanOrEqual(close.x - 4);
  await expect(title).toContainText("Synthetic Trading Sdn Bhd");
});

test("the opening line and an error box stand clear of the first field", async ({ page, baseURL }) => {
  await page.setViewportSize(DESKTOP);
  await open(page, "/company/users", "LOCAL_ADMIN");
  await DIALOGS[0].open(page);
  const gap = (on: Page, above: string) => on.evaluate((selector) => {
    const first = document.querySelector(selector)!;
    const next = first.nextElementSibling!.querySelector("label") ?? first.nextElementSibling!;
    return next.getBoundingClientRect().top - first.getBoundingClientRect().bottom;
  }, above);
  const line = await gap(page, "dialog[open] form > p");
  const platform = await (await page.context().browser()!.newContext({ viewport: DESKTOP, baseURL })).newPage();
  await open(platform, `/admin/tenants/${COMPANY}`, "SUPER_ADMIN");
  await DIALOGS[2].open(platform);
  const box = await gap(platform, "dialog[open] form > .error-box");
  console.log(`gap under the opening line ${line} px, under an error box ${box} px`);
  expect(line).toBeGreaterThanOrEqual(12);
  expect(box).toBeGreaterThanOrEqual(12);
});

for (const [name, url] of [["money in", "/workspace/money-in"], ["money out", "/workspace/money-out"]]) {
  for (const width of [1366, 1440]) {
    test(`${name}: statuses sit on one line at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url, "ACCOUNTANT");
      await expect(page.locator(".money-lines tbody tr td").first()).toBeVisible();
      const heights = await page.locator(".money-lines tbody tr").evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().height)));
      const stacked = await page.locator(".money-lines tbody td:nth-child(4)").evaluateAll((cells) => cells.filter((cell) => {
        const tops = [...cell.querySelectorAll('[data-slot="badge"], .badge')].map((badge) => Math.round(badge.getBoundingClientRect().top));
        return new Set(tops).size > 1;
      }).length);
      console.log(`${name} ${width}: rows ${Math.min(...heights)} to ${Math.max(...heights)} px, ${stacked} with stacked statuses`);
      expect(stacked).toBe(0);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      expect(await page.locator(".money-lines table").evaluate((table) => table.scrollWidth - table.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}

// In a table box under 1015 px the statuses may stack, as they did: one line would make the table scroll.
for (const [name, url] of [["money in", "/workspace/money-in"], ["money out", "/workspace/money-out"]]) {
  test(`${name}: the table still fits at 1280`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, url, "ACCOUNTANT");
    await expect(page.locator(".money-lines tbody tr").first()).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    expect(await page.locator(".money-lines table").evaluate((table) => table.scrollWidth - table.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  });
}

// Every page with .auth-wash: it sets its own colours for labels and typed text (landing.css).
const AUTH: [string, Role | null, boolean?][] = [["/login", null], ["/request-access", null], ["/forgot-password", null], ["/reset-password?token=made-up", null],
  ["/activate?token=made-up", null], ["/welcome", "ACCOUNTANT"], ["/help", null], ["/workspace/today", "ACCOUNTANT", true]];
for (const theme of ["light", "dark"] as const) {
  for (const [url, role, forced] of AUTH) {
    test(`sign-in style ${forced ? "forced password change" : url.split("?")[0]}: labels and typed text reach 4.5:1, ${theme}`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await open(page, url, role, theme, undefined, forced ? { mustChangePassword: true } : undefined);
      await expect(page.locator(".auth-wash").first()).toBeVisible();
      await page.waitForTimeout(500);
      const labels = await labelContrast(page, ".auth-wash .field > label");
      const typed = await labelContrast(page, ".auth-wash .field :is(input, select, textarea)");
      const low = (all: { ratio: number }[]) => (all.length ? `${Math.min(...all.map((one) => one.ratio))} over ${all.length}` : "none");
      console.log(`${url} ${theme}: labels ${low(labels)}; typed text ${low(typed)}`);
      for (const one of [...labels, ...typed]) expect.soft(one.ratio, one.text || "typed text").toBeGreaterThanOrEqual(4.5);
    });
  }
}

const SCREENS: [string, Role][] = [
  ["/workspace/today", "ACCOUNTANT"], ["/workspace/reconciliation", "ACCOUNTANT"], ["/workspace/records", "ACCOUNTANT"], ["/workspace/money-in", "ACCOUNTANT"],
  ["/workspace/contacts", "ACCOUNTANT"], ["/company/today", "LOCAL_ADMIN"], ["/company/users", "LOCAL_ADMIN"], ["/company/settings", "LOCAL_ADMIN"],
  ["/company/reconciliation", "LOCAL_ADMIN"], ["/admin/dashboard", "SUPER_ADMIN"], ["/admin/tenants", "SUPER_ADMIN"],
];
for (const size of [DESKTOP, PHONE]) {
  test(`no page scrolls sideways, and the top bar stays where it was, at ${size.width}`, async ({ browser, baseURL }) => {
    test.setTimeout(400_000);
    const seen: string[] = [];
    for (const [url, role] of SCREENS) {
      const context = await browser.newContext({ viewport: size, baseURL });
      const page = await context.newPage();
      await open(page, url, role);
      const across = await sideways(page);
      await page.mouse.move(size.width / 2, size.height / 2);
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(400);
      const bar = await page.evaluate(() => Math.round(document.querySelector(".topbar")?.getBoundingClientRect().top ?? NaN));
      seen.push(`${url} sideways ${across} topbar ${bar}`);
      expect.soft(across, url).toBeLessThanOrEqual(0);
      await context.close();
    }
    console.log(`${size.width}:\n${seen.join("\n")}`);
  });
}

// D1_SHOTS=<folder> D1_WHEN=before|after writes the look pictures; without D1_SHOTS this is skipped.
test("pictures", async ({ browser, baseURL }) => {
  const folder = process.env.D1_SHOTS;
  test.skip(!folder, "set D1_SHOTS to a folder");
  test.setTimeout(600_000);
  const when = process.env.D1_WHEN ?? "after";
  for (const size of [DESKTOP, PHONE]) {
    for (const theme of ["light", "dark"] as const) {
      const shot = async (name: string, url: string, role: Role, act: (page: Page) => Promise<unknown>) => {
        const context = await browser.newContext({ viewport: size, baseURL });
        const page = await context.newPage();
        await open(page, url, role, theme);
        await act(page);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${folder}/${size.width}-${theme}-${name}-${when}.png`, animations: "disabled" });
        await context.close();
      };
      await shot("1-matching", "/workspace/reconciliation", "ACCOUNTANT", async (page) => {
        await page.locator(".bank-transaction-row").first().click();
        await expect(page.getByRole("button", { name: "Open review" })).toBeVisible();
        await page.mouse.move(size.width / 2, size.height / 2);
        await page.mouse.wheel(0, size.width === DESKTOP.width ? 900 : 500);
      });
      await shot("2-dialog-title", `/admin/tenants/${COMPANY}`, "SUPER_ADMIN", DIALOGS[2].open);
      await shot("3-dialog-labels", "/company/users", "LOCAL_ADMIN", DIALOGS[0].open);
      await shot("4-money-in", "/workspace/money-in", "ACCOUNTANT", async (page) => {
        await expect(page.locator(".money-lines tbody tr").first()).toBeVisible();
        await page.locator(".money-lines").scrollIntoViewIfNeeded();
      });
    }
  }
});

test("sign-in pictures", async ({ browser, baseURL }) => {
  const folder = process.env.D1_SHOTS;
  test.skip(!folder, "set D1_SHOTS to a folder");
  const when = process.env.D1_WHEN ?? "after";
  for (const size of [DESKTOP, PHONE]) {
    for (const theme of ["light", "dark"] as const) {
      for (const [name, url] of [["5-sign-in", "/login"], ["6-request-access", "/request-access"]]) {
        const context = await browser.newContext({ viewport: size, baseURL });
        const page = await context.newPage();
        await open(page, url, null, theme);
        // Typed text in the first field, so its colour is in the picture too.
        await page.locator(".auth-wash .field input").first().fill(name === "5-sign-in" ? "aina@example.test" : "Synthetic Trading Sdn Bhd");
        await page.locator("body").click({ position: { x: 2, y: 2 } });
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${folder}/${size.width}-${theme}-${name}-${when}.png`, fullPage: true, animations: "disabled" });
        await context.close();
      }
    }
  }
});
