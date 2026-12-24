/**
 * FE-13: from a figure of a stored pack to its entries, and from an entry to its document. The backend is faked inside
 * the page (the FE-06 close board, plus the figures route). Synthetic data only. How to run it: fe13.config.ts.
 */
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { Backend, USERS } from "./fe06-close-board.fixtures";
import { answer } from "./ui-baseline.fixtures";

test.skip(!process.env.FE13_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe13.config.ts");

const DOC = "33333333-3333-4333-8333-333333333301";
const figure = (key: string, label: string, amount: string | null, over: Record<string, unknown> = {}) =>
  ({ key, label, amount, start: null, entryType: null, entryCount: 0, sumOf: [], ...over });
const sum = (...parts: [string, number][]) => ({ sumOf: parts.map(([key, sign]) => ({ key, sign })) });
const FIGURES = [
  figure("statementBalance", "Balance per bank statement", "14620.50", { entryType: "statementLine", start: { label: "Period closing balance", amount: "14620.50" } }),
  figure("bookOnlyTotal", "Add book entries not on the statement", "-400.00", { entryType: "bookEntry", entryCount: 2 }),
  figure("adjustedStatementBalance", "Adjusted statement balance", "14220.50", sum(["statementBalance", 1], ["bookOnlyTotal", 1])),
  figure("bookBalance", "Balance per books", "14220.50", { entryType: "bookEntry", entryCount: 250 }),
  figure("statementOnlyTotal", "Add statement lines not in the books", "0.00", { entryType: "statementLine" }),
  figure("adjustedBookBalance", "Adjusted book balance", "14220.50", sum(["bookBalance", 1], ["statementOnlyTotal", 1])),
  figure("difference", "Difference", "0.00", sum(["adjustedStatementBalance", 1], ["adjustedBookBalance", -1])),
];
const entry = (id: string, over: Record<string, unknown> = {}) => ({
  type: "bookEntry", id, date: "2026-11-28", description: `Payment ${id}`, reference: null, sourceType: "document", amount: "-200.00",
  cleared: "no", why: "Not on the statement by 30 Nov 2026.", exception: true,
  documents: [{ id: DOC, code: "BILL-001", fileName: "bill.png", note: null }], documentNote: null, ...over,
});

type Figures = (query: URLSearchParams) => { status?: number; json: unknown };
const figures: Figures = (query) => {
  const key = query.get("figure"), offset = Number(query.get("offset") ?? 0);
  const chosen = FIGURES.find((item) => item.key === key);
  const items = key === "bookOnlyTotal"
    ? [entry("j1"), entry("j2", { documents: [{ id: null, code: "BILL-009", fileName: null, note: "This document is no longer on file." }] })]
    : Array.from({ length: Math.min(100, (chosen?.entryCount ?? 0) - offset) }, (_, index) =>
      entry(`b${offset + index + 1}`, { documents: [], documentNote: "Typed by hand, so there is no document.", exception: false, why: "Cleared." }));
  return { json: { packId: "pack-1", version: 1, figures: FIGURES, entries: chosen ? { figure: key, total: chosen.entryCount, limit: 100, offset, items } : null } };
};

interface Options { theme?: "light" | "dark"; reply?: Figures; documentMissing?: boolean; gate?: Promise<void> }

async function open(page: Page, { theme = "light", reply = figures, documentMissing = false, gate }: Options = {}) {
  const backend = new Backend("ACCOUNTANT"), problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.clock.setFixedTime(new Date(`${backend.today}T01:30:00Z`));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  const file = Buffer.from((await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 800; canvas.height = 1000;
    const paint = canvas.getContext("2d")!;
    paint.fillStyle = "#fff"; paint.fillRect(0, 0, 800, 1000);
    paint.fillStyle = "#222"; paint.font = "28px sans-serif";
    paint.fillText("Example Supplies Sdn Bhd", 60, 100); paint.fillText("Bill ES-0001", 60, 150); paint.fillText("Total RM 200.00", 480, 700);
    return canvas.toDataURL("image/png");
  })).split(",")[1]!, "base64");
  const fields = [
    { key: "supplier", label: "Supplier", value: "Example Supplies Sdn Bhd", evidence: [] as object[] },
    { key: "total", label: "Total", value: "200.00", evidence: [{ page: 1, text: "Total RM 200.00", bbox: { l: 470, t: 670, r: 720, b: 710, coord_origin: "TOPLEFT" }, page_size: { width: 800, height: 1000 }, coordinate_units: "pixels" }] },
  ].map((field) => ({ ...field, original: field.value, confidence: null }));
  const doc = answer({ method: "GET", path: `/api/documents/${DOC}`, query: new URLSearchParams(), body: null, role: "ACCOUNTANT" }) as object;
  await page.route("**/api/**", async (route) => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS.ACCOUNTANT });
    if (path === "/api/agents/evidence-packs/pack-1/figures") {
      if (url.searchParams.get("figure")) await gate;
      const made = reply(url.searchParams);
      return route.fulfill({ status: made.status ?? 200, json: made.json });
    }
    if (documentMissing && path.startsWith(`/api/documents/${DOC}`)) return route.fulfill({ status: 404, json: { detail: "Document not found." } });
    if (path === `/api/documents/${DOC}/file`) return route.fulfill({ body: file, contentType: "image/png" });
    if (path === `/api/documents/${DOC}/extraction`) return route.fulfill({ json: { documentId: DOC, contentRevision: 1, fields, lineItems: [] } });
    if (path === `/api/documents/${DOC}`) return route.fulfill({ json: { ...doc, name: "bill.png", displayName: "bill.png", originalFilename: "bill.png", mimeType: "image/png" } });
    const early = backend.handle({ method: request.method(), path, query: url.searchParams, body: null });
    return early ? route.fulfill(early) : route.fulfill({ body: "" });
  });
  await page.goto("/workspace/close?period=2026-11&pack=pack-1");
  await expect(page.locator("dialog .cl-figures")).toBeVisible({ timeout: 60_000 });
  return { problems };
}

const box = (page: Page) => page.locator("dialog");
const row = (page: Page, key: string) => box(page).locator(`[data-figure="${key}"]`);
const figureButton = (page: Page, key: string) => row(page, key).locator("button.cl-figure");
const files = ["Open the PDF", "Download PDF", "Download workbook"];
const noOverflow = async (page: Page) =>
  expect(await box(page).evaluate((node) => node.scrollWidth - node.clientWidth), "the box scrolls sideways").toBeLessThanOrEqual(0);

test("all seven stored figures are listed; entries open a document with its fields", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { problems } = await open(page);
  await expect(box(page).locator("[data-figure]")).toHaveCount(7);
  await expect(box(page)).toContainText("These figures are the ones stored in this pack.");
  await expect(row(page, "difference")).toContainText("Made of: Adjusted statement balance, minus Adjusted book balance");
  await figureButton(page, "statementBalance").click();
  await expect(row(page, "statementBalance")).toContainText("Period closing balance");
  await figureButton(page, "bookOnlyTotal").click();
  await expect(box(page).locator(".cl-entry")).toHaveCount(2);
  await expect(box(page)).toContainText("This document is no longer on file.");
  await expect(box(page).getByRole("button", { name: "Show document BILL-009" })).toHaveCount(0);
  await box(page).getByRole("button", { name: "Show document BILL-001" }).click();
  await expect(box(page)).toContainText("This is today's reading of the document.");
  await expect(box(page).locator(".review-evidence-box.is-selected")).toHaveAttribute("aria-label", "Total: read here");
  await expect(box(page).getByRole("button", { name: /^Supplier/ })).toContainText("Page not recorded");
  await expect(figureButton(page, "bookOnlyTotal")).toBeVisible(); // beside the source on a wide screen
  await noOverflow(page);
  expect(problems).toEqual([]);
});

test("a long list is paged, and the keyboard reaches every link", async ({ page }) => {
  await open(page);
  await figureButton(page, "bookBalance").focus();
  await page.keyboard.press("Enter");
  await expect(box(page).locator(".cl-entry")).toHaveCount(100);
  await expect(box(page).locator(".cl-pager")).toContainText("1–100 of 250");
  await box(page).getByRole("button", { name: "Next" }).press("Enter");
  await expect(box(page).locator('[data-entry="b101"]')).toBeVisible();
  await box(page).getByRole("button", { name: "Next" }).press("Enter");
  await expect(box(page).locator(".cl-pager")).toContainText("201–250 of 250");
  await expect(box(page).locator(".cl-entry")).toHaveCount(50);
  await expect(box(page).getByRole("button", { name: "Next" })).toBeDisabled();
  await figureButton(page, "bookOnlyTotal").press("Enter");
  await box(page).getByRole("button", { name: "Show document BILL-001" }).press("Enter");
  await expect(box(page).getByRole("heading", { name: "Source: BILL-001" })).toBeFocused();
  await box(page).getByRole("button", { name: /^Supplier/ }).press("Enter");
  await expect(box(page).getByRole("button", { name: /^Supplier/ })).toHaveAttribute("aria-pressed", "true");
});

test("on a phone the source replaces the list, and Back returns to the button", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await open(page, { theme: "dark" });
  await figureButton(page, "bookOnlyTotal").click();
  const show = box(page).getByRole("button", { name: "Show document BILL-001" });
  await show.click();
  await expect(figureButton(page, "bookOnlyTotal")).toBeHidden();
  await expect(box(page).locator(".review-page img")).toBeVisible();
  await noOverflow(page);
  await box(page).getByRole("button", { name: "Back to figures" }).click();
  await expect(show).toBeFocused();
  await noOverflow(page);
  expect((await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((item) => item.id)).toEqual([]);
});

test("loading is said while a figure's entries are on their way", async ({ page }) => {
  let release!: () => void;
  await open(page, { gate: new Promise<void>((resolve) => { release = resolve; }) });
  await figureButton(page, "bookOnlyTotal").click();
  await expect(box(page)).toContainText("Loading the entries.");
  release();
  await expect(box(page).locator(".cl-entry")).toHaveCount(2);
});

for (const [name, status, detail, said] of [
  ["a server without the route", 404, "Not Found", "This server cannot list a pack's figures yet."],
  ["a refusal", 422, { code: "EVIDENCE_NOT_FAITHFUL", message: "The stored pack no longer matches its figures." }, "The stored pack no longer matches its figures."],
  ["a missing pack", 404, { code: "EVIDENCE_PACK_NOT_FOUND", message: "This evidence pack was not found." }, "This evidence pack was not found."],
] as const) {
  test(`${name} is said in the box, and the files still work`, async ({ page }) => {
    await open(page, { reply: () => ({ status, json: { detail } }) });
    await expect(box(page).locator(".cl-figures")).toContainText(said, { timeout: 30_000 });
    for (const label of files) await expect(box(page).getByRole("button", { name: label })).toBeEnabled();
  });
}

test("a document that cannot be read says so beside the figures", async ({ page }) => {
  await open(page, { documentMissing: true });
  await figureButton(page, "bookOnlyTotal").click();
  await box(page).getByRole("button", { name: "Show document BILL-001" }).click();
  await expect(box(page)).toContainText("The document could not be loaded.");
});
