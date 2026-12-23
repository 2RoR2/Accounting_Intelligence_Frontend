/**
 * UI-06: the shell and the page template. The plan's measure (line 712): "On a 390 by 812 phone the dashboard's
 * first task starts within 600 px". Also: the sidebar and the top bar are flat (opaque, no gradient, no blur), the
 * page header shows no eyebrow, the phone menu does not move under reduced motion, and screenshots of the shell
 * light and dark at 1440, 390 and 375 (written to this run's output folder, not compared).
 *
 *   npx playwright test -c tests/browser/ui06-roles.config.ts ui06-shell
 */
import { test, expect, type Page } from "@playwright/test";
import type { Role } from "./ui-baseline.fixtures";
import { fakeBackend } from "./ui06-fake-backend";

const DASHBOARDS: [Role, string][] = [["ACCOUNTANT", "/workspace/dashboard"], ["LOCAL_ADMIN", "/company/today"]];
const THEMES = ["light", "dark"] as const;

// Only through tests/browser/ui06-roles.config.ts (a production build with a faked backend).
test.skip(!process.env.UI06_OWN_CONFIG, "run with: npx playwright test -c tests/browser/ui06-roles.config.ts");

async function open(page: Page, role: Role, url: string, theme: (typeof THEMES)[number] = "light") {
  await fakeBackend(page, role, true, theme);
  await page.goto(url);
  await expect(page.locator("main h1").first()).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

for (const [role, url] of DASHBOARDS) {
  test(`${role}: on a 390 by 812 phone the dashboard's first task starts within 600 px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 812 });
    await open(page, role, url);
    const first = page.locator('main [data-slot="attention-row"]').first();
    await expect(first).toBeVisible();
    const top = await first.evaluate((element) => Math.round(element.getBoundingClientRect().top + window.scrollY));
    testInfo.annotations.push({ type: "measure", description: `${role} first task at ${top} px` });
    console.log(`UI-06 measure: ${role} ${url} first task starts at ${top} px (390 by 812)`);
    expect(top).toBeLessThanOrEqual(600);
  });
}

for (const theme of THEMES) {
  test(`${theme}: the sidebar and the top bar are flat: opaque, no gradient, no blur`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, "ACCOUNTANT", "/workspace/dashboard", theme);
    for (const selector of ["aside.sidebar", ".app-main > header", "aside.sidebar .workspace-label"]) {
      const style = await page.locator(selector).first().evaluate((element) => {
        const computed = getComputedStyle(element);
        // rgb(r, g, b) is opaque; rgba(r, g, b, a) and rgb(r g b / a) carry the alpha fourth.
        const parts = computed.backgroundColor.match(/[\d.]+/g) ?? [];
        return { image: computed.backgroundImage, blur: computed.backdropFilter, color: computed.backgroundColor, alpha: parts.length === 4 ? Number(parts[3]) : 1 };
      });
      expect(style.image, `${selector} background-image`).toBe("none");
      expect(["none", ""], `${selector} backdrop-filter`).toContain(style.blur);
      expect(style.alpha, `${selector} ${style.color}`).toBe(1);
    }
    // A hovered menu entry is not blurred either.
    const entry = page.locator("aside nav .nav-item").first();
    await entry.hover();
    expect(["none", ""]).toContain(await entry.evaluate((element) => getComputedStyle(element).backdropFilter));
  });
}

test("the page header shows no eyebrow: the title comes first", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Reconciliation passed eyebrow="BANKING" above "Bank reconciliation" (plan 3.4).
  await open(page, "ACCOUNTANT", "/workspace/reconciliation");
  const header = page.locator('[data-slot="page-header"]').first();
  await expect(header.locator("h1")).toHaveText(/reconciliation/i);
  await expect(header.locator(".eyebrow")).toHaveCount(0);
  await expect(header).not.toContainText("BANKING");
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("the phone menu opens and closes without moving", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 812 });
    await open(page, "ACCOUNTANT", "/workspace/dashboard");
    await page.getByRole("button", { name: "Open navigation" }).click();
    const aside = page.locator("aside.sidebar");
    await expect(aside).toBeVisible();
    const moving = await page.evaluate(() => document.getAnimations().filter((animation) => {
      const target = (animation.effect as KeyframeEffect | null)?.target as Element | null;
      return animation.playState === "running" && target?.closest("aside.sidebar, .app-main > header, .nav-backdrop");
    }).length);
    expect(moving).toBe(0);
    // Nothing on the menu transitions: no property is transitioned, or every duration is (near) zero.
    const transition = await aside.evaluate((element) => {
      const computed = getComputedStyle(element);
      return { property: computed.transitionProperty, longest: Math.max(...computed.transitionDuration.split(",").map((value) => parseFloat(value))) };
    });
    expect(transition.property === "none" || transition.longest <= 0.01, JSON.stringify(transition)).toBe(true);
  });
});

for (const theme of THEMES) {
  for (const [width, height] of [[1440, 1000], [390, 812], [375, 812]] as const) {
    test(`screenshots of the shell, ${theme} ${width}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      for (const [role, url] of [...DASHBOARDS, ["SUPER_ADMIN", "/admin/dashboard"], ["ACCOUNTANT", "/workspace/reconciliation"]] as [Role, string][]) {
        await open(page, role, url, theme);
        const name = `ui06-${url.split("/").filter(Boolean).join("-")}-${width}-${theme}.png`;
        await page.screenshot({ path: testInfo.outputPath(name), animations: "disabled" });
        if (width < 761) {
          await page.getByRole("button", { name: "Open navigation" }).click();
          await expect(page.locator("aside.sidebar")).toBeVisible();
          await page.screenshot({ path: testInfo.outputPath(name.replace(".png", "-menu.png")), animations: "disabled" });
        }
      }
    });
  }
}
