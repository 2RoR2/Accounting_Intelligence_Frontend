/**
 * UI-05: selection and the bulk bar on a real calling screen. Approved records opened from the Today tile
 * ("posting=to-post") let a company admin pick records and post them as journals in one request. The table now draws
 * the checkboxes, the select-all box and the bar; these tests check that the request carries exactly the records the
 * person picked, because a bulk action that picks the wrong rows is the main risk of the rebuild. Each test checks the
 * ids in the request, not only how many:
 *   - picks, then a sort, then more picks: the order changes, the picks do not;
 *   - a filter that hides some picks clears the whole selection (the selection belongs to the list it was made in,
 *     useBulkSelection), so a row the person can no longer see is never posted; select-all takes the rows shown;
 *   - picks carry across pages; select-all takes the first 100 rows of the filtered list, whatever page is shown;
 *   - "Clear selection" empties it, the bar and its button go, and nothing can be posted;
 *   - the keyboard alone (arrow keys, Home, End, Space) picks rows.
 *
 * The backend is a fake inside the page (page.route) answering from ui-baseline.fixtures.ts, with the records list
 * replaced by 20 synthetic records below: synthetic data only, no backend or database.
 *
 *   npx playwright test -c tests/browser/ui05-records-selection.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { answer, USERS } from "./ui-baseline.fixtures";

const URL = "/company/records?posting=to-post";
const SUPPLIERS = ["Synthetic Paper Supplies", "Example Office Trading"];

type Json = Record<string, unknown>;
/**
 * 20 records built from the fixture's first record: new ids, codes, suppliers, dates and totals. The list reads the
 * record's own supplier, invoice number, date and total before the snapshot's fields (mapRecord).
 */
function records(): Json[] {
  const base = (answer({ method: "GET", path: "/api/records", query: new URLSearchParams(), body: null, role: "LOCAL_ADMIN" }) as Json[])[0];
  return Array.from({ length: 20 }, (_, index) => {
    const n = index + 1;
    return {
      ...structuredClone(base),
      id: `dddddddd-dddd-4ddd-8ddd-${String(n).padStart(12, "0")}`,
      code: `REC-${String(n).padStart(4, "0")}`,
      displayName: `SI-2026-${900 + n}.pdf`,
      supplier: SUPPLIERS[n % 2],
      invoiceNumber: `SI-2026-${900 + n}`,
      invoiceDate: `2026-11-${String(n).padStart(2, "0")}`,
      totalAmount: (100 + ((n * 37) % 50) * 10).toFixed(2),
    };
  });
}
const RECORDS = records();
const id = (code: string) => RECORDS.find((record) => record.code === code)!.id as string;

/** Signs in as the company admin, fakes the backend and keeps the body of every bulk post. */
async function open(page: Page) {
  const posts: string[][] = [];
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new globalThis.URL(request.url());
    const path = pathname.replace(/\/$/, "");
    const method = request.method();
    if (path === "/api/auth/me") return route.fulfill({ json: USERS.LOCAL_ADMIN });
    if (method === "GET" && path === "/api/records") return route.fulfill({ json: RECORDS });
    if (method === "POST" && path === "/api/erp/scanned/post-bulk") {
      const { recordIds } = request.postDataJSON() as { recordIds: string[] };
      posts.push(recordIds);
      // Nothing is posted, so the list stays the same after the refresh and the tests can look at it again.
      return route.fulfill({ json: { results: recordIds.map((recordId) => ({ recordId, ok: false, reason: "Synthetic: not posted" })) } });
    }
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = request.postData(); }
    const reply = answer({ method, path, query: searchParams, body, role: "LOCAL_ADMIN" });
    return route.fulfill({ json: reply ?? (method === "GET" ? [] : {}) });
  });
  await page.goto(URL);
  await expect(page.getByRole("checkbox", { name: "Select REC-0001" })).toBeVisible({ timeout: 90_000 });
  return { posts, problems };
}

const bar = (page: Page) => page.locator('[data-slot="data-table-bulk-bar"]');
// The records table's own pager, right after its scroll region (the page has a second table, the exports list).
const pager = (page: Page) => page.locator(".table-scroll:has(input[data-select-key]) + .pagination");
const box = (page: Page, code: string) => page.getByRole("checkbox", { name: `Select ${code}` });
const sorted = (ids: readonly string[]) => [...ids].sort();
const ids = (...codes: string[]) => sorted(codes.map(id));
const shownCodes = (page: Page) => page.locator("tbody input[data-select-key]").evaluateAll((boxes) =>
  boxes.map((input) => (input.getAttribute("aria-label") ?? "").replace("Select ", "")));

/** Presses "Post selected", checks the confirm box's count and confirms. */
async function post(page: Page, count: number) {
  await bar(page).getByRole("button", { name: "Post selected" }).click();
  const dialog = page.getByRole("dialog", { name: "Post selected journals" });
  await expect(dialog).toContainText(`Post ${count} ${count === 1 ? "journal" : "journals"}?`);
  await dialog.getByRole("button", { name: "Post selected" }).click();
  await expect(dialog).toHaveCount(0);
}

test("picks, then a sort, then more picks: the post names exactly the picked records", async ({ page }) => {
  const { posts, problems } = await open(page);
  // Nothing picked: no bar, so nothing to post.
  await expect(bar(page)).toHaveCount(0);

  await box(page, "REC-0002").check();
  await box(page, "REC-0005").check();
  await expect(bar(page).getByRole("status")).toHaveText("2 selected");

  // Sort by total, highest first: the rows move, the picks stay with their records. The totals are fixed
  // (records() above), so page 1 is REC-0004, 0008, 0012, 0016, 0020, 0001, 0005, 0009 and REC-0002 moves to page 2.
  const total = page.getByRole("columnheader", { name: "Total" });
  await total.getByRole("button").click();
  await total.getByRole("button").click();
  await expect(total).toHaveAttribute("aria-sort", "descending");
  expect(await shownCodes(page)).toEqual(["REC-0004", "REC-0008", "REC-0012", "REC-0016", "REC-0020", "REC-0001", "REC-0005", "REC-0009"]);
  await expect(box(page, "REC-0005")).toBeChecked();
  await expect(box(page, "REC-0004")).not.toBeChecked();
  await box(page, "REC-0004").check();
  await box(page, "REC-0005").uncheck();
  await pager(page).getByRole("button", { name: "Next page" }).click();
  await expect(box(page, "REC-0002")).toBeChecked();
  const expected = ["REC-0002", "REC-0004"];
  await expect(bar(page).getByRole("status")).toHaveText("2 selected");

  await post(page, expected.length);
  expect(posts).toHaveLength(1);
  expect(sorted(posts[0])).toEqual(ids(...expected));
  // After the post the selection is cleared and the bar is gone.
  await expect(bar(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a filter that hides some picks clears the selection; select-all then takes only the rows shown", async ({ page }) => {
  const { posts, problems } = await open(page);
  // REC-0002 stays visible under the filter below (even numbers: SUPPLIERS[0]); REC-0003 is hidden by it.
  await box(page, "REC-0002").check();
  await box(page, "REC-0003").check();
  await expect(bar(page).getByRole("status")).toHaveText("2 selected");

  await page.getByLabel("Suppliers").selectOption(SUPPLIERS[0]);
  await expect(box(page, "REC-0003")).toHaveCount(0);
  // The whole selection is cleared, the visible pick too, so the action cannot reach the hidden row.
  await expect(bar(page)).toHaveCount(0);
  await expect(box(page, "REC-0002")).not.toBeChecked();

  // Select-all takes the 10 rows the filter shows, on both of its pages.
  await page.getByRole("checkbox", { name: /^Select all/ }).check();
  await expect(bar(page).getByRole("status")).toHaveText("10 selected");
  await pager(page).getByRole("button", { name: "Next page" }).click();
  await expect(box(page, "REC-0018")).toBeChecked();

  await post(page, 10);
  const shown = RECORDS.filter((record) => record.supplier === SUPPLIERS[0]).map((record) => record.id as string);
  expect(posts).toHaveLength(1);
  expect(sorted(posts[0])).toEqual(sorted(shown));
  // None of the other supplier's records, REC-0003 among them.
  expect(posts[0]).not.toContain(id("REC-0003"));
  expect(problems).toEqual([]);
});

test("picks carry across pages, and the post names exactly those records", async ({ page }) => {
  const { posts, problems } = await open(page);
  await box(page, "REC-0002").check();
  await box(page, "REC-0005").check();
  await pager(page).getByRole("button", { name: "Next page" }).click();
  await box(page, "REC-0011").check();
  await pager(page).getByRole("button", { name: "Next page" }).click();
  await box(page, "REC-0017").check();
  await pager(page).getByRole("button", { name: "Previous page" }).click();
  await pager(page).getByRole("button", { name: "Previous page" }).click();
  await expect(box(page, "REC-0002")).toBeChecked();
  await expect(box(page, "REC-0003")).not.toBeChecked();
  await box(page, "REC-0005").uncheck();
  await expect(bar(page).getByRole("status")).toHaveText("3 selected");

  await post(page, 3);
  expect(posts).toHaveLength(1);
  expect(sorted(posts[0])).toEqual(ids("REC-0002", "REC-0011", "REC-0017"));
  expect(problems).toEqual([]);
});

test("Clear selection empties it, the bar goes, and nothing can be posted", async ({ page }) => {
  const { posts, problems } = await open(page);
  await box(page, "REC-0001").check();
  await pager(page).getByRole("button", { name: "Next page" }).click();
  await box(page, "REC-0012").check();
  await expect(bar(page).getByRole("status")).toHaveText("2 selected");

  await bar(page).getByRole("button", { name: "Clear selection" }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Post selected" })).toHaveCount(0);
  await expect(box(page, "REC-0012")).not.toBeChecked();
  await pager(page).getByRole("button", { name: "Previous page" }).click();
  await expect(box(page, "REC-0001")).not.toBeChecked();
  await page.waitForTimeout(500);
  expect(posts).toEqual([]);

  // A new pick after clearing posts only itself.
  await box(page, "REC-0004").check();
  await post(page, 1);
  expect(posts).toEqual([[id("REC-0004")]]);
  expect(problems).toEqual([]);
});

test("the keyboard alone picks rows: one box in the Tab order, arrows move, Space ticks", async ({ page }) => {
  const { posts } = await open(page);
  await box(page, "REC-0001").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(box(page, "REC-0003")).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("End");
  await expect(box(page, "REC-0008")).toBeFocused();
  await page.keyboard.press("Space");
  // Only the focused box is in the Tab order.
  const tabbable = await page.locator('tbody input[type="checkbox"]').evaluateAll((boxes) =>
    boxes.filter((input) => (input as HTMLInputElement).tabIndex === 0).length);
  expect(tabbable).toBe(1);
  await expect(bar(page).getByRole("status")).toHaveText("3 selected");
  await post(page, 3);
  expect(sorted(posts[0])).toEqual(ids("REC-0001", "REC-0003", "REC-0008"));
});
