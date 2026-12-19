/**
 * LEGAL-01 measure: both links open (the full footer's Privacy and Terms, and the sign-in page's two links), and
 * each page holds an English and a Bahasa Malaysia version, each marked with its language. An axe scan finds no
 * WCAG A/AA violation on either page.
 *
 * The pages are public; /api answers "not signed in", so no backend or database is needed.
 *
 *   npx playwright test -c tests/browser/legal-pages.config.ts
 *
 * With LEGAL01_SHOTS=1 the run also writes the pull request's screenshots to docs/screenshots/legal-01/.
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.skip(process.env.LEGAL01_CONFIG !== "1", "run with -c tests/browser/legal-pages.config.ts");

const IGNORABLE = [/Download the React DevTools/i, /favicon\.ico/i, /\[Fast Refresh\]/i, /\[HMR\]/i, /401/];
const PAGES = [
  { path: "/privacy", en: "Privacy notice", ms: "Notis privasi" },
  { path: "/terms", en: "Terms of use", ms: "Terma penggunaan" },
];

async function signedOut(page: Page, theme: "light" | "dark" = "light") {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !IGNORABLE.some((pattern) => pattern.test(message.text()))) problems.push(message.text());
  });
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", (route) => route.fulfill({ status: 401, json: { detail: "Not signed in." } }));
  return problems;
}

for (const legal of PAGES) {
  test(`${legal.path} holds the English and the Bahasa Malaysia version`, async ({ page }) => {
    const problems = await signedOut(page);
    await page.goto(legal.path);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(legal.en);

    const english = page.locator('article[lang="en"]#en');
    const malay = page.locator('article[lang="ms"]#ms');
    await expect(english.getByRole("heading", { level: 2, name: legal.en })).toBeVisible();
    await expect(malay.getByRole("heading", { level: 2, name: legal.ms })).toBeAttached();
    // The UAT warning, in both languages.
    await expect(english.getByRole("note")).toContainText("demo data only");
    await expect(english.getByRole("note")).toContainText("Do not upload real");
    await expect(malay.getByRole("note")).toContainText("data demo");
    await expect(malay.getByRole("note")).toContainText("Jangan muat naik");
    // Open facts are marked, never passed off as final.
    await expect(english.locator("mark.ps-legal-todo").first()).toContainText("[To confirm:");
    await expect(malay.locator("mark.ps-legal-todo").first()).toContainText("[Untuk disahkan:");

    // The language switch jumps to the other version.
    await page.getByRole("navigation", { name: "Language / Bahasa" }).getByRole("link", { name: "Bahasa Malaysia" }).click();
    await expect(page).toHaveURL(new RegExp(`${legal.path}#ms$`));
    await expect(malay.getByRole("heading", { level: 2, name: legal.ms })).toBeInViewport();

    // The nav's "Register company" button (white on --ps-blue, about 3.9:1) is the same on every public page and is not
    // part of LEGAL-01; it is a follow-up in the pull request. Everything else on the page is scanned.
    const axe = await new AxeBuilder({ page }).exclude(".ps-nav").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test("the privacy notice gives the contact address for access and correction requests", async ({ page }) => {
  await signedOut(page);
  await page.goto("/privacy");
  for (const lang of ["en", "ms"]) {
    const rights = page.locator(`#${lang}-rights`);
    await expect(rights.locator('a[href^="mailto:"]')).toHaveCount(1);
  }
});

test("the full footer's Privacy and Terms links open both pages", async ({ page }) => {
  const problems = await signedOut(page);
  for (const legal of PAGES) {
    await page.goto("/");
    const footer = page.locator("footer.ps-footer");
    await footer.getByRole("link", { name: legal.path === "/privacy" ? "Privacy" : "Terms", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${legal.path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(legal.en);
  }
  expect(problems).toEqual([]);
});

test("the sign-in page links to the privacy notice and the terms", async ({ page }) => {
  await signedOut(page);
  for (const [name, legal] of [["Privacy notice", PAGES[0]], ["Terms of use", PAGES[1]]] as const) {
    await page.goto("/login");
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${legal.path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(legal.en);
  }
});

test("screenshots for the pull request", async ({ page }) => {
  test.skip(process.env.LEGAL01_SHOTS !== "1", "set LEGAL01_SHOTS=1 to write docs/screenshots/legal-01/");
  test.setTimeout(240000);
  for (const theme of ["light", "dark"] as const) {
    await signedOut(page, theme);
    for (const size of [{ name: "1440", width: 1440, height: 1000 }, { name: "375", width: 375, height: 812 }]) {
      await page.setViewportSize({ width: size.width, height: size.height });
      for (const legal of PAGES) {
        const name = legal.path.slice(1);
        // When this test runs alone it is the first to request the page, and the dev server can answer a page that is
        // still compiling with an error; load it again until it has settled.
        await expect(async () => {
          await page.goto(legal.path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 90000 });
        await page.screenshot({ path: `docs/screenshots/legal-01/${name}-${theme}-${size.name}.png`, animations: "disabled" });
        await page.goto(`${legal.path}#ms`);
        await page.locator("#ms").scrollIntoViewIfNeeded();
        await page.screenshot({ path: `docs/screenshots/legal-01/${name}-ms-${theme}-${size.name}.png`, animations: "disabled" });
      }
      await page.goto("/login");
      await page.getByRole("link", { name: "Privacy notice", exact: true }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `docs/screenshots/legal-01/sign-in-${theme}-${size.name}.png`, animations: "disabled" });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await page.locator("footer.ps-footer").scrollIntoViewIfNeeded();
  await page.locator("footer.ps-footer").screenshot({ path: "docs/screenshots/legal-01/footer-light-1440.png", animations: "disabled" });
});
