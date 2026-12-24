/**
 * The document review's money and date boxes under real key presses, on a REAL local backend. A box shows "RM 757.71" and
 * swaps it for "757.71" while it has the focus; the swap must not leave the cursor at the end of the old amount.
 *
 * Run with: npm run test:screens (real-backend.config.ts has the set-up).
 */
import { test, expect, type Browser, type Locator } from "@playwright/test";
import { needsRealBackend, signedIn, state } from "./real-backend";

needsRealBackend();

async function review(browser: Browser) {
  const session = await signedIn(browser, "accountant");
  await session.page.goto(`/workspace/documents/${state().documentId}`);
  await expect(session.page.getByLabel("Total", { exact: true })).toHaveValue(/^RM\s\d+\.\d\d$/); // layout.spec.ts may have changed it
  return session;
}
const selected = (box: Locator) => box.evaluate((input: HTMLInputElement) => input.value.slice(input.selectionStart!, input.selectionEnd!));
/** The box one Tab before this one, by the keyboard: Shift+Tab from it. */
async function tabInto(box: Locator) {
  await box.click();
  await box.page().keyboard.press("Shift+Tab");
  await expect(box).not.toBeFocused();
  await box.page().keyboard.press("Tab");
  await expect(box).toBeFocused();
}

test("Tab selects the whole amount or date, so typing replaces it", async ({ browser }) => {
  const { page, problems } = await review(browser);
  const only = page.getByRole("switch", { name: /Only fields to check/ });
  if (await only.isChecked()) await only.click();
  // The first box that reads as a date, "2 Jul 2026": its label depends on the kind of document.
  const boxes = page.locator(".review-field-list .shoebox-field input");
  const date = (await boxes.evaluateAll((all) => all.map((one) => [one.getAttribute("aria-label")!, (one as HTMLInputElement).value])))
    .find(([, value]) => /^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(value!))![0]!;
  for (const [label, old, typed] of [["Total", /^\d+\.\d\d$/, "63.36"], [date, /^\d{4}-\d\d-\d\d$/, "2026-07-02"]] as const) await test.step(label, async () => {
    const box = page.getByLabel(label, { exact: true });
    await tabInto(box);
    await expect(box).toHaveValue(old);
    expect.soft(await selected(box), "selected after Tab").toBe(await box.inputValue());
    await page.keyboard.type(typed);
    await expect.soft(box).toHaveValue(typed);
  });
  expect(problems).toEqual([]);
});

test("opening a document selects nothing in the box it puts the cursor in", async ({ browser }) => {
  const { page } = await review(browser);
  const first = page.locator(".review-field-list .shoebox-field input:focus");
  await expect(first).toHaveCount(1);
  expect(await selected(first)).toBe("");
});

test("Tab selects the whole amount in a line's cells", async ({ browser }) => {
  const { page } = await review(browser);
  await page.locator("summary", { hasText: "Correct line items" }).click();
  for (const label of ["Line 1 Unit price", "Line 1 Amount"]) await test.step(label, async () => {
    const box = page.getByLabel(label, { exact: true });
    // The unit price here has four decimals, which the box shows as stored.
    if (label.endsWith("Amount")) await expect(box).toHaveValue(/^RM\s/);
    await tabInto(box);
    expect.soft(await selected(box), "selected after Tab").toBe(await box.inputValue());
    await page.keyboard.type("12.34");
    await expect.soft(box).toHaveValue("12.34");
  });
});

test("a click puts the cursor where it was made and selects nothing", async ({ browser }) => {
  const { page } = await review(browser);
  await page.locator("summary", { hasText: "Correct line items" }).click();
  for (const label of ["Total", "Line 1 Amount"]) await test.step(label, async () => {
    const box = page.getByLabel(label, { exact: true });
    await box.scrollIntoViewIfNeeded();
    // The middle of the last two digits, measured in the box's own font: the text's end stays put when "RM" goes.
    const at = await box.evaluate((input: HTMLInputElement) => {
      const style = getComputedStyle(input), pen = document.createElement("canvas").getContext("2d")!;
      pen.font = style.font;
      const width = (text: string) => pen.measureText(text).width;
      const right = style.textAlign === "right" || style.textAlign === "end";
      const edge = parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
      return { x: right ? input.offsetWidth - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth) - width(input.value.slice(-2)) : edge + width(input.value.slice(0, -2)), y: input.offsetHeight / 2, align: style.textAlign };
    });
    await box.click({ position: { x: at.x, y: at.y } });
    const caret = await box.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd, input.value.length]);
    expect.soft(caret[0], "nothing is selected").toBe(caret[1]);
    // Between the digits, within one of the place that was measured, and not at the end.
    expect.soft(Math.abs(caret[0]! - (caret[2]! - 2)), `the cursor is at ${caret[0]}`).toBeLessThanOrEqual(1);
    expect.soft(caret[0]).toBeLessThan(caret[2]!);
  });
});

test("what was being typed survives a look at another window", async ({ browser }) => {
  const { page } = await review(browser);
  const box = page.getByLabel("Total", { exact: true });
  await tabInto(box);
  await page.keyboard.type("75.");
  // What the browser sends when the window loses the focus and gets it back; the box stays the active element.
  await box.evaluate((input) => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); input.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
  await page.keyboard.type("77");
  await expect(box).toHaveValue("75.77");
});

test("an amount the server refuses stays in the box and is not saved", async ({ browser }) => {
  const { page, refused } = await review(browser);
  const stored = () => page.evaluate(async (id) => {
    const body = await (await fetch(`/api/documents/${id}/extraction`)).json() as { fields: { key: string; value: string }[]; lineItems: { amount: string }[]; contentRevision: number };
    return [body.fields.find((field) => field.key === "total")?.value, body.lineItems[0]!.amount, body.contentRevision];
  }, state().documentId);
  const before = await stored();
  await page.locator("summary", { hasText: "Correct line items" }).click();
  // Not "757.7165" as the Total: the server takes it, and the document cannot be read after that (docs/specs/FIXES-18F2-item6.md).
  for (const [label, bad] of [["Line 1 Amount", "757.7165"], ["Line 1 Amount", "757.7175.77"], ["Total", "757.7175.77"]] as const) await test.step(`${label}: ${bad}`, async () => {
    const box = page.getByLabel(label, { exact: true });
    await box.fill(bad);
    const answer = page.waitForResponse((response) => response.request().method() === "PATCH");
    await page.getByRole("button", { name: `Save ${label}`, exact: true }).click();
    const got = await answer;
    expect.soft(got.status()).toBe(422);
    await expect(box).toHaveValue(bad); // still there to correct
  });
  // The page's own save-and-submit, with the last wrong total still in the box.
  await page.getByLabel("Line 1 Amount", { exact: true }).fill(String(before[1])); // an unsaved line stops it earlier
  refused.length = 0;
  await page.getByRole("button", { name: /Save, check and submit|Save and check again/ }).click();
  await expect.poll(() => refused.length).toBeGreaterThan(0);
  expect(await stored(), "nothing was saved").toEqual(before);
});
