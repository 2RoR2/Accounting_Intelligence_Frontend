/**
 * FE-06: the month-end close board and its evidence packs, on the Close page. The backend is faked inside the page
 * (fe06-close-board.fixtures.ts); run with `npx playwright test -c tests/browser/fe06-close-board.config.ts`.
 */
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { Backend, LONG_TITLE, USERS, type Call, type Reply, type Role } from "./fe06-close-board.fixtures";

test.skip(!process.env.FE06_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe06-close-board.config.ts");

type Options = { role?: Role; theme?: "light" | "dark"; url?: string; backend?: Backend; before?: (call: Call) => Promise<Reply | "abort" | void> | Reply | "abort" | void };

async function open(page: Page, { role = "ACCOUNTANT", theme = "light", url, backend = new Backend(role), before }: Options = {}) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.clock.setFixedTime(new Date(`${backend.today}T01:30:00Z`));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request(), target = new URL(request.url()), path = target.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[backend.role] });
    let body: Call["body"] = null;
    try { body = request.postDataJSON(); } catch { /* not JSON */ }
    const call: Call = { method: request.method(), path, query: target.searchParams, body };
    const early = await before?.(call);
    if (early === "abort") return route.abort();
    const reply = early || backend.handle(call);
    return reply ? route.fulfill(reply) : route.fulfill({ body: "" });
  });
  await page.goto(url ?? `/${role === "LOCAL_ADMIN" ? "company" : "workspace"}/close?period=2026-11`);
  return { backend, problems };
}

const step = (page: Page, key: string) => page.locator("tr").filter({ has: page.locator(`[data-step="${key}"]`) });
const status = (page: Page, key: string) => step(page, key).locator(".cl-c-status");
const dialog = (page: Page) => page.locator("dialog");
const ready = (page: Page) => expect(page.getByRole("heading", { name: "Close steps" })).toBeVisible({ timeout: 60_000 });
const writes = (backend: Backend, end: string) => backend.posted.filter((call) => call.path.endsWith(end));

async function sign(page: Page, key: string, note = "") {
  await step(page, key).getByRole("button", { name: /^Sign / }).click();
  if (note) await dialog(page).getByRole("textbox").fill(note);
  await dialog(page).getByRole("button", { name: "Sign this step" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page, key)).toHaveText("Done");
}

// ── The package's measure ─────────────────────────────────────────────────

test("a seeded month goes from open to ready for sign-off, and stays open", async ({ page }) => {
  const { backend, problems } = await open(page);
  await ready(page);
  await expect(page.getByText("5 of 11 steps done.", { exact: false })).toBeVisible();
  await expect(step(page, "final_review")).toContainText("Waits for the earlier steps.");

  // Reopen the agent's step, so a person must sign it, with fresh proof.
  await step(page, "reconciliation_done").getByRole("button", { name: /^Reopen / }).click();
  await expect(dialog(page).getByRole("button", { name: "Reopen step" })).toBeDisabled();
  await dialog(page).getByRole("textbox").fill("A bank line was missing.");
  await dialog(page).getByRole("button", { name: "Reopen step" }).click();
  await expect(step(page, "reconciliation_done")).toContainText("Reopened: A bank line was missing.");
  await sign(page, "reconciliation_done");
  await expect(step(page, "reconciliation_done")).toContainText("Signed by Aina Rahman, 08 Dec 2026, 9:30");

  await sign(page, "records_posted", "Credit note posted");
  expect(writes(backend, "records_posted/sign")[0]!.body).toEqual({ expectedRevision: 6, note: "Credit note posted" });
  for (const key of ["fraud_explained", "fixed_assets", "payroll"]) await sign(page, key);

  await expect(step(page, "bank_matched").getByRole("button", { name: /^Sign / })).toHaveCount(0);
  await expect(step(page, "bank_matched").getByRole("link", { name: "Match the lines" })).toHaveAttribute("href", "/workspace/reconciliation?status=unmatched");
  backend.settle("bank_matched");
  await page.getByRole("button", { name: "Refresh" }).click();
  await sign(page, "bank_matched");
  await expect(page.getByRole("heading", { name: /Needs attention/ })).toHaveCount(0);

  // The final review belongs to a local admin.
  await expect(step(page, "final_review")).toContainText("Local admin signs");
  await expect(step(page, "final_review").getByRole("button")).toHaveCount(0);
  backend.role = "LOCAL_ADMIN";
  await page.goto("/company/close?period=2026-11");
  await sign(page, "final_review");
  await expect(page.getByText("Every step is done. Ready for sign-off.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign off November 2026" })).toBeEnabled();
  // Signing the steps never signed off the month.
  expect(backend.posted.filter((call) => call.path.startsWith("/api/close"))).toEqual([]);
  expect(problems).toEqual([]);
});

test("exceptions stand first, and each step shows owner, due day, status, proof and who did it", async ({ page }) => {
  await open(page);
  await ready(page);
  const attention = page.locator(".cl-attention");
  await expect(attention.locator("[data-step]")).toHaveCount(2);
  await expect(attention).toContainText("Needs attention (2)");
  const top = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
  expect(await top(".cl-attention")).toBeLessThan(await top('[data-step="documents_reviewed"]'));
  expect(await top('[data-step="documents_reviewed"]')).toBeLessThan(await top(".cl-hero"));
  await expect(step(page, "bank_matched")).toContainText(LONG_TITLE);
  await expect(step(page, "bank_matched")).toContainText("Accountant");
  await expect(step(page, "bank_matched")).toContainText("4 Dec 2026");
  await expect(step(page, "bank_matched")).toContainText("Overdue");
  await expect(step(page, "bank_matched")).toContainText("RM 4,310.55");
  await expect(step(page, "bank_matched")).toContainText("No pack for this step");
  await expect(step(page, "reconciliation_done")).toContainText("Ticked by the Close agent");
  await expect(step(page, "documents_reviewed")).toContainText("Signed by Aina Rahman, 02 Dec 2026, 10:14");
  await expect(page.locator(".cl-all-checks")).not.toHaveAttribute("open", "");
});

// ── Signing when things go wrong ──────────────────────────────────────────

test("a double click signs once", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const { backend } = await open(page, { before: async (call) => { if (call.path.endsWith("/payroll/sign")) await held; } });
  await ready(page);
  await step(page, "payroll").getByRole("button", { name: /^Sign / }).click();
  await dialog(page).getByRole("button", { name: "Sign this step" }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(dialog(page).getByRole("button", { name: "Saving…" })).toBeDisabled();
  release();
  await expect(status(page, "payroll")).toHaveText("Done");
  await expect(page.locator(".cl-notice")).toBeFocused();
  expect(writes(backend, "/sign")).toHaveLength(1);
});

test("a step that changed meanwhile is refused, read again, and can then be signed", async ({ page }) => {
  const { backend } = await open(page);
  await ready(page);
  await step(page, "payroll").getByRole("button", { name: /^Sign / }).click();
  backend.step("payroll").revision += 1;
  await dialog(page).getByRole("button", { name: "Sign this step" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("This step has changed.");
  await expect(status(page, "payroll")).toHaveText("Ready to sign");
  await dialog(page).getByRole("button", { name: "Sign this step" }).click();
  await expect(status(page, "payroll")).toHaveText("Done");
  expect(writes(backend, "/sign").map((call) => call.body!.expectedRevision)).toEqual([1, 2]);
});

const DIFFERENCE = "The newest evidence pack for SYN-0001 shows a difference of RM 12.00.";
/** The bank reconciliation waits for a person's signature. */
function unsigned(noteReason?: string) {
  const backend = new Backend("ACCOUNTANT");
  Object.assign(backend.step("reconciliation_done"), { done: undefined, reopened: 1, reason: "A bank line was missing.", needsPerson: true, noteReason });
  return backend;
}

test("over a pack that shows a difference, the box says why and waits for a real note", async ({ page }) => {
  const { backend } = await open(page, { backend: unsigned(DIFFERENCE) });
  await ready(page);
  await step(page, "reconciliation_done").getByRole("button", { name: /^Sign / }).click();
  await expect(dialog(page).getByRole("note")).toHaveText(DIFFERENCE);
  const note = dialog(page).getByLabel("Note (needed)"), confirm = dialog(page).getByRole("button", { name: "Sign this step" });
  await expect(confirm).toBeDisabled();
  await note.fill("   ");
  await expect(confirm).toBeDisabled();
  await note.fill("The bank posted the fee in December.");
  await confirm.click();
  await expect(status(page, "reconciliation_done")).toHaveText("Done");
  expect(writes(backend, "/sign").map((call) => call.body!.note)).toEqual(["The bank posted the fee in December."]);
  // A step that needs none asks as before.
  await step(page, "payroll").getByRole("button", { name: /^Sign / }).click();
  await expect(dialog(page).getByLabel("Note (optional)")).toBeVisible();
  await expect(dialog(page).getByRole("note")).toHaveCount(0);
  await expect(confirm).toBeEnabled();
});

test("a pack that changed while the box was open: the refusal is shown, the note is kept and the board is read again", async ({ page }) => {
  const { backend } = await open(page, { backend: unsigned() });
  await ready(page);
  await step(page, "reconciliation_done").getByRole("button", { name: /^Sign / }).click();
  await dialog(page).getByLabel("Note (optional)").fill("  ");
  backend.step("reconciliation_done").noteReason = DIFFERENCE;
  await dialog(page).getByRole("button", { name: "Sign this step" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText(`${DIFFERENCE} Write a note that says why you sign this step.`);
  const note = dialog(page).getByLabel("Note (needed)");
  await expect(note, "what was typed is kept").toHaveValue("  ");
  await expect(dialog(page).getByRole("button", { name: "Sign this step" })).toBeDisabled();
  await note.fill("The bank posted the fee in December.");
  await dialog(page).getByRole("button", { name: "Sign this step" }).click();
  await expect(status(page, "reconciliation_done")).toHaveText("Done");
  expect(writes(backend, "/sign")).toHaveLength(2);
});

test("a lost answer is not taken for a failure: the board is read again and shows the signature", async ({ page }) => {
  const backend = new Backend("ACCOUNTANT");
  await open(page, { backend, before: (call) => { if (call.path.endsWith("/payroll/sign")) { backend.handle(call); return "abort"; } } });
  await ready(page);
  await step(page, "payroll").getByRole("button", { name: /^Sign / }).click();
  await dialog(page).getByRole("button", { name: "Sign this step" }).click();
  await expect(page.locator(".cl-notice")).toContainText("is already done, by Aina Rahman.");
  await expect(status(page, "payroll")).toHaveText("Done");
  expect(writes(backend, "/sign")).toHaveLength(1);
});

// ── Evidence packs ────────────────────────────────────────────────────────

const files = (call: Call): Reply | void => {
  if (/\/(page|workbook)$/.test(call.path)) return { status: 200, json: { made: "up" } };
};

test("a pack opens with its facts, and its PDF and workbook download", async ({ page }) => {
  await open(page, { before: files });
  await ready(page);
  await step(page, "reconciliation_done").getByRole("button", { name: "Open pack v1, SYN-0001" }).click();
  for (const words of ["Evidence pack v1", "Bank reconciliation", "30 Nov 2026", "Reviewed", "Aina Rahman, 04 Dec 2026", "by the Close agent"]) await expect(dialog(page)).toContainText(words);
  for (const [button, name] of [["Download PDF", "bank-reconciliation-evidence-2026-11-30-v1.pdf"], ["Download workbook", "bank-reconciliation-evidence-2026-11-30-v1.xlsx"]]) {
    const wait = page.waitForEvent("download");
    await dialog(page).getByRole("button", { name: button }).click();
    expect((await wait).suggestedFilename()).toBe(name);
  }
  const asked = page.waitForRequest("**/evidence-packs/pack-1/page"), popup = page.waitForEvent("popup");
  await dialog(page).getByRole("button", { name: "Open the PDF" }).click();
  await Promise.all([asked, popup]);
});

test("a file that is refused says why, and a pack that is gone says so", async ({ page }) => {
  await open(page, { url: "/workspace/close?period=2026-11&pack=pack-1", before: (call) => {
    if (call.path.endsWith("/workbook")) return { status: 403, json: { detail: { code: "EVIDENCE_DOCUMENT_NOT_ALLOWED", message: "This workbook names a document you may not open." } } };
  } });
  await expect(dialog(page)).toContainText("Evidence pack v1", { timeout: 60_000 });
  await dialog(page).getByRole("button", { name: "Download workbook" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("This workbook names a document you may not open.");
  await dialog(page).getByRole("button", { name: "Close dialog" }).click();
  await expect(page).toHaveURL(/close\?period=2026-11$/);
  await page.goto("/workspace/close?period=2026-11&pack=gone");
  await expect(dialog(page)).toContainText("This evidence pack was not found.");
  await expect(dialog(page).getByRole("button", { name: "Try again" })).toBeVisible();
});

test("another pack is built only after a confirmation that names the one there, and only once", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const { backend } = await open(page, { before: async (call) => { if (call.method === "POST") await held; } });
  await ready(page);
  const cell = step(page, "reconciliation_done");
  await cell.getByRole("button", { name: "Build pack" }).click();
  await expect(dialog(page).getByRole("button", { name: "Build pack" })).toBeDisabled();
  await dialog(page).getByRole("combobox").selectOption("SYN-0002");
  await expect(dialog(page).getByRole("alert")).toContainText("Pack v1 for SYN-0002 up to 30 Nov 2026 already exists. It is reviewed by Aina Rahman");
  await dialog(page).getByRole("button", { name: "Keep v1" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(writes(backend, "evidence-packs")).toHaveLength(0);

  await cell.getByRole("button", { name: "Build pack" }).click();
  await dialog(page).getByRole("combobox").selectOption("SYN-0002");
  await dialog(page).getByRole("button", { name: "Build another pack, v2" }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(dialog(page).getByRole("button", { name: "Building…" })).toBeDisabled();
  await expect(cell.locator("button", { hasText: "Building…" })).toBeDisabled();
  release();
  await expect(page.locator(".cl-notice")).toContainText("Pack v2 is built. The books have not changed since v1");
  await expect(cell).toContainText("Review pending");
  expect(writes(backend, "evidence-packs").map((call) => call.body)).toEqual([{ template: "bank_reconciliation", asOf: "2026-11-30", bankAccountRef: "SYN-0002" }]);
});

test("a pack built by someone else while the box is open stops the build", async ({ page }) => {
  const { backend } = await open(page);
  await ready(page);
  await step(page, "reconciliation_done").getByRole("button", { name: "Build pack" }).click();
  await dialog(page).getByRole("combobox").selectOption("SYN-0001");
  backend.packs.push({ ...backend.packs[0]!, id: "pack-9", version: 2, createdAt: "2026-12-08T01:00:00+00:00" });
  await dialog(page).getByRole("button", { name: "Build another pack, v2" }).click();
  await expect(dialog(page)).toContainText("Nothing more was built.");
  await expect(dialog(page)).toContainText("Pack v2 for SYN-0001");
  expect(writes(backend, "evidence-packs")).toHaveLength(0);
});

test("a build with no answer is looked up; if it is not there yet, the button waits for Refresh", async ({ page }) => {
  let stored = true;
  const backend = new Backend("ACCOUNTANT");
  await open(page, { backend, before: (call) => { if (call.method === "POST") { if (stored) backend.handle(call); return "abort"; } } });
  await ready(page);
  const cell = step(page, "reconciliation_done");
  const build = async (name: string) => {
    await cell.getByRole("button", { name: "Build pack" }).click();
    await dialog(page).getByRole("combobox").selectOption("SYN-0001");
    await dialog(page).getByRole("button", { name }).click();
  };
  await build("Build another pack, v2");
  await expect(page.locator(".cl-notice")).toContainText("Pack v2 is built.");
  stored = false;
  await build("Build another pack, v3");
  await expect(dialog(page)).toContainText("The pack may still be on its way.");
  await expect(dialog(page).getByRole("button", { name: /Build another/ })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Keep v2" }).click();
  await expect(cell.getByRole("button", { name: "Build pack" })).toBeDisabled();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(cell.getByRole("button", { name: "Build pack" })).toBeEnabled();
});

// ── Other states ──────────────────────────────────────────────────────────

test("while the steps load the rest of the page is usable; when they fail the check list opens", async ({ page }) => {
  let release = () => {}, fail = true;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await open(page, { before: async (call) => {
    if (call.path !== "/api/agents/close-board" || !fail) return;
    await held;
    return { status: 500, json: { detail: { code: "INTERNAL", message: "The books could not be read." } } };
  } });
  await expect(page.locator(".cl-panel .loading-state")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Missing documents" })).toBeVisible();
  release();
  await expect(page.getByText("The close steps could not be loaded.", { exact: false })).toBeVisible();
  await expect(page.locator(".cl-all-checks")).toHaveAttribute("open", "");
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(step(page, "payroll")).toBeVisible();
});

test("a list of packs or a source that cannot be read is said, never shown as empty", async ({ page }) => {
  const backend = new Backend("ACCOUNTANT");
  backend.unread = ["suspicious"];
  await open(page, { backend, before: (call) => (call.path === "/api/agents/evidence-packs" ? { status: 500, json: {} } : undefined) });
  await ready(page);
  await expect(page.getByText("Could not be read just now: Fraud warnings.", { exact: false })).toBeVisible();
  await expect(step(page, "reconciliation_done")).toContainText("The list of packs could not be read.");
});

test("a closed month shows its steps and offers no action; with none kept it says so", async ({ page }) => {
  const backend = new Backend("ACCOUNTANT");
  backend.closed = true;
  await open(page, { backend });
  await ready(page);
  await expect(page.getByText("The month is closed, so its steps cannot change.", { exact: false })).toBeVisible();
  await expect(page.locator(".cl-steps").getByRole("button", { name: /^(Sign|Reopen|Build)/ })).toHaveCount(0);
  backend.steps = [];
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("No steps were kept for November 2026.")).toBeVisible();
});

test("changing the month quickly never shows the first month's steps under the second", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  const october = { code: "2026-10", label: "October 2026", startsOn: "2026-10-01", endsOn: "2026-10-31", status: "closed", periodId: "p-10", source: "accounting_period" };
  const backend = new Backend("ACCOUNTANT");
  await open(page, { backend, before: async (call) => {
    if (call.path === "/api/close/2026-10") return { status: 200, json: { ...backend.close(), period: october } };
    if (call.path === "/api/agents/close-board" && call.query.get("period") === "2026-10") return { status: 200, json: { ...backend.board(), period: october, live: false, steps: [], sources: [] } };
    if (call.path === "/api/agents/close-board") await held;
  } });
  await expect(page.getByRole("heading", { name: "Close November 2026" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Period to close").selectOption("2026-10");
  await expect(page.getByText("No steps were kept for October 2026.")).toBeVisible();
  release();
  await page.waitForTimeout(500);
  await expect(page.locator("[data-step]")).toHaveCount(0);
});

test("steps still open are said at sign-off and do not block it", async ({ page }) => {
  const backend = new Backend("LOCAL_ADMIN");
  backend.settle("bank_matched");
  await open(page, { role: "LOCAL_ADMIN", backend });
  await ready(page);
  await expect(page.locator(".cl-hero")).toContainText("6 close steps are not done:");
  await page.getByRole("button", { name: "Sign off November 2026" }).click();
  await expect(dialog(page)).toContainText("You can still sign off.");
  await expect(dialog(page).getByRole("button", { name: "Sign off and close the month" })).toBeEnabled();
});

// ── Widths, themes and contrast ───────────────────────────────────────────

for (const theme of ["light", "dark"] as const) {
  test(`nothing scrolls sideways and the text can be read in ${theme} theme`, async ({ page }) => {
    const backend = new Backend("ACCOUNTANT");
    backend.step("payroll").noteReason = DIFFERENCE;
    await open(page, { theme, backend });
    await ready(page);
    for (const width of [1440, 1024, 768, 375]) {
      await page.setViewportSize({ width, height: 900 });
      const wide = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll<HTMLElement>(".cl-steps")]
        .filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => `${element.className} ${element.scrollWidth}>${element.clientWidth}`));
      expect(wide, `at ${width}`).toEqual([]);
      const scan = await new AxeBuilder({ page }).include(".close-page").withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(scan.violations.map((item) => `${width} ${item.id}: ${item.nodes.map((node) => node.html).join(" | ").slice(0, 600)}`)).toEqual([]);
    }
    for (const [name, title] of [[/^Sign Payroll/, "Sign"], [/^Reopen All/, "Reopen"], [/^Open pack v1, SYN-0001/, "Evidence pack v1"], [/^Build pack/, "Build an evidence pack"]] as const) {
      await page.getByRole("button", { name }).click();
      await expect(dialog(page)).toContainText(title);
      if (title.startsWith("Build")) await dialog(page).getByRole("combobox").selectOption("SYN-0001");
      expect(await dialog(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().right <= innerWidth), title).toBe(true);
      // A button fades from disabled to enabled; measure the colours once that is over.
      await page.waitForFunction(() => document.getAnimations().every((item) => item.playState !== "running" || item.effect?.getTiming().iterations === Infinity));
      const scan = await new AxeBuilder({ page }).include("dialog").withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(scan.violations.map((item) => `${title} ${item.id}: ${item.nodes.map((node) => node.html).join(" | ").slice(0, 600)}`)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
    }
  });
}

// ── Pictures ──────────────────────────────────────────────────────────────

const WHEN = process.env.FE06_PICTURES;
test.describe("pictures", () => {
  test.skip(!WHEN, "set FE06_PICTURES=before or after");
  for (const width of [1440, 375]) for (const theme of ["light", "dark"] as const) {
    test(`${width} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, { theme });
      await expect(page.getByRole("heading", { name: "Close November 2026" })).toBeVisible({ timeout: 60_000 });
      const shot = (name: string, fullPage: boolean) => page.screenshot({ path: `docs/screenshots/fe06/${WHEN}-${name}-${width}-${theme}.png`, fullPage, animations: "disabled" });
      if (WHEN === "before") return void await shot("close", true);
      await expect(step(page, "payroll")).toBeVisible();
      await shot("close", true);
      await step(page, "payroll").getByRole("button", { name: /^Sign / }).click();
      await shot("sign", false);
      await page.keyboard.press("Escape");
      await step(page, "reconciliation_done").getByRole("button", { name: "Open pack v1, SYN-0001" }).click();
      await expect(dialog(page)).toContainText("Evidence pack v1");
      await shot("pack", false);
      await page.keyboard.press("Escape");
      await step(page, "reconciliation_done").getByRole("button", { name: "Build pack" }).click();
      await dialog(page).getByRole("combobox").selectOption("SYN-0001");
      await shot("build", false);
    });
  }
});
