/**
 * UI-08: the document review page. The backend is a fake inside this file (page.route) built on the UI-01 fixtures:
 * synthetic data only, no backend or database.
 *
 *   npx playwright test tests/browser/ui08-review.spec.ts
 *
 * UI08_SHOTS=<folder> also writes the sign-off pictures there (UI08_SCROLL=1 frames the old page as the baseline did).
 */
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { answer, USERS } from "./ui-baseline.fixtures";

const ID = "33333333-3333-4333-8333-333333333301";

type Scenario = "clean" | "failed" | "submitted" | "approved";
type Options = { scenario: Scenario; role?: "ACCOUNTANT" | "LOCAL_ADMIN"; theme?: "light" | "dark"; missingFile?: boolean };
/** Every write the page made, in order, as "METHOD /path". */
type Calls = string[];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function open(page: Page, { scenario, role, theme = "light", missingFile = false }: Options) {
  const calls: Calls = [];
  const user = role ?? (scenario === "submitted" ? "LOCAL_ADMIN" : "ACCOUNTANT");
  const state = {
    revision: 3, fixed: scenario !== "failed", missingFile,
    status: scenario === "submitted" ? "IN_REVIEW" : scenario === "approved" ? "VALIDATED" : scenario === "clean" ? "EXTRACTED" : "EXCEPTION",
    values: {} as Record<string, string>,
  };
  await page.clock.setFixedTime(new Date("2026-12-15T01:30:00Z"));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    const method = request.method();
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[user] });
    const sub = path.startsWith(`/api/documents/${ID}`) ? path.slice(`/api/documents/${ID}`.length).replace(/^\//, "") : null;
    if (method !== "GET") {
      calls.push(`${method} ${path.replace(ID, ":id")}`);
      if (sub?.startsWith("extraction/") && method === "PATCH") {
        state.values[decodeURIComponent(sub.slice("extraction/".length))] = request.postDataJSON().value;
        state.fixed = false;
        return route.fulfill({ json: { contentRevision: ++state.revision } });
      }
      if (sub === "revalidate") { state.fixed = true; state.status = "EXTRACTED"; }
      if (sub === "review") state.status = "IN_REVIEW";
      if (sub === "review/decision") state.status = "VALIDATED";
      return route.fulfill({ json: {} });
    }
    if (sub === "file" && state.missingFile) return route.fulfill({ status: 404, json: { detail: "The original file is missing." } });
    const reply = answer({ method, path, query: url.searchParams, body: null, role: user }) as Json;
    if (reply?.__raw) return route.fulfill({ contentType: reply.__raw.contentType, body: reply.__raw.body });
    let json: Json = reply === undefined ? [] : structuredClone(reply);
    if (sub === "") json = { ...json, status: state.status, contentRevision: state.revision };
    if (sub === "extraction") {
      json.contentRevision = state.revision;
      for (const field of json.fields) {
        if (field.key in state.values) {
          Object.assign(field, { value: state.values[field.key], currentValue: state.values[field.key], correctedBy: (USERS.ACCOUNTANT as Json).id, correctedByName: "Aina Rahman", correctedAt: "2026-12-15T01:30:00Z", reviewSignal: "verified", evidenceStatus: "human_corrected", warnings: [] });
        } else if (scenario !== "failed" && field.reviewSignal !== "missing") {
          Object.assign(field, { reviewSignal: "verified", evidenceStatus: "source_backed", confirmationRequired: false, reviewRequired: false, warnings: [] });
        }
      }
    }
    if (sub === "validation") {
      json.contentRevision = state.revision;
      if (state.fixed) {
        json.results = json.results.map((item: Json) => ({ ...item, result: "PASSED", preventsApproval: false, message: item.result === "PASSED" ? item.message : "Checked." }));
        Object.assign(json, { validationStatus: "PASS", validationPassed: true, reviewRequired: false, passed: json.results.length, warnings: 0, failed: 0, blocking: false, transactionAnomaly: null });
      }
    }
    if (sub === "reviews" && (scenario === "submitted" || scenario === "approved")) {
      json = { submissions: [{ id: "77777777-7777-4777-8777-777777777701", submittedBy: (USERS.ACCOUNTANT as Json).id, decision: "SUBMITTED", note: "Ready for approval", createdAt: "2026-12-12T03:20:00Z" }], decisions: [] };
    }
    if (path === "/api/records") json = [];
    return route.fulfill({ json });
  });
  await page.goto(`/${user === "LOCAL_ADMIN" ? "company" : "workspace"}/documents/${ID}`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
  return { calls, state };
}

const SHOTS = process.env.UI08_SHOTS;
test.describe("sign-off pictures", () => {
  test.skip(!SHOTS, "set UI08_SHOTS to a folder to write them");
  const pairs: Array<{ name: string; scenario: Scenario; width: number; height: number }> = [
    { name: "1-clean-1440", scenario: "clean", width: 1440, height: 900 },
    { name: "2-failed-check-1440", scenario: "failed", width: 1440, height: 900 },
    { name: "3-admin-submitted-1440", scenario: "submitted", width: 1440, height: 900 },
    { name: "4-fields-375", scenario: "failed", width: 375, height: 812 },
  ];
  for (const pair of pairs) for (const theme of ["light", "dark"] as const) {
    test(`${pair.name} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: pair.width, height: pair.height });
      await open(page, { scenario: pair.scenario, theme });
      await page.waitForTimeout(1500);
      if (process.env.UI08_SCROLL) await page.locator(".review-toolbar").evaluate((element) => element.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${SHOTS}/${pair.name}-${theme}.png`, animations: "disabled" });
    });
  }
});

const bar = (page: Page) => page.getByRole("group", { name: "Review actions" });
const noPageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
/** Primary-looking buttons in the action bar. */
const mainButtons = (page: Page) => bar(page).locator("button.btn.primary");

async function fitsOneScreen(page: Page) {
  expect(await noPageScroll(page), "the page scrolls").toBeLessThanOrEqual(0);
  for (const part of [page.locator(".review-doc"), page.locator(".review-pane"), bar(page)]) {
    await expect(part).toBeInViewport({ ratio: 0.99 });
  }
}

test.describe("done when", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("1: a clean bill is submitted and approved without scrolling the page", async ({ page }) => {
    const accountant = await open(page, { scenario: "clean" });
    await fitsOneScreen(page);
    await bar(page).getByRole("button", { name: /Save, check and submit/ }).click();
    await expect.poll(() => accountant.calls).toContain("POST /api/documents/:id/review");

    const second = await page.context().newPage();
    await second.setViewportSize({ width: 1440, height: 900 });
    const admin = await open(second, { scenario: "submitted" });
    await fitsOneScreen(second);
    await bar(second).getByRole("button", { name: "Approve document" }).click();
    await expect.poll(() => admin.calls).toContain("POST /api/documents/:id/review/decision");
  });

  test("1 and 2: a failed check is said once, fixed and submitted without scrolling the page", async ({ page }) => {
    const { calls } = await open(page, { scenario: "failed" });
    await fitsOneScreen(page);
    await expect(page.getByText(/3\.8 times this supplier's usual bill \(median/)).toHaveCount(1);
    await expect(page.getByText(/Unusual amount/)).toHaveCount(1);
    await bar(page).getByRole("button", { name: /^Fix/ }).click();
    await expect(page.getByRole("tab", { name: /Checks/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("[data-check]:focus")).toContainText("Unusual amount");
    await page.getByRole("tab", { name: "Review" }).click();

    // A blocked form's main button saves and checks; it never submits (question 3).
    await page.getByLabel("Total Amount", { exact: true }).or(page.getByLabel("Total", { exact: true })).first().fill("1320.00");
    await bar(page).getByRole("button", { name: "Save and check again" }).click();
    await expect.poll(() => calls).toContain("POST /api/documents/:id/revalidate");
    expect(calls).not.toContain("POST /api/documents/:id/review");
    await expect(bar(page).getByRole("button", { name: /Save, check and submit/ })).toBeVisible();
    await expect(page.getByText(/Unusual amount/)).toHaveCount(0);
    await fitsOneScreen(page);
    await bar(page).getByRole("button", { name: /Save, check and submit/ }).click();
    await expect.poll(() => calls).toContain("POST /api/documents/:id/review");
  });

  for (const [scenario, role, count] of [["clean", "ACCOUNTANT", 1], ["failed", "ACCOUNTANT", 1], ["submitted", "LOCAL_ADMIN", 1], ["approved", "ACCOUNTANT", 0], ["approved", "LOCAL_ADMIN", 0]] as const) {
    test(`3: ${scenario} as ${role} has ${count} main button`, async ({ page }) => {
      await open(page, { scenario, role });
      await expect(bar(page)).toBeVisible();
      await expect(mainButtons(page)).toHaveCount(count);
      if (!count) await expect(bar(page)).toContainText("Approved. It can no longer be edited.");
    });
  }

  for (const scenario of ["clean", "failed", "submitted"] as const) {
    test(`4: no bordered box inside another in the fields pane (${scenario})`, async ({ page }) => {
      await open(page, { scenario });
      const nested = await page.locator(".review-pane").evaluate((pane) => {
        // A box has a border on all four sides; a hairline between rows is not one. Controls are not boxes.
        const boxed = (element: Element) => {
          const style = getComputedStyle(element);
          return ["Top", "Right", "Bottom", "Left"].every((side) => parseFloat(style[`border${side}Width` as "borderTopWidth"]) > 0 && style[`border${side}Style` as "borderTopStyle"] !== "none");
        };
        const control = (element: Element) => !!element.closest("button, input, textarea, select, label.review-only-toggle, .status-badge, .badge");
        return [...pane.querySelectorAll("*")].filter((element) => !control(element) && boxed(element))
          .filter((element) => { for (let parent = element.parentElement; parent && parent !== pane.parentElement; parent = parent.parentElement) if (boxed(parent)) return true; return false; })
          .map((element) => element.className || element.tagName);
      });
      expect(nested).toEqual([]);
    });
  }

  for (const theme of ["light", "dark"] as const) {
    test(`5: warning and danger counts differ, each with an icon, and axe passes (${theme})`, async ({ page }) => {
      await open(page, { scenario: "failed", theme });
      const warning = page.locator(".review-status-part.is-warning").first();
      const danger = page.locator(".review-status-part.is-danger").first();
      const colour = (locator: typeof warning) => locator.evaluate((element) => getComputedStyle(element).color);
      expect(await colour(warning)).not.toBe(await colour(danger));
      for (const part of [warning, danger]) await expect(part.locator("svg")).toHaveCount(1);
      await page.waitForTimeout(500);
      // The shared DataTable's pagination is 4.42:1 on every page that has one (docs/specs/FE-01.md), not UI-08's.
      const results = await new AxeBuilder({ page }).include(".review-screen").exclude(".pagination")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        // "Save field" is named "Save <field>", as before UI-08 (tests/browser/speed.spec.ts relies on both).
        .disableRules(["label-content-name-mismatch"]).analyze();
      expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => `${node.target.join(" ")} (${node.any[0]?.message ?? ""})`).join(", ")}`)).toEqual([]);
    });
  }

  test("6: a missing original shows an error state, no JSON, and can be retried", async ({ page }) => {
    const { state } = await open(page, { scenario: "clean", missingFile: true });
    const error = page.locator(".review-doc").getByRole("alert");
    await expect(error).toContainText("The original file could not be loaded");
    await expect(page.locator(".review-doc")).not.toContainText("detail");
    await expect(page.locator(".review-doc iframe, .review-doc pre")).toHaveCount(0);
    state.missingFile = false;
    await error.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".review-page").first()).toBeVisible();
  });
});

test.describe("done when, phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("7: the first field is on the first screen, the bar is fixed, and the original opens in a dialog", async ({ page }) => {
    await open(page, { scenario: "failed" });
    const field = page.locator(".review-field-list .shoebox-field input").first();
    await expect(field).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const actions = bar(page);
    expect(await actions.evaluate((element) => getComputedStyle(element).position)).toBe("fixed");
    const box = (await actions.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(812);
    const fieldBox = (await field.boundingBox())!;
    expect(fieldBox.y + fieldBox.height, "the bar covers the first field").toBeLessThanOrEqual(box.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    const view = page.getByRole("button", { name: "View original document" });
    await view.click();
    const dialog = page.getByRole("dialog", { name: "Original document" });
    await expect(dialog.locator(".review-page").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(view).toBeFocused();
  });
});
