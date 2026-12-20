/**
 * UI-04: the six places that asked with the browser's `window.confirm` now ask with `useConfirm()`, which answers
 * later. These tests check each place in the real app, so a slip in the async rewrite cannot run a destructive
 * action without asking, or never run it:
 *   - Cancel and Escape: no write request and no navigation; the row is still there.
 *   - Confirm: exactly one write request, with the same method and path as before, or exactly one navigation.
 *   - The text: title and description together read as the old `window.confirm` sentence.
 *
 * The backend is a fake inside the page (page.route) answering from ui-baseline.fixtures.ts plus a few records
 * below: synthetic data only, no backend or database. History pushes are counted by wrapping `history.pushState`,
 * which the Next.js router calls for each client navigation.
 *
 *   npx playwright test -c tests/browser/ui04-confirm-sites.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

const STAMP = "2026-12-10 09:00:00+00:00";
const PAYMENT_ID = "99999999-9999-4999-8999-999999999901";
const ATTACHMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
const SHARE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01";
const TAG_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccc01";
const NET_14_ID = "88888888-8888-4888-8888-888888888812";
const PRODUCT_1_ID = "77777777-7777-4777-8777-777777777701";
const REVIEW_FIRST = "33333333-3333-4333-8333-333333333301";
const REVIEW_NEXT = "33333333-3333-4333-8333-333333333313";

/** A posted customer payment: "ready", so the share links show, and attachable, so the attachments show. */
const PAYMENT = {
  id: PAYMENT_ID, type: "payment", number: "PAY-0001", contactId: null, contactName: "Synthetic Customer Sdn Bhd",
  documentDate: "2026-12-10", dueDate: null, currency: "MYR", referenceNo: "REF-1", subtotal: "100.00", taxAmount: "0.00",
  amount: "100.00", outstanding: "0.00", posts: true, posted: true, journalId: null, createdAt: STAMP, updatedAt: STAMP,
  source: "typed", status: "ready", description: null, bankAccountId: null, lines: [], allocations: [], tags: [], fields: {},
};
const ATTACHMENTS = {
  items: [{ id: ATTACHMENT_ID, kind: "link", name: "Bank slip", mediaType: null, sizeBytes: null, url: "https://example.com/slip",
    fileUrl: null, uploadedBy: "Farid Ismail", createdAt: STAMP }],
  maxBytes: 10_485_760, maxItems: 10,
};
const SHARE = { id: SHARE_ID, recipient: "customer@example.test", status: "active", expiresAt: "2026-12-24 09:00:00+00:00",
  createdAt: STAMP, lastOpenedAt: null, openCount: 0 };
const TAG = { id: TAG_ID, kind: "tag", code: null, name: "Urgent", description: null, data: {}, isActive: true,
  ledgerAccountId: null, ledgerAccountCode: null, createdAt: STAMP, updatedAt: STAMP };

type Write = { method: string; path: string };

/** Signs in as `role`, fakes the backend and counts every write request and every history push. */
async function open(page: Page, role: Role, url: string, warm: string[] = []) {
  const writes: Write[] = [];
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.addInitScript(() => {
    const pushes: string[] = [];
    (window as unknown as { __pushes: string[] }).__pushes = pushes;
    const push = history.pushState.bind(history);
    history.pushState = (state, unused, next) => {
      if (next != null) pushes.push(String(next));
      return push(state, unused, next);
    };
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const path = pathname.replace(/\/$/, "");
    const method = request.method();
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[role] });
    if (method !== "GET" && method !== "HEAD") writes.push({ method, path });
    const own = ownAnswer(method, path);
    if (own !== undefined) return route.fulfill({ json: own });
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = request.postData(); }
    const reply = answer({ method, path, query: searchParams, body, role });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (method === "GET" ? [] : {}) });
  });
  // A route opened once is compiled, so a wrong navigation later commits at once instead of after a dev compile.
  for (const route of warm) await page.goto(route);
  await page.goto(url);
  writes.length = 0;
  return { writes, problems };
}

function ownAnswer(method: string, path: string): unknown {
  if (method === "GET" && path === `/api/erp/documents/payment/${PAYMENT_ID}`) return PAYMENT;
  if (method === "GET" && path === `/api/erp/documents/payment/${PAYMENT_ID}/attachments`) return ATTACHMENTS;
  if (method === "GET" && path === `/api/erp/documents/payment/${PAYMENT_ID}/shares`) return [SHARE];
  if (method === "GET" && path === `/api/erp/documents/payment/${PAYMENT_ID}/history`) return { events: [], links: [], allocations: [] };
  if (method === "GET" && path === `/api/trace/payment/${PAYMENT_ID}`) return { subject: `erp:payment:${PAYMENT_ID}`, nodes: [], truncated: false };
  if (method === "GET" && path === "/api/erp/catalog/tag") return [TAG];
  if (method === "DELETE" && path === `/api/erp/attachments/${ATTACHMENT_ID}`) return { items: [], id: ATTACHMENT_ID };
  if (method === "POST" && path === `/api/erp/shares/${SHARE_ID}/revoke`) return { ...SHARE, status: "revoked" };
  if (method === "DELETE" && path.startsWith("/api/erp/catalog/")) return { id: path.split("/").pop(), isActive: false };
  if (method === "DELETE" && path.startsWith("/api/erp/products/")) return { id: path.split("/").pop(), isActive: false };
  return undefined;
}

const pushes = (page: Page) => page.evaluate(() => (window as unknown as { __pushes: string[] }).__pushes.slice());
/**
 * After Stay or Escape: gives any navigation the page wrongly started time to commit, then
 * checks that none did.
 */
async function stayedOn(page: Page, url: RegExp) {
  // A fixed wait, not "networkidle": the quotation form keeps asking for its checks and preview while it is open.
  // Two seconds is several times what a client navigation to a compiled route takes here.
  await page.waitForTimeout(2000);
  expect(await pushes(page)).toEqual([]);
  await expect(page).toHaveURL(url);
}
const clearPushes = (page: Page) => page.evaluate(() => { (window as unknown as { __pushes: string[] }).__pushes.length = 0; });

/** The open confirm box; checks it reads as the old window.confirm sentence and returns it. */
async function confirmBox(page: Page, oldSentence: string) {
  const box = page.getByRole("alertdialog");
  await expect(box).toBeVisible();
  const title = (await box.locator('[data-slot="alert-dialog-title"]').textContent())?.trim() ?? "";
  const description = await box.locator('[data-slot="alert-dialog-description"]');
  const text = (await description.count()) ? `${title} ${(await description.textContent())?.trim()}` : title;
  expect(text).toBe(oldSentence);
  return box;
}

/**
 * The three answers for one destructive action: Cancel, then Escape (nothing written), then the confirm button
 * (exactly the expected write).
 */
async function checkAction(page: Page, writes: Write[], options: {
  ask: () => Promise<void>; oldSentence: string; confirmLabel: string; expected: Write; stillThere: () => Promise<void>;
}) {
  await options.ask();
  let box = await confirmBox(page, options.oldSentence);
  await box.getByRole("button", { name: "Cancel" }).click();
  await expect(box).toBeHidden();
  await options.stillThere();
  expect(writes).toEqual([]);

  await options.ask();
  box = await confirmBox(page, options.oldSentence);
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await options.stillThere();
  expect(writes).toEqual([]);

  await options.ask();
  box = await confirmBox(page, options.oldSentence);
  await box.getByRole("button", { name: options.confirmLabel, exact: true }).click();
  await expect(box).toBeHidden();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes).toEqual([options.expected]);
}

test.describe("UI-04 confirm boxes at their call sites", () => {
  test("attachments-panel: removing an attachment", async ({ page }) => {
    const { writes, problems } = await open(page, "LOCAL_ADMIN", `/company/sales/${PAYMENT_ID}?type=payment`);
    const remove = page.getByRole("button", { name: "Remove Bank slip" });
    await expect(remove).toBeVisible({ timeout: 60_000 });
    await checkAction(page, writes, {
      ask: () => remove.click(),
      oldSentence: 'Remove "Bank slip" from this record? It will no longer be listed.',
      confirmLabel: "Remove",
      expected: { method: "DELETE", path: `/api/erp/attachments/${ATTACHMENT_ID}` },
      stillThere: () => expect(remove).toBeVisible(),
    });
    expect(problems).toEqual([]);
  });

  test("share-links: revoking a share link", async ({ page }) => {
    const { writes, problems } = await open(page, "LOCAL_ADMIN", `/company/sales/${PAYMENT_ID}?type=payment`);
    const revoke = page.getByRole("button", { name: "Revoke", exact: true });
    await expect(revoke).toBeVisible({ timeout: 60_000 });
    await checkAction(page, writes, {
      ask: () => revoke.click(),
      oldSentence: "Revoke this share link? Anyone with the link will lose access.",
      confirmLabel: "Revoke",
      expected: { method: "POST", path: `/api/erp/shares/${SHARE_ID}/revoke` },
      stillThere: () => expect(revoke).toBeVisible(),
    });
    expect(problems).toEqual([]);
  });

  test("catalog-page: deactivating a payment term", async ({ page }) => {
    const { writes, problems } = await open(page, "LOCAL_ADMIN", "/company/catalog?kind=payment-term");
    const row = page.getByRole("row").filter({ hasText: "Net 14" });
    const deactivate = row.getByRole("button", { name: "Deactivate" });
    await expect(deactivate).toBeVisible({ timeout: 60_000 });
    await checkAction(page, writes, {
      ask: () => deactivate.click(),
      oldSentence: "Deactivate “Net 14”? It will no longer be offered on new documents.",
      confirmLabel: "Deactivate",
      expected: { method: "DELETE", path: `/api/erp/catalog/payment-term/${NET_14_ID}` },
      stillThere: () => expect(deactivate).toBeVisible(),
    });
    expect(problems).toEqual([]);
  });

  test("catalog-page: deleting a tag", async ({ page }) => {
    const { writes, problems } = await open(page, "LOCAL_ADMIN", "/company/catalog?kind=tag");
    const row = page.getByRole("row").filter({ hasText: "Urgent" });
    const remove = row.getByRole("button", { name: "Delete" });
    await expect(remove).toBeVisible({ timeout: 60_000 });
    await checkAction(page, writes, {
      ask: () => remove.click(),
      oldSentence: "Delete “Urgent”? This cannot be undone.",
      confirmLabel: "Delete",
      expected: { method: "DELETE", path: `/api/erp/catalog/tag/${TAG_ID}` },
      stillThere: () => expect(remove).toBeVisible(),
    });
    expect(problems).toEqual([]);
  });

  test("products-panel: deactivating a product", async ({ page }) => {
    const { writes, problems } = await open(page, "LOCAL_ADMIN", "/company/catalog?kind=products");
    const name = "A4 copier paper, 80 gsm (box of 5 reams)";
    const row = page.getByRole("row").filter({ hasText: name });
    const deactivate = row.getByRole("button", { name: "Deactivate" });
    await expect(deactivate).toBeVisible({ timeout: 60_000 });
    await checkAction(page, writes, {
      ask: () => deactivate.click(),
      oldSentence: `Deactivate “${name}”? It will no longer be offered on new documents.`,
      confirmLabel: "Deactivate",
      expected: { method: "DELETE", path: `/api/erp/products/${PRODUCT_1_ID}` },
      stillThere: () => expect(deactivate).toBeVisible(),
    });
    expect(problems).toEqual([]);
  });

  test("document-review: leaving a document with an unsaved change", async ({ page }) => {
    const { writes, problems } = await open(page, "ACCOUNTANT", `/workspace/documents/${REVIEW_FIRST}`, [`/workspace/documents/${REVIEW_NEXT}`]);
    const next = page.getByRole("button", { name: "Next", exact: true });
    await expect(next).toBeEnabled({ timeout: 60_000 });
    const field = page.locator(".review-field-list input:not([type=checkbox]):not([type=radio])").first();
    await field.fill(`${await field.inputValue()} edited`);
    await page.waitForLoadState("networkidle");
    await clearPushes(page);
    const sentence = "Leave this document without saving 1 change?";
    const here = new RegExp(`/workspace/documents/${REVIEW_FIRST}$`);

    await next.click();
    let box = await confirmBox(page, sentence);
    await box.getByRole("button", { name: "Stay" }).click();
    await expect(box).toBeHidden();
    await stayedOn(page, here);
    await page.keyboard.press("Alt+ArrowRight");
    box = await confirmBox(page, sentence);
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
    await stayedOn(page, here);

    await next.click();
    box = await confirmBox(page, sentence);
    await box.getByRole("button", { name: "Leave without saving" }).click();
    await expect(page).toHaveURL(new RegExp(`/workspace/documents/${REVIEW_NEXT}$`));
    expect(await pushes(page)).toEqual([`/workspace/documents/${REVIEW_NEXT}`]);
    expect(writes).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("document-form: the link guard on an unsaved form", async ({ page }) => {
    const { writes, problems } = await open(page, "ACCOUNTANT", "/workspace/sales/new?type=quotation", ["/workspace/records?view=all"]);
    const reference = page.getByLabel(/Reference/).first();
    await expect(reference).toBeVisible({ timeout: 60_000 });
    await reference.fill("SYN-REF-7");
    // A link elsewhere in the app, with a query and a hash, so the whole href must survive the hold.
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.href = "/workspace/records?view=all#top";
      link.textContent = "Synthetic link to records";
      link.id = "ui04-leave-link";
      document.querySelector("main")?.prepend(link);
    });
    const link = page.locator("#ui04-leave-link");
    await page.waitForLoadState("networkidle");
    await clearPushes(page);
    const sentence = "Leave without saving? Your changes stay on this device and are offered back when you return.";
    const here = /\/workspace\/sales\/new\?type=quotation$/;

    await link.click();
    let box = await confirmBox(page, sentence);
    await box.getByRole("button", { name: "Stay" }).click();
    await expect(box).toBeHidden();
    await stayedOn(page, here);
    await link.click();
    box = await confirmBox(page, sentence);
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
    await stayedOn(page, here);
    await expect(reference).toHaveValue("SYN-REF-7");

    await link.click();
    box = await confirmBox(page, sentence);
    await box.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page).toHaveURL(/\/workspace\/records\?view=all#top$/);
    expect(await pushes(page)).toEqual(["/workspace/records?view=all#top"]);
    expect(writes.filter((write) => !write.path.endsWith("/checks") && !write.path.endsWith("/preview.pdf"))).toEqual([]);
    expect(problems).toEqual([]);
  });
});
