/**
 * UI-10: "Each list sorts and pages on the new table", on Documents, Records, Exceptions, Contacts, Catalogue,
 * Approvals and Audit, and the company approval queue as a table. The backend is faked inside the page with synthetic
 * rows (ui10.fixtures.ts); run with `npx playwright test -c tests/browser/ui10.config.ts`.
 */
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { answer10, code, documentId, BLOCKED, COUNT, FLAGGED, FLAG_TITLE, INCOMPLETE, OWN, USERS, type Role } from "./ui10.fixtures";

test.skip(!process.env.UI10_OWN_CONFIG, "run with: npx playwright test -c tests/browser/ui10.config.ts");

type Posted = { path: string; body: unknown };
const NOW = new Date("2026-12-15T01:30:00Z");

async function open(page: Page, url: string, role: Role, theme: "light" | "dark" = "light") {
  const posted: Posted[] = [];
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const target = new URL(request.url());
    const path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[role] });
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = request.postData(); }
    if (request.method() !== "GET") {
      posted.push({ path, body });
      const bulk = body as { items?: Array<{ documentId: string }> } | null;
      return route.fulfill({ json: bulk?.items ? { results: bulk.items.map((d) => ({ documentId: d.documentId, ok: true, status: "VALIDATED" })) } : {} });
    }
    const reply = answer10({ method: "GET", path, query: target.searchParams, body, role });
    if (reply && typeof reply === "object" && "__raw" in reply) return route.fulfill({ body: "" });
    return route.fulfill({ json: reply ?? [] });
  });
  await page.goto(url);
  return { posted, problems };
}

const tables = (page: Page) => page.getByRole("region", { name: "Data table" });
const header = (table: Locator, name: string) => table.locator("th").filter({ hasText: new RegExp(`^${name}$`, "i") });
/** The text of one column on the page shown, from the rows that are list items (not the content under a row). */
async function column(table: Locator, name: string) {
  const index = (await table.locator("thead th").allTextContents()).findIndex((text) => text.trim().toLowerCase() === name.toLowerCase());
  expect(index, `column ${name}`).toBeGreaterThanOrEqual(0);
  return (await table.locator(`tbody tr:not([data-row-below]) > td:nth-child(${index + 1})`).allInnerTexts()).map((text) => text.trim());
}
/** "Rows per page" of the pager that follows the given table. */
const sizes = (page: Page, nth = 0) => page.getByLabel("Rows per page").nth(nth);

type Key = (text: string) => number | string | null;
const asText: Key = (text) => (text === "—" || text === "" ? null : text);
const asNumber: Key = (text) => {
  const match = /-?[\d,]+(\.\d+)?/.exec(text.replace("−", "-"));
  return match ? Number(match[0].replace(/,/g, "")) * (/^\(|^-|^−/.test(text) ? (match[0].startsWith("-") ? 1 : -1) : 1) : null;
};
const asDate: Key = (text) => (Number.isNaN(Date.parse(text)) ? null : Date.parse(text));
const asSeverity: Key = (text) => ["LOW", "MEDIUM", "HIGH"].indexOf(text.toUpperCase());
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function inOrder(values: string[], key: Key, direction: 1 | -1) {
  const keys = values.map(key);
  const known = keys.filter((value): value is number | string => value !== null);
  const sorted = [...known].sort((a, b) => direction * (typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b))));
  // Empty values go last either way.
  return { actual: keys, expected: [...sorted, ...keys.filter((value) => value === null)] };
}

type List = { name: string; url: string; role: Role; table?: number; rows?: number; columns: Array<[string, Key]>; before?: (page: Page) => Promise<void> };
const LISTS: List[] = [
  { name: "documents", url: "/workspace/documents", role: "ACCOUNTANT",
    columns: [["Total", asNumber], ["Supplier / customer", asText], ["Due", asDate], ["Document", asText], ["Status", asText]] },
  { name: "set-aside", url: "/workspace/documents", role: "ACCOUNTANT", table: 1, columns: [["Document", asText], ["Set aside", asDate]],
    before: async (page) => { await page.getByText("Set-aside documents", { exact: true }).click(); } },
  { name: "records", url: "/workspace/records", role: "ACCOUNTANT",
    columns: [["Total", asNumber], ["Supplier", asText], ["Invoice date", asDate], ["Category", asText]] },
  { name: "exceptions", url: "/workspace/exceptions", role: "ACCOUNTANT",
    columns: [["Severity", asSeverity], ["Document", asText], ["Created", asDate]] },
  { name: "contacts", url: "/workspace/contacts", role: "ACCOUNTANT",
    columns: [["Open balance", asNumber], ["Name", asText], ["Code", asText]] },
  { name: "catalogue", url: "/company/catalog?kind=payment-term", role: "LOCAL_ADMIN", columns: [["Days", asNumber], ["Name", asText]] },
  { name: "products", url: "/company/catalog?kind=products", role: "LOCAL_ADMIN", columns: [["Sale price", asNumber], ["Name", asText]] },
  { name: "audit", url: "/company/audit", role: "LOCAL_ADMIN", columns: [["User", asText], ["Resource", asText], ["Timestamp", asDate]] },
  { name: "ai call audit", url: "/company/audit", role: "LOCAL_ADMIN", table: 1, columns: [["Seconds", asNumber], ["Document", asText]] },
];

test.describe("every list sorts and pages on the shared table", () => {
  for (const list of LISTS) {
    test(list.name, async ({ page }) => {
      const { problems } = await open(page, list.url, list.role);
      await list.before?.(page);
      const nth = list.table ?? 0;
      const table = tables(page).nth(nth);
      const count = list.rows ?? COUNT;
      const pager = page.locator(".pagination").nth(nth);
      await expect(pager).toContainText(`1–8 of ${count} results`, { timeout: 60_000 });
      await pager.getByRole("button", { name: "Next page" }).click();
      await expect(pager).toContainText(`9–16 of ${count} results`);
      await sizes(page, nth).selectOption("50");
      await expect(pager).toContainText(`1–${count} of ${count} results`);

      for (const [name, key] of list.columns) {
        const original = await column(table, name);
        const cell = header(table, name);
        const button = cell.getByRole("button");
        await button.click();
        await expect(cell).toHaveAttribute("aria-sort", "ascending");
        const up = inOrder(await column(table, name), key, 1);
        expect(up.actual, `${name} ascending`).toEqual(up.expected);
        await button.click();
        await expect(cell).toHaveAttribute("aria-sort", "descending");
        const down = inOrder(await column(table, name), key, -1);
        expect(down.actual, `${name} descending`).toEqual(down.expected);
        await button.click();
        await expect(cell).toHaveAttribute("aria-sort", "none");
        expect(await column(table, name), `${name} back to the list's order`).toEqual(original);
      }
      expect(problems).toEqual([]);
    });
  }

  test("action columns do not sort", async ({ page }) => {
    await open(page, "/workspace/documents", "ACCOUNTANT");
    await expect(header(tables(page).first(), "Action").getByRole("button")).toHaveCount(0);
  });

  test("the audit page says which entries sorting covers", async ({ page }) => {
    await open(page, "/company/audit", "LOCAL_ADMIN");
    await expect(page.getByText("Shows the newest 500 entries at most. Sorting and search cover only these.")).toBeVisible();
  });
});

// ── The company approval queue ────────────────────────────────────────────

const rowOf = (page: Page, n: number) => tables(page).locator("tbody tr:not([data-row-below])").filter({ hasText: code(n) });
const belowOf = (page: Page, n: number) => rowOf(page, n).locator("xpath=following-sibling::tr[1][@data-row-below]");
const tick = (page: Page, n: number) => page.getByRole("checkbox", { name: `Select ${code(n)}` });

async function queue(page: Page) {
  const opened = await open(page, "/company/approvals", "LOCAL_ADMIN");
  await expect(page.locator(".pagination")).toContainText(`1–8 of ${COUNT} results`, { timeout: 60_000 });
  return opened;
}

for (const width of [1440, 375]) {
  test(`at ${width} a closed row says what the accountant changed, and opens it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await queue(page);
    // Row 2 has one corrected field and a written note. Row 1 has no change, only the note the app fills in itself.
    await expect(rowOf(page, 1).getByRole("button", { name: /change|note/i })).toHaveCount(0);
    const summary = rowOf(page, 2).getByRole("button", { name: `1 change · note on ${code(2)}` });
    await expect(summary).toBeVisible();
    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await summary.click();
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await expect(belowOf(page, 2)).toContainText("SH-00912");
    const scan = await new AxeBuilder({ page }).include(".approval-summary").withRules(["color-contrast"]).analyze();
    expect(scan.violations).toEqual([]);
  });
}

test.describe("approval queue", () => {
  test("warnings and blockers show without opening a row; evidence shows on request", async ({ page }) => {
    await queue(page);
    await expect(belowOf(page, FLAGGED)).toContainText(FLAG_TITLE);
    await expect(belowOf(page, BLOCKED)).toContainText("1 check blocks approval");
    await expect(belowOf(page, OWN)).toContainText("Another local admin must approve it.");
    await expect(belowOf(page, INCOMPLETE)).toContainText("Some checks for this type could not run");
    await expect(page.getByText("Changes made")).toHaveCount(0);
    const toggle = rowOf(page, 2).getByRole("button", { name: `Details for ${code(2)}` });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(belowOf(page, 2)).toContainText("Changes made");
    await expect(belowOf(page, 2)).toContainText("SH-00912");
    await expect(belowOf(page, 2)).toContainText("Invoice number corrected from the scan.");
    await toggle.click();
    await expect(page.getByText("Changes made")).toHaveCount(0);
  });

  test("eligibility: only clean rows can be ticked or approved", async ({ page }) => {
    await queue(page);
    for (const n of [FLAGGED, BLOCKED, OWN, INCOMPLETE]) await expect(tick(page, n)).toBeDisabled();
    await expect(tick(page, 1)).toBeEnabled();
    for (const n of [BLOCKED, OWN, INCOMPLETE]) await expect(rowOf(page, n).getByRole("button", { name: /^Approve/ })).toBeDisabled();
    await expect(rowOf(page, FLAGGED).getByRole("button", { name: "Approve anyway…" })).toBeEnabled();
  });

  test("the keyboard reaches the tick boxes when the first row shown cannot be ticked", async ({ page }) => {
    await queue(page);
    // Smallest amount first: document 4, whose blocking check leaves its box disabled.
    await header(tables(page), "Amount").getByRole("button").click();
    await expect(tick(page, BLOCKED)).toBeDisabled();
    await expect(tables(page).locator("tbody input[type=checkbox][tabindex=\"0\"]")).toHaveAccessibleName(`Select ${code(11)}`);
    await tick(page, 11).focus();
    await page.keyboard.press("ArrowUp");
    await expect(tick(page, 11)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(tick(page, 18)).toBeFocused();
  });

  test("sorting by amount then approving sends that row's document and revision", async ({ page }) => {
    const { posted } = await queue(page);
    const amount = header(tables(page), "Amount");
    await amount.getByRole("button").click();
    await expect(amount).toHaveAttribute("aria-sort", "ascending");
    // -5.00 is the smallest total: document 4 (blocked), then 11, 18, 25.
    await rowOf(page, 11).getByRole("button", { name: "Approve", exact: true }).click();
    await expect.poll(() => posted.length).toBeGreaterThan(0);
    expect(posted[0].path).toContain(documentId(11));
    expect(posted[0].body).toMatchObject({ expectedContentRevision: 2 });
  });

  test("approve anyway still asks for a reason", async ({ page }) => {
    const { posted } = await queue(page);
    await rowOf(page, FLAGGED).getByRole("button", { name: "Approve anyway…" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Approve anyway", exact: true })).toBeDisabled();
    expect(posted).toHaveLength(0);
  });

  test("select all takes only the eligible rows, across pages, and a search clears the ticks", async ({ page }) => {
    const { posted } = await queue(page);
    await page.getByRole("checkbox", { name: /^Select all/ }).check();
    const bar = page.getByRole("group", { name: "Selected rows" });
    await expect(bar).toContainText(`${COUNT - 4} selected`);
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(tick(page, 9)).toBeChecked();
    await bar.getByRole("button", { name: "Approve selected" }).click();
    await expect(page.getByRole("dialog")).toContainText(`Approve ${COUNT - 4} documents?`);
    await page.getByRole("dialog").getByRole("button", { name: "Approve selected" }).click();
    await expect.poll(() => posted.filter((call) => (call.body as { items?: unknown[] } | null)?.items).length).toBe(1);
    const sent = (posted[0].body as { items: Array<{ documentId: string; expectedContentRevision: number }> }).items;
    expect(sent).toHaveLength(COUNT - 4);
    for (const n of [FLAGGED, BLOCKED, OWN, INCOMPLETE]) expect(sent.map((d) => d.documentId)).not.toContain(documentId(n));
    expect(sent.every((d) => d.expectedContentRevision === 2)).toBe(true);

    await page.getByRole("button", { name: "Previous page", exact: true }).click();
    await tick(page, 1).check();
    await page.getByPlaceholder("Search code, file, supplier, or customer…").fill(code(1));
    await expect(page.getByRole("group", { name: "Selected rows" })).toHaveCount(0);
  });

  test("the 15-second refresh keeps the sort, the page and an open row", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await open(page, "/company/approvals", "LOCAL_ADMIN");
    await expect(page.locator(".pagination")).toContainText(`1–8 of ${COUNT} results`, { timeout: 60_000 });
    const sort = header(tables(page), "Document");
    await sort.getByRole("button").click();
    await page.getByRole("button", { name: "Next page" }).click();
    await rowOf(page, 10).getByRole("button", { name: `Details for ${code(10)}` }).click();
    const refreshed = page.waitForRequest((request) => request.url().includes("/api/documents?status=IN_REVIEW"));
    await page.clock.runFor(16_000);
    await refreshed;
    await expect(sort).toHaveAttribute("aria-sort", "ascending");
    await expect(page.locator(".pagination")).toContainText(`9–16 of ${COUNT} results`);
    await expect(belowOf(page, 10)).toContainText("Changes made");
  });

  test("on a phone nothing scrolls sideways and the buttons are on screen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await queue(page);
    const overflow = await tables(page).evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(header(tables(page), "Supplier / customer")).toBeHidden();
    const approve = page.getByRole("button", { name: "Approve", exact: true }).filter({ visible: true }).first();
    const box = await approve.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 375).toBeTruthy();
  });
});

test("at 375 pixels \"Rows per page\" shows its whole number", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "/workspace/records", "ACCOUNTANT");
  await sizes(page).selectOption("50");
  const cut = await sizes(page).evaluate((element: HTMLSelectElement) => {
    const style = getComputedStyle(element);
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.font = style.font;
    const room = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return probe.measureText("50").width - room;
  });
  expect(cut).toBeLessThanOrEqual(0);
});

// ── Pictures for the look sign-off ────────────────────────────────────────

const PICTURES = process.env.UI10_PICTURES;
const SHOTS: Array<{ name: string; url: string; role: Role; act?: (page: Page) => Promise<void> }> = [
  { name: "approvals", url: "/company/approvals", role: "LOCAL_ADMIN" },
  // After only: before UI-10 every card already showed its changes.
  { name: "approvals-open", url: "/company/approvals", role: "LOCAL_ADMIN", act: async (page) => {
    const toggle = page.getByRole("button", { name: `Details for ${code(2)}` });
    if (await toggle.count()) await toggle.click();
  } },
  { name: "documents", url: "/workspace/documents", role: "ACCOUNTANT" },
  { name: "exceptions", url: "/workspace/exceptions", role: "ACCOUNTANT" },
];

test.describe("pictures", () => {
  test.skip(!PICTURES, "set UI10_PICTURES=before or after");
  for (const shot of SHOTS) {
    for (const width of [1440, 375]) {
      for (const theme of ["light", "dark"] as const) {
        test(`${shot.name} ${width} ${theme}`, async ({ page }) => {
          await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
          await open(page, shot.url, shot.role, theme);
          await page.waitForLoadState("networkidle");
          await shot.act?.(page);
          // The list is what the pictures are of, so it sits at the top of the frame. An opened row is what its picture
          // is of, so there the changes sit in the middle.
          const opened = page.locator(".approval-changes").first();
          if (shot.name === "approvals-open" && (await opened.count())) await opened.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
          else await page.locator(".panel, [data-slot='panel']").first().evaluate((element) => element.scrollIntoView({ block: "start" }));
          await page.screenshot({ path: `docs/screenshots/ui10/${PICTURES}-${shot.name}-${width}-${theme}.png`, animations: "disabled" });
        });
      }
    }
  }
});

test("at 375 pixels a long amount in the Monthly summary stays in one piece", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "/workspace/today", "ACCOUNTANT");
  const figures = page.getByRole("group", { name: "Monthly summary" }).locator("strong");
  await expect(figures.first()).toBeVisible({ timeout: 60_000 });
  const lines = await figures.evaluateAll((all) => all.map((element) => {
    element.textContent = "RM 12,345,678.90";
    return Math.round(element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight));
  }));
  expect(lines).toEqual(lines.map(() => 1));
});

for (const theme of ["light", "dark"] as const) {
  test(`the changes in an opened approval can be read in ${theme} theme`, async ({ page }) => {
    await open(page, "/company/approvals", "LOCAL_ADMIN", theme);
    await rowOf(page, 2).getByRole("button", { name: `Details for ${code(2)}` }).click();
    await expect(page.locator(".approval-changes li").first()).toBeVisible();
    const scan = await new AxeBuilder({ page }).include(".approval-changes").withRules(["color-contrast"]).analyze();
    expect(scan.violations.flatMap((violation) => violation.nodes.map((node) => node.html))).toEqual([]);
  });
}

test("at 1440 the sort arrows do not wrap a file name or a row's actions on Documents", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page, "/workspace/documents", "ACCOUNTANT");
  await expect(page.locator(".pagination")).toContainText(`of ${COUNT} results`, { timeout: 60_000 });
  const wrapped = await tables(page).first().locator("tbody tr").evaluateAll((rows) => rows.flatMap((row) => {
    const problems: string[] = [];
    const name = row.querySelector<HTMLElement>(".document-link strong")!;
    if (name.getClientRects().length && name.offsetHeight > 1.5 * parseFloat(getComputedStyle(name).fontSize) + 4) problems.push(`name ${name.textContent}`);
    const actions = [...row.querySelectorAll<HTMLElement>(".row-actions > *")].map((element) => element.getBoundingClientRect());
    if (actions.length > 1 && actions[1]!.top >= actions[0]!.bottom) problems.push(`actions of ${name.textContent}`);
    return problems;
  }));
  expect(wrapped).toEqual([]);
  // The next header cell paints over anything that leaves its own.
  const cut = await tables(page).first().locator("th:has(button svg)").evaluateAll((cells) => cells
    .filter((cell) => cell.querySelector("button svg")!.getBoundingClientRect().right > cell.getBoundingClientRect().right + 0.5)
    .map((cell) => cell.textContent));
  expect(cut).toEqual([]);
});

// ── Switching company ─────────────────────────────────────────────────────

/**
 * Company A's admin loads the queue and ticks a row, then uses "Switch account" and signs in as company B's admin,
 * whose list is held back. Nothing of company A may show under B, while B loads or after. The app moves between these
 * pages without a reload, so anything kept in memory would still be there.
 */
test("switching company during a slow load shows no row or tick from the first company", async ({ page }) => {
  await queue(page);
  const firstCompany = page.getByText(/PB-10\d\d/);
  await expect(firstCompany.first()).toBeVisible();
  await tick(page, 1).check();
  await rowOf(page, 2).getByRole("button", { name: `Details for ${code(2)}` }).click();
  await expect(page.getByRole("group", { name: "Selected rows" })).toContainText("1 selected");

  const other = { ...(USERS.LOCAL_ADMIN as object), id: "22222222-2222-4222-8222-222222222299", name: "Other Admin",
    email: "other@second-company.example.test", tenantId: "99999999-9999-4999-8999-999999999999", tenantName: "Second Company Sdn Bhd" };
  let signedIn = true;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, "");
    if (path === "/api/auth/logout") { signedIn = false; return route.fulfill({ json: {} }); }
    if (path === "/api/auth/login") { signedIn = true; return route.fulfill({ json: other }); }
    if (path === "/api/auth/me") return signedIn ? route.fulfill({ json: other }) : route.fulfill({ status: 401, json: { detail: "Sign in" } });
    if (path === "/api/documents") {
      await held;
      return route.fulfill({ json: [] });
    }
    return route.fallback();
  });

  await page.getByRole("button", { name: "Switch account" }).click();
  await page.locator("input[type=email]").fill(other.email);
  await page.locator("input[type=password]").fill("Synthetic-only-1!");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("link", { name: "Continue to workspace" }).click();
  await page.locator('a[href="/company/approvals"]').first().click();

  await expect(page.locator(".loading-state").first()).toBeVisible();
  await expect(firstCompany).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Selected rows" })).toHaveCount(0);
  release();
  await expect(page.getByText("Nothing is waiting for approval.", { exact: false })).toBeVisible();
  await expect(firstCompany).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Selected rows" })).toHaveCount(0);
});
