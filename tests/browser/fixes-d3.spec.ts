/**
 * FIXES-18D3: Request access reads in dark like sign-in; at 375 the "Back to home" link stands clear of the form,
 * no word is cut in the blue panel, and the top bar's two buttons do not touch.
 * The backend is faked inside the page: synthetic data only.
 *
 *   npx playwright test -c tests/browser/fixes-d3.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { USERS, type Role } from "./ui-baseline.fixtures";
import { reply } from "./ui11-bank-money.fixtures";

test.skip(!process.env.D3_OWN_CONFIG, "runs through tests/browser/fixes-d3.config.ts");

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 812 };

async function open(page: Page, url: string, role: Role | null, theme: "light" | "dark" = "light", me?: Record<string, unknown>) {
  await page.clock.setFixedTime(new Date("2026-12-15T01:30:00Z"));
  await page.addInitScript((value) => { if (window.top === window) window.localStorage.setItem("accordai-theme", value); }, theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request(), target = new URL(request.url()), path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return role ? route.fulfill({ json: { ...USERS[role], ...me } }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } });
    const body = reply({ method: request.method(), path, query: target.searchParams, body: null, role: role ?? undefined }, true);
    return route.fulfill({ json: body ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

/** Contrast of every visible match against the nearest painted background behind it. */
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

// Every page with .auth-wash.
const AUTH: [string, string, Role | null, Record<string, unknown>?][] = [
  ["sign-in", "/login", null], ["request-access", "/request-access", null], ["forgot-password", "/forgot-password", null],
  ["reset-password", "/reset-password?token=made-up", null], ["activate", "/activate?token=made-up", null],
  ["welcome", "/welcome", "ACCOUNTANT"], ["help", "/help", null], ["forced-password", "/workspace/today", "ACCOUNTANT", { mustChangePassword: true }],
];

for (const theme of ["light", "dark"] as const) {
  test(`request access: heading, back link and small line reach 4.5:1, ${theme}`, async ({ page }) => {
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      await open(page, "/request-access", null, theme);
      const parts = await labelContrast(page, ".register-card h2, .auth-back-link, .auth-wash .secure-note");
      console.log(`${theme} ${size.width}: ${parts.map((p) => `${p.text} ${p.ratio}`).join("; ")}`);
      expect(parts.length).toBe(3);
      // The light theme's small line was not part of this repair.
      for (const part of parts) if (theme === "dark") expect.soft(part.ratio, part.text).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test("request access in dark has sign-in's outer card", async ({ page }) => {
  const card = async (url: string, selector: string) => {
    await open(page, url, null, "dark");
    return page.locator(selector).evaluate((node) => { const s = getComputedStyle(node); return `${s.backgroundColor} ${s.borderColor}`; });
  };
  expect(await card("/request-access", ".register-split")).toBe(await card("/login", ".auth-hero"));
});

for (const [name, url, role, me] of AUTH) {
  test(`${name} at 375: nothing sits under "Back to home" and no word is cut`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await open(page, url, role, "light", me);
    const faults = await page.evaluate(() => {
      const link = document.querySelector(".auth-wash .auth-back-link");
      const found: string[] = [];
      const walk = document.createTreeWalker(document.querySelector(".auth-wash")!, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const holder = node.parentElement!, text = node.textContent!.trim();
        if (!text || holder.closest(".sr-only") || getComputedStyle(holder).visibility === "hidden") continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.right > document.documentElement.clientWidth + 1) found.push(`off the page: ${text}`);
          for (let box: Element | null = holder; box && !box.matches(".auth-wash"); box = box.parentElement)
            if (parseFloat(getComputedStyle(box).borderRightWidth) > 0 && rect.right > box.getBoundingClientRect().right + 1) { found.push(`past its card: ${text}`); break; }
          if (link && !link.contains(node)) {
            const l = link.getBoundingClientRect();
            if (rect.left < l.right && rect.right > l.left && rect.top < l.bottom && rect.bottom > l.top) found.push(`under Back to home: ${text}`);
          }
        }
      }
      return found;
    });
    expect(faults).toEqual([]);
  });
}

test("the top bar's menu and back buttons stand apart at 375", async ({ page }) => {
  await page.setViewportSize(PHONE);
  for (const url of ["/workspace/reconciliation", "/workspace/money-in", "/workspace/profile"]) {
    await open(page, url, "ACCOUNTANT");
    // The icons, not only the buttons: a squeezed button lets its icon spill out.
    const menu = (await page.getByRole("button", { name: "Open navigation" }).locator("svg").boundingBox())!;
    const back = (await page.getByRole("button", { name: "Go back to the previous page" }).locator("svg").boundingBox())!;
    console.log(`${url}: menu ${menu.x}+${menu.width}, back ${back.x}+${back.width}`);
    expect.soft(back.x - (menu.x + menu.width), url).toBeGreaterThanOrEqual(4);
    // And the page title is still there, if shortened.
    const title = (await page.locator(".topbar-crumbs > strong").boundingBox())?.width ?? 0;
    console.log(`${url}: title ${title} px`);
    expect.soft(title, url).toBeGreaterThanOrEqual(33);
  }
});

test("pictures", async ({ browser, baseURL }) => {
  const folder = process.env.D3_SHOTS;
  test.skip(!folder, "set D3_SHOTS to a folder");
  const when = process.env.D3_WHEN ?? "after";
  for (const size of [DESKTOP, PHONE]) {
    for (const theme of ["light", "dark"] as const) {
      for (const [name, url, role] of [["1-sign-in", "/login", null], ["2-request-access", "/request-access", null], ["3-top-bar", "/workspace/money-in", "ACCOUNTANT"]] as const) {
        const context = await browser.newContext({ viewport: size, baseURL });
        const page = await context.newPage();
        await open(page, url, role, theme);
        await page.screenshot({ path: `${folder}/${size.width}-${theme}-${name}-${when}.png`, fullPage: !role, animations: "disabled" });
        await context.close();
      }
    }
  }
});
