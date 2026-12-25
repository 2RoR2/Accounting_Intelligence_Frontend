/**
 * FIX-03: the top bar's breadcrumb and the user's name (plan 9.11). With a five-level path and a forty-character
 * name, at 1440 and 375 pixels and in both themes: the breadcrumb stays on one line and clear of the search box,
 * each crumb shortens with an ellipsis, the whole path is in the page for a screen reader and in a tip on hover and on
 * focus; the name stays on one line, shortens the same way, and the account menu gives it in full.
 *
 * The shell only ever draws three levels (company / section / page), so two more crumbs are added to the real
 * breadcrumb in the page: the rules under test are the stylesheet's, which hold for any number of crumbs.
 * The backend is faked inside the page from ui-baseline.fixtures.ts: synthetic data only.
 *
 *   npx playwright test -c tests/browser/fix03-topbar.config.ts
 *   FIX03_BASE_URL=http://localhost:3099 npx playwright test -c tests/browser/fix03-topbar.config.ts   (a server you started)
 */
import { test, expect, type Page } from "@playwright/test";
import { answer, USERS } from "./ui-baseline.fixtures";

test.skip(!process.env.FIX03_OWN_CONFIG, "runs through tests/browser/fix03-topbar.config.ts");

const NAME = "Nurul Aisyah binti Abdullah Rahman Hakim";
const COMPANY = "Synthetic Trading and Distribution Holdings Sdn Bhd";
const TENANT_NAME = `${COMPANY} — Kuching Office`;
const EMAIL = (USERS.ACCOUNTANT as { email: string }).email;
const EXTRA = ["Supplier bills awaiting the second review", "Fourth quarter of the financial year 2026"];
const SIZES = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "375", width: 375, height: 812 },
];
const THEMES = ["light", "dark"] as const;

async function open(page: Page, theme: (typeof THEMES)[number], long = true) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  const user = long ? { ...USERS.ACCOUNTANT, name: NAME, tenantName: TENANT_NAME } : USERS.ACCOUNTANT;
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: user });
    const reply = answer({ method: request.method(), path, query: url.searchParams, body: null, role: "ACCOUNTANT" });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto("/workspace/documents");
  await expect(page.locator(".topbar-crumbs strong")).toHaveText("All documents", { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return problems;
}

/** Adds two crumbs before the page title, as the shell would draw a deeper path. */
async function deepen(page: Page) {
  await page.locator(".topbar-crumbs").evaluate((nav, labels) => {
    const title = nav.querySelector("strong");
    for (const label of labels) {
      const crumb = document.createElement("span");
      crumb.textContent = label;
      const divider = document.createElement("span");
      divider.className = "crumb-divider";
      divider.setAttribute("aria-hidden", "true");
      divider.textContent = "/";
      nav.insertBefore(crumb, title);
      nav.insertBefore(divider, title);
    }
  }, EXTRA);
}

/** One line, shortened with an ellipsis, and whether it is cut. */
function lineOf(element: Element) {
  const style = getComputedStyle(element);
  const box = element.getBoundingClientRect();
  return {
    text: element.textContent ?? "",
    right: box.right,
    oneLine: box.height <= (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5) * 1.5,
    ellipsis: style.textOverflow === "ellipsis" && style.whiteSpace === "nowrap",
    cut: element.scrollWidth > element.clientWidth + 1,
  };
}

/** Where the breadcrumb ends, where the search box starts, the bar's height and each visible crumb's line. */
async function measure(page: Page) {
  return page.evaluate((lineOfSource) => {
    const line = new Function(`return (${lineOfSource})`)() as typeof lineOf;
    const nav = document.querySelector(".topbar-crumbs") as HTMLElement;
    const searchBox = [...document.querySelectorAll(".global-search-field, .global-search-toggle")]
      .map((element) => element.getBoundingClientRect())
      .find((box) => box.width > 0);
    const crumbs = [...nav.children]
      .filter((child) => !child.matches(".crumb-divider, .crumb-spoken") && child.getBoundingClientRect().width > 0)
      .map((child) => line(child));
    return {
      navRight: nav.getBoundingClientRect().right,
      searchLeft: searchBox ? searchBox.left : Number.POSITIVE_INFINITY,
      topbarHeight: (document.querySelector(".topbar") as HTMLElement).getBoundingClientRect().height,
      crumbs,
    };
  }, lineOf.toString());
}

for (const theme of THEMES) {
  for (const size of SIZES) {
    test(`${size.name} ${theme}: a five-level path and a forty-character name stay on one line`, async ({ page }) => {
      expect(NAME).toHaveLength(40);
      await page.setViewportSize({ width: size.width, height: size.height });
      const problems = await open(page, theme);
      const before = await measure(page);
      await deepen(page);
      const nav = page.getByRole("navigation", { name: "Breadcrumb" });

      // What a screen reader is given (the accessibility tree, so anything display:none is left out). At desktop width
      // that is all five levels, whole. A phone does not draw the parents, so it gets the shell's own three levels.
      const spoken = await nav.ariaSnapshot();
      const parts = size.width >= 761
        ? [COMPANY, "Documents", ...EXTRA, "All documents"]
        : [TENANT_NAME, "Documents", "All documents"];
      for (const part of parts) expect(spoken).toContain(part);
      await expect(nav.locator("strong")).toHaveAttribute("aria-current", "page");

      const after = await measure(page);
      // The breadcrumb never runs under or into the search box, and the top bar keeps its height.
      expect(after.navRight).toBeLessThanOrEqual(after.searchLeft - 8);
      expect(after.topbarHeight).toBe(before.topbarHeight);
      // On a phone the only drawn crumb is the title; .crumb-spoken is 1 px and is left out of the measure.
      // Each crumb on one line, shortened with an ellipsis; at these lengths something is cut.
      expect(after.crumbs.length).toBe(size.width >= 761 ? 5 : 1);
      for (const crumb of after.crumbs) {
        expect(crumb.oneLine, crumb.text).toBe(true);
        // Shortened by its own ellipsis, not clipped by the breadcrumb's edge.
        expect(crumb.right, crumb.text).toBeLessThanOrEqual(after.navRight + 1);
        expect(crumb.ellipsis, crumb.text).toBe(true);
      }
      expect(after.crumbs.some((crumb) => crumb.cut)).toBe(true);

      // The whole path on hover and on focus.
      const tip = page.locator(".crumb-tip");
      await expect(nav).toHaveAttribute("tabindex", "0");
      await nav.hover();
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText(`${TENANT_NAME} / Documents / All documents`);
      await page.mouse.move(size.width / 2, size.height - 20);
      await expect(tip).toBeHidden();
      await nav.focus();
      await expect(tip).toBeVisible();
      const tipBox = await tip.boundingBox();
      expect(tipBox ? tipBox.x + tipBox.width : Number.POSITIVE_INFINITY).toBeLessThanOrEqual(size.width);
      await nav.blur();

      // The name: one line and shortened at desktop width (phones show the initials only, as before).
      const nameLine = page.locator(".profile-text strong");
      if (size.width >= 761) {
        const name = await nameLine.evaluate((element, source) => (new Function(`return (${source})`)() as typeof lineOf)(element), lineOf.toString());
        expect(name.oneLine).toBe(true);
        expect(name.ellipsis).toBe(true);
        expect(name.cut).toBe(true);
        await expect(nameLine).toHaveText(NAME);
        // The account button stays inside the window, and the avatar keeps its circle beside a long name.
        const button = await page.locator(".profile-button").evaluate((element) => ({ right: element.getBoundingClientRect().right, spills: element.scrollWidth > element.clientWidth + 1 }));
        expect(button.right).toBeLessThanOrEqual(size.width);
        expect(button.spills).toBe(false);
        // The avatar keeps its circle beside a long name.
        const avatar = await page.locator(".profile-button > .avatar").boundingBox();
        expect(avatar && Math.abs(avatar.width - avatar.height)).toBeLessThanOrEqual(1);
      } else {
        await expect(nameLine).toBeHidden();
      }
      // The full name in the account menu, and in the button's name for a screen reader.
      await page.getByRole("button", { name: `Account menu for ${NAME}` }).click();
      const who = page.locator(".profile-menu-who");
      await expect(who).toBeVisible();
      await expect(who).toContainText(NAME);
      await expect(who.locator("small")).toHaveText(EMAIL);
      const menu = await who.evaluate((element) => ({ right: element.getBoundingClientRect().right, scrolls: element.scrollWidth > element.clientWidth + 1 }));
      expect(menu.right).toBeLessThanOrEqual(size.width);
      expect(menu.scrolls).toBe(false);

      expect(problems).toEqual([]);
    });
  }
}

for (const theme of THEMES) {
  test(`1440 ${theme}: a name that fits is not shortened`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const problems = await open(page, theme, false);
    const name = await page.locator(".profile-text strong").evaluate((element) => ({
      cut: element.scrollWidth > element.clientWidth + 1,
      height: element.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(element).lineHeight),
    }));
    expect(name.cut).toBe(false);
    expect(name.height).toBeLessThanOrEqual(name.lineHeight * 1.5);
    expect(problems).toEqual([]);
  });
}

// Between the two baseline widths the bar has the least room: nothing may overlap or push the page sideways.
for (const width of [761, 900, 1024, 1200]) {
  test(`${width}: the long path and name stay clear of the search box`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const problems = await open(page, "light");
    await deepen(page);
    const after = await measure(page);
    expect(after.navRight).toBeLessThanOrEqual(after.searchLeft - 8);
    const right = await page.locator(".profile-button").evaluate((element) => element.getBoundingClientRect().right);
    expect(right).toBeLessThanOrEqual(width);
    expect(problems).toEqual([]);
  });
}

// The audit log is one company's, so the Super Admin's bell never asks for it. It counts what was sent to them, and says so
// when that could not be loaded: an empty bell must not pass for "nothing happened".
async function openAsSuperAdmin(page: Page, notifications?: { status: number; json: unknown }) {
  const problems: string[] = [], asked: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    asked.push(path);
    if (path === "/api/auth/me") return route.fulfill({ json: USERS.SUPER_ADMIN });
    if (path === "/api/notifications" && notifications) return route.fulfill(notifications);
    const reply = answer({ method: request.method(), path, query: url.searchParams, body: null, role: "SUPER_ADMIN" });
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin/dashboard");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Open notifications" }).click();
  return { problems, asked, bell: page.getByRole("dialog", { name: "Notifications" }) };
}

test("a Super Admin's bell counts their unread notifications and never asks for the audit log", async ({ page }) => {
  const sent = [{ id: "n1", title: "SAMPLE unread", read: false }, { id: "n2", title: "SAMPLE read", read: true }]
    .map((item) => ({ ...item, type: "SAMPLE", message: "SAMPLE message", resource: null, createdAt: "2026-12-15T00:55:00+00:00" }));
  const { problems, asked, bell } = await openAsSuperAdmin(page, { status: 200, json: sent });
  await expect(bell.locator(".notification-item")).toHaveCount(2);
  await expect(page.locator(".notification-badge")).toHaveText("1");
  await expect(page.locator(".sidebar a", { hasText: "Pending Approvals" }).locator(".nav-count")).toHaveText(/^[1-9]/);
  expect(asked).not.toContain("/api/audit");
  expect(problems).toEqual([]);
});

for (const [name, reply, words] of [
  ["none were sent", { status: 200, json: [] }, "You have no notifications."],
  ["they could not be loaded", { status: 500, json: { detail: "Synthetic failure." } }, "Your notifications could not be loaded."],
] as const) {
  test(`a Super Admin's bell says it when ${name}`, async ({ page }) => {
    const { bell } = await openAsSuperAdmin(page, reply);
    await expect(bell).toContainText(words);
    await expect(page.locator(".notification-badge")).toHaveCount(0);
  });
}
