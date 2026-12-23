/**
 * FE-13: from a field of a proposal to the place it was read. The backend is faked inside the page. The bill is a
 * generated picture with one block of its own colour per field, so a test can tell from the pixels under the outline
 * whether it sits on the right field. Synthetic data only. How to run it: fe13.config.ts.
 */
import { test, expect, type Page } from "@playwright/test";
import { fakeBackend } from "./ui06-fake-backend";
import { answer, USERS } from "./ui-baseline.fixtures";
import { AgentServer, APPROVE } from "./fe02.fixtures";

test.skip(!process.env.FE13_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe13.config.ts");

const DOC = "33333333-3333-4333-8333-333333333301";
const FIELDS = [
  ["supplier", "Supplier", "Example Supplies Sdn Bhd"], ["invoice", "Bill number", "ES-0001"], ["date", "Bill date", "2026-11-15"],
  ["dueDate", "Due date", "2026-12-15"], ["currency", "Currency", "MYR"], ["subtotal", "Subtotal", "4505.00"], ["tax", "Tax", "450.50"],
  ["total", "Total", "4955.50"], ["reference", "Reference", "PO-77"],
] as const;
// Nine places on a portrait page of 800 by 1000, as fractions of nothing: plain pixels of the upright page.
const PLACES = FIELDS.map((_, index) => ({ x: 60 + (index % 3) * 250, y: 80 + index * 95, w: 180, h: 40, hue: index * 40 }));

/** The stored box of each field, in the pixels of the picture: upright, or lying on its side as a rotated scan does. */
function boxes(rotated: boolean) {
  return PLACES.map(({ x, y, w, h }) => rotated
    ? { l: 1000 - y - h, t: x, r: 1000 - y, b: x + w }
    : { l: x, t: y, r: x + w, b: y + h });
}

async function picture(page: Page, rotated: boolean) {
  const data = await page.evaluate(({ places, rotated }) => {
    const canvas = document.createElement("canvas");
    canvas.width = rotated ? 1000 : 800; canvas.height = rotated ? 800 : 1000;
    const paint = canvas.getContext("2d")!;
    paint.fillStyle = "#fff"; paint.fillRect(0, 0, canvas.width, canvas.height);
    if (rotated) { paint.translate(1000, 0); paint.rotate(Math.PI / 2); }
    for (const place of places) { paint.fillStyle = `hsl(${place.hue} 80% 50%)`; paint.fillRect(place.x, place.y, place.w, place.h); }
    return canvas.toDataURL("image/png").split(",")[1]!;
  }, { places: PLACES, rotated });
  return Buffer.from(data, "base64");
}

interface Options {
  rotated?: boolean; revision?: number; role?: "LOCAL_ADMIN" | "ACCOUNTANT"; theme?: "light" | "dark";
  /** Changes the evidence of a field: no box (page only), no page, or a box around a whole block. */
  evidence?: (key: string, item: Record<string, unknown>) => Record<string, unknown>[];
}

async function open(page: Page, { rotated = false, revision = 3, role = "LOCAL_ADMIN", theme = "light", evidence }: Options = {}) {
  await fakeBackend(page, role, true, theme);
  const server = new AgentServer(role, String((USERS[role] as { id: string }).id));
  const file = await picture(page, rotated);
  const stored = boxes(rotated);
  const fields = FIELDS.map(([key, label, value], index) => {
    const item = { page: 1, text: value, bbox: { ...stored[index], coord_origin: "TOPLEFT" },
      page_size: { width: rotated ? 1000 : 800, height: rotated ? 800 : 1000 }, coordinate_units: "pixels" };
    return { key, label, value, original: value, confidence: null, evidence: evidence ? evidence(key, item) : [item] };
  });
  const doc = answer({ method: "GET", path: `/api/documents/${DOC}`, query: new URLSearchParams(), body: null, role }) as object;
  await page.route("**/api/**", async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === `/api/documents/${DOC}/file`) return route.fulfill({ body: file, contentType: "image/png" });
    if (url.pathname === `/api/documents/${DOC}/extraction`) return route.fulfill({ json: { documentId: DOC, contentRevision: revision, fields, lineItems: [] } });
    if (url.pathname === `/api/documents/${DOC}`) return route.fulfill({ json: { ...doc, contentRevision: revision, name: "bill.png", displayName: "bill.png", originalFilename: "bill.png", mimeType: "image/png" } });
    let body = null;
    try { body = request.postDataJSON(); } catch { /* not JSON */ }
    const reply = server.answer(request.method(), url.pathname, url.searchParams, body);
    return reply ? route.fulfill({ status: reply.status ?? 200, json: reply.json }) : route.fallback();
  });
  await page.goto(`/${role === "ACCOUNTANT" ? "workspace" : "company"}/agents?tab=approve&proposal=${APPROVE.first}`);
  await expect(page.locator(".review-page img")).toBeVisible({ timeout: 60_000 });
  return server;
}

const list = (page: Page) => page.getByRole("region", { name: "Fields found on the page" });
const choose = (page: Page, label: string) => list(page).getByRole("button", { name: new RegExp(`^${label}`) });
const outline = (page: Page) => page.locator(".review-evidence-box.is-selected");

/** The hue of the picture under the middle of the outline. */
async function hueUnderOutline(page: Page) {
  return page.evaluate(() => {
    const image = document.querySelector<HTMLImageElement>(".review-page img")!;
    const box = document.querySelector<HTMLElement>(".review-evidence-box.is-selected")!.getBoundingClientRect();
    const frame = image.getBoundingClientRect();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const paint = canvas.getContext("2d")!;
    paint.drawImage(image, 0, 0);
    const [r, g, b] = paint.getImageData((box.x + box.width / 2 - frame.x) / frame.width * canvas.width,
      (box.y + box.height / 2 - frame.y) / frame.height * canvas.height, 1, 1).data as unknown as [number, number, number];
    const max = Math.max(r, g, b), span = max - Math.min(r, g, b);
    if (!span) return -1;
    const sector = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
    return Math.round(sector * 60);
  });
}

for (const rotated of [false, true]) {
  test(`nine of nine fields land on their own block, at Fit and 150%, ${rotated ? "on a rotated scan" : "upright"}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page, { rotated });
    await expect(list(page).getByRole("button")).toHaveCount(9);
    for (const zoom of ["Fit", "150%"]) {
      if (zoom === "150%") await page.getByRole("button", { name: "Zoom in" }).click();
      await expect(page.locator(".image-viewer-controls output")).toHaveText(zoom);
      for (const [index, [, label]] of FIELDS.entries()) {
        await choose(page, label).click();
        await expect(outline(page)).toHaveAttribute("aria-label", `${label}: read here`);
        expect(Math.abs(await hueUnderOutline(page) - PLACES[index]!.hue), `${label} at ${zoom}`).toBeLessThanOrEqual(3);
        await expect(outline(page)).toBeInViewport();
      }
    }
  });
}

test("the keyboard reaches every field, and Enter opens it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  await list(page).getByRole("button").first().focus();
  // The list shows the fields the agent checked first, then the rest.
  for (const [index, label] of ["Supplier", "Bill number", "Bill date", "Total", "Due date", "Currency", "Subtotal", "Tax", "Reference"].entries()) {
    if (index) await page.keyboard.press("Tab");
    await expect(list(page).getByRole("button").nth(index)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(outline(page)).toHaveAttribute("aria-label", `${label}: read here`);
  }
});

test("on a phone, choosing a field shows the page and the button under it gives the focus back", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await choose(page, "Reference").click();
  await expect(outline(page)).toBeInViewport();
  await page.getByRole("button", { name: "Back to the field" }).click();
  await expect(choose(page, "Reference")).toBeFocused();
  await expect(choose(page, "Reference")).toBeInViewport();
});

test("a place that is not stored is said, and no outline is invented", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page, { evidence: (key, item) => key === "dueDate" ? [{ page: 1 }] : key === "reference" ? [] : [item] });
  await expect(choose(page, "Due date")).toContainText("Page 1, place not stored");
  await expect(choose(page, "Reference")).toContainText("Page not recorded");
  await choose(page, "Due date").click();
  await expect(outline(page)).toHaveCount(0);
  await expect(page.locator(".review-source-caption")).toContainText("not recorded");
});

test("a document changed since the proposal is not outlined", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page, { revision: 4 });
  await expect(page.getByRole("button", { name: "Approve and post" })).toBeDisabled();
  await list(page).getByRole("button").first().click();
  await expect(page.locator(".review-evidence-box")).toHaveCount(0);
});
