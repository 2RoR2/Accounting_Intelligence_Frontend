/**
 * FE-02 for SEC-06: the held bank account on the review page and the call-back form. The backend is faked inside the
 * page as in fe02.spec.ts (synthetic data, no backend or database), with SEC-06's rules for what is held and refused.
 * Run it with fe02.config.ts.
 */
import { mkdirSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fakeBackend } from "./ui06-fake-backend";

test.skip(!process.env.FE02_OWN_CONFIG, "run with: npx playwright test -c tests/browser/fe02.config.ts");

const AREA = { ACCOUNTANT: "workspace", LOCAL_ADMIN: "company" } as const;
type Role = keyof typeof AREA;
type Json = Record<string, unknown>;
const documentId = (n: number) => `33333333-3333-4333-8333-3333333333${String(n).padStart(2, "0")}`;
/** An utility bill still with the accountant, and a supplier invoice waiting for the admin. */
const OPEN_BILL = documentId(2), SUBMITTED = documentId(4);
const NUMBERS = [
  { id: "eeeeeeee-0000-4000-8000-000000000001", name: null, phone: "+60 3-5555 0142", onFileSince: "2025-03-04T02:00:00Z" },
  { id: "eeeeeeee-0000-4000-8000-000000000002", name: "Accounts desk", phone: "+60 3-5555 0177", onFileSince: "2026-02-11T02:00:00Z" },
];
/** Fraud Shield's own finding (backend services/insights/fraud.py): the hold reads the same check, so a held bill always has it. */
const WARNING = { code: "FS-BANK-CHANGE", severity: "high", title: "Bank account changed",
  message: "The bank account printed on this document (ending 7781) differs from the one on Contoh Utilities Sdn Bhd's last 4 approved documents (ending 2045).",
  evidence: [{ label: "Printed on this document", value: "ending 7781" }, { label: "On approved documents", value: "ending 2045 (4 documents, latest 2026-11-18)" }],
  action: "Call the supplier on a phone number you already have (not one printed on this document) and confirm the new account before paying." };
const EARLIER = { id: "c1", contentRevision: 1, accountLast4: "7781", supplier: "Contoh Utilities Sdn Bhd", calledByName: "Aina Rahman",
  numberUsed: "+60 3-5555 0142", calledAt: "2026-12-14T03:10:00Z", answeredBy: null, result: "no_answer", recordedAt: "2026-12-14T03:12:00Z" };

class PayeeServer {
  checked = true;
  numbers: Json[] = NUMBERS;
  calls: Json[] = [EARLIER];
  notice: { title: string; text: string } | null = null;
  posts: Json[] = [];
  approvals = 0;
  /** What to do with the next record: act and lose the answer, never arrive, or refuse. */
  next: "lose" | "drop" | { status: number; code: string; message: string } | null = null;
  held = () => !this.notice && this.calls[0]?.result !== "confirmed";
  state = (id: string) => ({ documentId: id, contentRevision: id === OPEN_BILL ? 1 : 4, checked: this.checked, notice: this.notice, accountChanged: this.checked, accountLast4: this.checked ? "7781" : null,
    flag: null, holdEnabled: true, held: this.held(), numbers: this.checked ? this.numbers : [], callBacks: this.calls });
}

async function open(page: Page, role: Role, id: string, change: (server: PayeeServer) => void = () => {}, theme: "light" | "dark" = "light") {
  await fakeBackend(page, role, true, theme);
  const server = new PayeeServer();
  change(server);
  await page.route("**/api/agents/payee/documents/**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: server.state(id) });
    const body = request.postDataJSON() as Json;
    server.posts.push(body);
    const next = server.next;
    server.next = null;
    if (next === "drop") return route.abort("connectionreset");
    if (next && next !== "lose") return route.fulfill({ status: next.status, json: { detail: { code: next.code, message: next.message, requestId: "synthetic" } } });
    const call = { ...EARLIER, id: `c${server.calls.length + 1}`, calledAt: body.calledAt, answeredBy: body.answeredBy, result: body.result,
      numberUsed: NUMBERS.find((number) => number.id === body.numberId)!.phone };
    server.calls = [call, ...server.calls];
    return next === "lose" ? route.abort("connectionreset") : route.fulfill({ status: 201, json: call });
  });
  await page.route(/\/api\/insights\/fraud(\?|\/)/, (route) => route.request().method() === "POST" ? route.fulfill({ json: {} })
    : server.checked ? route.fulfill({ json: { documentId: id, flags: [WARNING], acknowledgements: [] } }) : route.fulfill({ status: 404, json: { detail: "Document not found." } }));
  await page.route(`**/api/documents/${id}/review/decision`, (route) => {
    server.approvals += 1;
    return server.held()
      ? route.fulfill({ status: 409, json: { detail: { code: "PAYEE_ACCOUNT_HELD", message: "The bank account on this bill changed. Call the supplier first.", requestId: "synthetic" } } })
      : route.fulfill({ json: {} });
  });
  await page.goto(`/${AREA[role]}/documents/${id}`);
  return server;
}
/** One of the server's own texts (backend services/insights/fraud.py, account_notice). A bill has this or a hold. */
const NOTICE = { title: "Bank account not compared", text: "This bill asks for payment to an account ending 4417. No bank account is on record from this supplier's approved bills, so there is nothing to compare it with. Check it before you approve." };
/** The server's text can hold a name printed on the bill (account_notice, an account in another name). */
const inName = (name: string) => ({ ...NOTICE, text: `This bill asks for payment to an account ending 1196 in the name "${name}", which does not match this supplier's name. No bank account is on record from this supplier's approved bills, so there is nothing to compare it with. Check it before you approve.` });
const noted = (server: PayeeServer) => { server.checked = false; server.calls = []; server.notice = NOTICE; };
const panel = (page: Page) => page.getByRole("region", { name: "Bank account check" });
const form = (page: Page) => page.getByRole("dialog", { name: "Record a call to the supplier" });
async function fill(page: Page, result: RegExp, answeredBy?: string) {
  await panel(page).getByRole("button", { name: "Record a call" }).click();
  await form(page).getByLabel("Number called").selectOption({ label: "Accounts desk, +60 3-5555 0177" });
  await form(page).getByLabel("Date and time of the call").fill("2026-12-15T09:05");
  await form(page).getByRole("radio", { name: result }).check();
  if (answeredBy) await form(page).getByLabel("Who answered").fill(answeredBy);
}
const record = (page: Page) => form(page).getByRole("button", { name: "Record call" });

test.describe("behaviour", () => {
  for (const [role, id] of [["ACCOUNTANT", OPEN_BILL], ["LOCAL_ADMIN", SUBMITTED]] as const) {
    test(`${role}: a held bill says why, and one confirmed call is recorded once`, async ({ page }) => {
      const server = await open(page, role, id);
      await expect(panel(page)).toContainText("On hold: the bank account changed", { timeout: 60_000 });
      await expect(panel(page)).toContainText("an account ending 7781");
      await expect(page.locator(".shield-chip"), "the hold and Fraud Shield agree").toHaveText("1 warning");
      await expect(panel(page)).toContainText("+60 3-5555 0177");
      await expect(panel(page)).toContainText("on file since 11 Feb 2026");
      await expect(panel(page).getByRole("listitem")).toContainText("Nobody answered, account ending 7781");
      await expect(panel(page).getByRole("button"), "one way forward, and it is a call").toHaveText(["Record a call"]);
      await fill(page, /They confirmed/, "Synthetic Clerk");
      await record(page).dblclick();
      await expect(form(page)).toBeHidden();
      await expect(panel(page)).toContainText("The new bank account was confirmed by phone");
      await expect(panel(page)).toContainText("Call recorded.");
      await expect(panel(page).getByRole("listitem")).toHaveCount(2);
      expect(server.posts).toEqual([{ numberId: NUMBERS[1].id, calledAt: "2026-12-15T09:05:00+08:00", answeredBy: "Synthetic Clerk", result: "confirmed",
        expectedContentRevision: id === OPEN_BILL ? 1 : 4, accountLast4: "7781" }]);
    });
  }

  test("nothing is sent until the form is complete, and an unanswered call names nobody", async ({ page }) => {
    const server = await open(page, "ACCOUNTANT", OPEN_BILL);
    await panel(page).getByRole("button", { name: "Record a call" }).click({ timeout: 60_000 });
    await record(page).click();
    for (const text of ["Choose the number you called.", "Give the date and time of the call.", "Choose what happened."]) await expect(form(page)).toContainText(text);
    await form(page).getByLabel("Date and time of the call").fill("2026-12-15T10:00");
    await expect(form(page)).toContainText("The call cannot be in the future.");
    expect(server.posts).toHaveLength(0);
    await form(page).getByRole("button", { name: "Cancel" }).click();
    await fill(page, /Nobody answered/);
    await expect(form(page).getByLabel("Who answered")).toHaveCount(0);
    await record(page).click();
    await expect(panel(page)).toContainText("Call recorded.");
    await expect(panel(page), "still held").toContainText("On hold: the bank account changed");
    expect(server.posts).toMatchObject([{ answeredBy: null, result: "no_answer" }]);
  });

  test("a lost answer is not sent again: the page shows what the server recorded", async ({ page }) => {
    const server = await open(page, "ACCOUNTANT", OPEN_BILL, (start) => { start.next = "lose"; });
    await expect(panel(page)).toBeVisible({ timeout: 60_000 });
    await fill(page, /did not confirm/, "Synthetic Clerk");
    await record(page).click();
    await expect(panel(page).getByRole("alert")).toContainText("it is not known whether the call was recorded");
    await expect(form(page)).toBeHidden();
    await expect(panel(page).getByRole("listitem").first()).toContainText("They did not confirm it");
    expect(server.posts).toHaveLength(1);
  });

  test("a refusal of what was typed keeps the form; a changed document closes it", async ({ page }) => {
    const server = await open(page, "ACCOUNTANT", OPEN_BILL, (start) => { start.next = { status: 422, code: "PAYEE_CALL_TIME", message: "The call must be after the document arrived and not in the future." }; });
    await expect(panel(page)).toBeVisible({ timeout: 60_000 });
    await fill(page, /They confirmed/, "Synthetic Clerk");
    await record(page).click();
    await expect(form(page)).toContainText("The call must be after the document arrived");
    await expect(form(page).getByLabel("Who answered")).toHaveValue("Synthetic Clerk");
    server.next = { status: 409, code: "PAYEE_DOCUMENT_CHANGED", message: "The document changed." };
    await record(page).click();
    await expect(form(page)).toBeHidden();
    await expect(panel(page).getByRole("alert")).toContainText("Not recorded. The document changed");
    expect(server.calls).toHaveLength(1);
  });

  test("with no number on file, or no comparison, no call can be recorded and no way round is offered", async ({ page }) => {
    await open(page, "LOCAL_ADMIN", SUBMITTED, (start) => { start.numbers = []; start.calls = []; });
    await expect(panel(page)).toContainText("No phone number was on file for this supplier before the bill arrived", { timeout: 60_000 });
    await expect(panel(page).getByRole("button")).toHaveCount(0);
    await open(page, "LOCAL_ADMIN", SUBMITTED, (start) => { start.checked = false; start.calls = []; });
    await expect(panel(page)).toContainText("the bank account could not be checked", { timeout: 60_000 });
    await expect(panel(page).getByRole("button")).toHaveCount(0);
  });

  test("an account that was not compared is said in the server's words, as plain text, and asks for nothing", async ({ page }) => {
    const server = await open(page, "LOCAL_ADMIN", SUBMITTED, noted);
    await page.route(/\/api\/insights\/fraud(\?|\/)/, (route) => route.fulfill({ json: { documentId: SUBMITTED, flags: [], notes: [{ code: "PAYEE-NOT-KNOWN", ...NOTICE }], acknowledgements: [] } }));
    const line = page.getByRole("region", { name: NOTICE.title });
    await expect(line.getByRole("heading", { name: NOTICE.title })).toBeVisible({ timeout: 60_000 });
    await expect(line.getByText(NOTICE.text, { exact: true })).toBeVisible();
    await expect(line.getByRole("button")).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
    // Another case, in words this page has never seen, and with a tag in them: shown as it comes, never drawn.
    server.notice = { title: "Bank account in another name", text: "The account is in the name <b>SAMPLE</b> & Sons." };
    await page.reload();
    await expect(page.getByRole("region", { name: "Bank account in another name" })).toContainText("The account is in the name <b>SAMPLE</b> & Sons.", { timeout: 60_000 });
    await expect(page.locator(".payee-hold b")).toHaveCount(0);
    // No reason is asked for, and approval is not blocked.
    await page.getByRole("button", { name: "Approve document" }).click();
    await expect.poll(() => server.approvals).toBe(1);
    await expect(page.getByRole("dialog", { name: "Approve despite warnings?" })).toHaveCount(0);
  });

  test("a printed name in the line is plain text and wraps on a phone, even without spaces", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const server = await open(page, "ACCOUNTANT", OPEN_BILL, noted);
    for (const name of ["Someone Else", "<img src=x onerror=alert(1)>", "SAMPLE".repeat(20)]) {
      server.notice = inName(name);
      await page.reload();
      const line = page.getByRole("region", { name: NOTICE.title });
      await expect(line.getByText(server.notice.text, { exact: true })).toBeVisible({ timeout: 60_000 });
      await expect(line.locator("img")).toHaveCount(0);
      expect(await line.evaluate((box) => [box, ...box.querySelectorAll("*")].every((part) => part.scrollWidth <= part.clientWidth + 1 || part.closest("svg"))), name).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), name).toBeLessThanOrEqual(0);
    }
  });

  test("the approval of a held bill is still the server's to refuse", async ({ page }) => {
    const server = await open(page, "LOCAL_ADMIN", SUBMITTED);
    await expect(panel(page)).toBeVisible({ timeout: 60_000 });
    const approve = page.getByRole("button", { name: "Approve document" });
    await approve.click();
    const anyway = page.getByRole("dialog", { name: "Approve despite warnings?" });
    await anyway.getByRole("textbox").fill("Synthetic reason.");
    await anyway.getByRole("button", { name: /^Approve/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Call the supplier first" })).toBeVisible();
    await expect(panel(page)).toContainText("On hold");
    expect(server.approvals).toBe(1);
  });

  test("a check that cannot be loaded says so, and a bill with nothing to say shows nothing", async ({ page }) => {
    await fakeBackend(page, "ACCOUNTANT", true);
    let status = 503;
    await page.route("**/api/agents/payee/documents/**", (route) => route.fulfill({ status, json: { detail: "Not now." } }));
    await page.goto(`/workspace/documents/${OPEN_BILL}`);
    await expect(page.getByText("The bank account check could not be loaded.")).toBeVisible({ timeout: 60_000 });
    status = 404;
    await page.locator(".payee-hold").getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".payee-hold")).toHaveCount(0);
  });
});

const SIZES = [{ width: 1440, height: 1000 }, { width: 375, height: 812 }];
const SHOTS: Array<{ name: string; change?: (server: PayeeServer) => void; dialog?: boolean }> = [
  { name: "held-bill" },
  { name: "held-bill-no-number", change: (server) => { server.numbers = []; server.calls = []; } },
  { name: "held-bill-confirmed", change: (server) => { server.calls = [{ ...EARLIER, id: "c2", result: "confirmed", answeredBy: "Synthetic Clerk", calledAt: "2026-12-15T01:05:00Z" }, EARLIER]; } },
  { name: "held-bill-call", dialog: true },
  { name: "not-compared", change: noted },
  { name: "not-compared-other-name", change: (server) => { noted(server); server.notice = inName("Someone Else"); } },
];

test.describe("axe and width", () => {
  for (const theme of ["light", "dark"] as const) for (const size of SIZES) test(`${theme} at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const shot of SHOTS) {
      await open(page, "ACCOUNTANT", OPEN_BILL, shot.change, theme);
      await expect(page.locator("section.payee-hold")).toBeVisible({ timeout: 60_000 });
      if (shot.dialog) { await fill(page, /They confirmed/); await record(page).click(); }
      await page.waitForLoadState("networkidle");
      const scan = await new AxeBuilder({ page }).include(shot.dialog ? "dialog" : ".payee-hold").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect.soft(scan.violations.map((item) => `${item.id}: ${item.nodes.map((node) => node.target.join(" ")).join(", ")}`), shot.name).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${shot.name}: no sideways scroll`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe("pictures", () => {
  const when = process.env.FE02_PICTURES;
  test.skip(!when, "set FE02_PICTURES=before or after to write docs/screenshots/fe02");
  for (const size of SIZES) for (const theme of ["light", "dark"] as const) test(`${size.width} ${theme}`, async ({ page }) => {
    mkdirSync("docs/screenshots/fe02", { recursive: true });
    for (const shot of when === "before" ? SHOTS.slice(0, 1) : SHOTS) {
      await page.setViewportSize(size);
      await open(page, "ACCOUNTANT", OPEN_BILL, shot.change, theme);
      await expect(when === "before" ? page.locator(".review-pane-head") : page.locator("section.payee-hold")).toBeVisible({ timeout: 60_000 });
      if (shot.dialog) await fill(page, /They confirmed/, "Synthetic Clerk");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(900);
      await page.screenshot({ path: `docs/screenshots/fe02/${when}-${shot.name}-${size.width}-${theme}.png` });
    }
  });
});
