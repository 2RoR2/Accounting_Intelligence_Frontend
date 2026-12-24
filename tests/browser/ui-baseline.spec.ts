/**
 * UI-01: the visual baseline. Sixteen reference screens, each at 1440 and 375 pixels wide and in the light and the
 * dark theme, compared with the reference images in ui-baseline.spec.ts-snapshots/. Per screen and theme it also
 * runs an axe scan and counts the animations still running with reduced motion set, and compares both with the
 * ceilings in ui-baseline.spec.ts-snapshots/baseline-win32.json: a new axe rule, more failing elements for a rule,
 * or more running animations fails the test.
 *
 * The backend is a fake inside this file (page.route) answering from ui-baseline.fixtures.ts: synthetic data only,
 * no backend or database. The clock is fixed at 15 December 2026, 09:30 in Kuala Lumpur, so greetings, periods and
 * "days ago" do not move. Screenshots are taken with animations off (Playwright's default for toHaveScreenshot).
 *
 *   npm run test:baseline                                   (config: tests/browser/ui-baseline.config.ts)
 *   npm run test:baseline -- --grep "acc-review"            one screen
 *   npm run test:baseline -- --update-snapshots             new references and ceilings, after reading
 *                                                           docs/DESIGN_SYSTEM.md, section 6.3
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

/**
 * `heading`: a screen that first shows a loader for a fixed time (the landing page's opening scene, 1.45 s) settles
 * after the network does, so the test waits for its heading before it measures or takes a picture.
 * `pdf`: a screen with a PDF preview waits, at the wide width, until Chrome's PDF viewer has drawn the page. The
 *   viewer loads late, reads a `blob:` address (so "network idle" does not cover it) and says nothing when it is done.
 * `scrollTo`: a screen that scrolls itself on load (the review focuses its first field to check) lands a pixel apart
 * from run to run. Once it has settled, the test scrolls this element to the top so every run frames it alike.
 */
type Screen = { name: string; url: string; role: Role | null; heading?: RegExp; mask?: string[]; scrollTo?: string; pdf?: boolean };

/** The reference screens (plan 7.1: "16 reference screens at two widths and both themes"). */
const SCREENS: Screen[] = [
  { name: "public-landing", url: "/", role: null, heading: /^Accountants check/ },
  { name: "public-sign-in", url: "/login", role: null },
  { name: "acc-dashboard", url: "/workspace/dashboard", role: "ACCOUNTANT" },
  { name: "acc-documents", url: "/workspace/documents", role: "ACCOUNTANT" },
  { name: "acc-document-review", url: "/workspace/documents/33333333-3333-4333-8333-333333333301", role: "ACCOUNTANT" },
  { name: "acc-ai-inbox", url: "/workspace/ai-inbox", role: "ACCOUNTANT" },
  { name: "acc-quotation-form", url: "/workspace/sales/new?type=quotation", role: "ACCOUNTANT", pdf: true },
  { name: "acc-reconciliation", url: "/workspace/reconciliation", role: "ACCOUNTANT" },
  { name: "acc-records", url: "/workspace/records", role: "ACCOUNTANT" },
  { name: "acc-insights", url: "/workspace/insights", role: "ACCOUNTANT" },
  { name: "admin-today", url: "/company/today", role: "LOCAL_ADMIN" },
  { name: "admin-approvals", url: "/company/approvals", role: "LOCAL_ADMIN" },
  { name: "admin-users", url: "/company/users", role: "LOCAL_ADMIN" },
  { name: "admin-settings", url: "/company/settings", role: "LOCAL_ADMIN" },
  { name: "super-dashboard", url: "/admin/dashboard", role: "SUPER_ADMIN" },
  { name: "super-companies", url: "/admin/tenants", role: "SUPER_ADMIN" },
];
const SIZES = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "375", width: 375, height: 812 },
];
const THEMES = ["light", "dark"] as const;
const NOW = new Date("2026-12-15T01:30:00Z");
const IGNORABLE = [/Download the React DevTools/i, /favicon\.ico/i];
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** True once the preview frame shows a page: mostly white below the viewer's toolbar, with some dark text on it. */
async function previewDrawn(page: Page) {
  const box = await page.locator(".doc-preview-frame").boundingBox();
  if (!box) return false;
  // A clipped page picture, not an element picture: an element picture scrolls the page to it.
  const shot = (await page.screenshot({ clip: { x: box.x, y: box.y, width: box.width, height: 300 } })).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    // 80 to 300 px from the top: under the toolbar, where the heading and the lines of the document are.
    const pixels = context.getImageData(0, 80, image.width, Math.min(220, image.height - 80)).data;
    let white = 0, dark = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const level = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      if (level > 245) white += 1;
      else if (level < 100) dark += 1;
    }
    return white / (pixels.length / 4) > 0.6 && dark > 200;
  }, shot);
}

async function open(page: Page, screen: Screen, theme: (typeof THEMES)[number]) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !IGNORABLE.some((pattern) => pattern.test(message.text()))) problems.push(`console: ${message.text()}`);
  });
  await page.clock.setFixedTime(NOW);
  // Only the top document: the quotation form's PDF preview is a sandboxed frame without storage.
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem("accordai-theme", value);
  }, theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") {
      return screen.role ? route.fulfill({ json: USERS[screen.role] }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } });
    }
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    const reply = answer({ method: request.method(), path, query: url.searchParams, body, role: screen.role ?? undefined });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto(screen.url);
  if (screen.heading) await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.getByText("That request could not be completed.")).toHaveCount(0);
  if (screen.pdf && (page.viewportSize()?.width ?? 0) > 375) {
    await expect.poll(() => previewDrawn(page), { timeout: 30_000, intervals: [250, 500, 1_000] }).toBe(true);
  }
  if (screen.scrollTo) {
    let last = -1;
    await expect.poll(async () => {
      const now = await page.evaluate(() => window.scrollY);
      const settled = now === last;
      last = now;
      return settled;
    }, { intervals: [300] }).toBe(true);
    await page.locator(screen.scrollTo).evaluate((element) => element.scrollIntoView({ block: "start" }));
  }
  return problems;
}

type Ceiling = { animationsRunning: number; axe: Record<string, { impact: string; nodes: number }> };

function readCeilings(path: string): Record<string, Ceiling> {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

for (const screen of SCREENS) {
  test.describe(screen.name, () => {
    for (const theme of THEMES) {
      for (const size of SIZES) {
        test(`${size.name} ${theme}`, async ({ page }) => {
          await page.setViewportSize({ width: size.width, height: size.height });
          const problems = await open(page, screen, theme);
          await expect(page).toHaveScreenshot(`${screen.name}-${size.name}-${theme}.png`, {
            mask: (screen.mask ?? []).map((selector) => page.locator(selector)),
          });
          expect(problems).toEqual([]);
        });
      }
    }

    test.describe("with reduced motion", () => {
      test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });
      for (const theme of THEMES) {
        test(`axe and animations, ${theme}`, async ({ page }, testInfo) => {
          await open(page, screen, theme);
          await page.waitForTimeout(500);
          const running = await page.evaluate(() =>
            document.getAnimations().filter((animation) => animation.playState === "running").length,
          );
          const scan = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
          const actual: Ceiling = {
            animationsRunning: running,
            axe: Object.fromEntries(scan.violations.map((violation) => [violation.id, { impact: violation.impact ?? "unknown", nodes: violation.nodes.length }])),
          };
          testInfo.attachments.push({ name: "measured.json", contentType: "application/json", body: Buffer.from(JSON.stringify(actual, null, 2)) });

          const file = testInfo.snapshotPath("baseline.json");
          const ceilings = readCeilings(file);
          const key = `${screen.name} ${theme}`;
          const expected = ceilings[key];
          if (!expected || testInfo.config.updateSnapshots === "all" || testInfo.config.updateSnapshots === "changed") {
            ceilings[key] = actual;
            mkdirSync(dirname(file), { recursive: true });
            const sorted = Object.fromEntries(Object.entries(ceilings).sort(([a], [b]) => a.localeCompare(b)));
            writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
            testInfo.annotations.push({ type: "ceiling", description: `${key} written to ${file}` });
            return;
          }
          const worse: string[] = [];
          if (actual.animationsRunning > expected.animationsRunning) {
            worse.push(`animations running with reduced motion: ${actual.animationsRunning} > ${expected.animationsRunning}`);
          }
          for (const [rule, found] of Object.entries(actual.axe)) {
            const allowed = expected.axe[rule]?.nodes ?? 0;
            if (found.nodes > allowed) worse.push(`axe ${rule} (${found.impact}): ${found.nodes} elements > ${allowed}`);
          }
          expect(worse, `${key} is worse than its ceiling in ${file}`).toEqual([]);
        });
      }
    });
  });
}
