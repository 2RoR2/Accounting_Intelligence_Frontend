/** Suggested expense account on the review page: the chip states, Apply wording, and AI_ASSIST off. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the shared UI kit relies on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { AccountSuggestionView, suggestionView } from "../src/features/common/documents/review/account-suggestion";
import { getAccountSuggestions, isSuggestionsOff, type AccountSuggestions } from "../src/lib/api/account-suggestions.service";
import { ApiError } from "../src/lib/api/client";

const PURCHASES = { accountId: "a-5000", code: "5000", name: "Purchases", confidence: "high" as const,
  reasons: ["Used on 9 of the last 9 posted Samarahan Steel bills, last on 24 Oct 2026"], usedOn: 9,
  lastUsed: "2026-10-24", isSupplierDefault: false };
const answer = (extra: Partial<AccountSuggestions> = {}): AccountSuggestions => ({
  documentId: "d1", contentRevision: 2, scope: "document", status: "suggested", message: null,
  supplier: { id: "v1", name: "Samarahan Steel" }, outOf: 9, suggestion: PURCHASES, alternatives: [],
  currentAccount: { accountId: "a-6900", code: "6900", name: "General expenses", source: "company_default" }, ...extra });
const html = (result: AccountSuggestions | null, lines = 0) =>
  renderToStaticMarkup(createElement(AccountSuggestionView, { view: suggestionView(result, lines), busy: false, error: "", onApply: () => undefined }));

test("a suggestion shows the chip, its confidence, one reason, what it posts to now, and Apply", () => {
  const view = suggestionView(answer(), 1);
  assert.ok(view.show);
  assert.equal(view.chip, "Suggested: 5000 Purchases");
  assert.equal(view.confidence, "High confidence");
  assert.equal(view.reason, "Used on 9 of the last 9 posted Samarahan Steel bills, last on 24 Oct 2026");
  assert.equal(view.applyLabel, "Apply");
  assert.match(view.note, /^Posts to 6900 General expenses now \(the company default\)\. Apply makes 5000 Purchases Samarahan Steel's default/);
  const markup = html(answer(), 1);
  assert.match(markup, /Suggested: 5000 Purchases/);
  assert.match(markup, /is-high/);
  assert.match(markup, />Apply</);
});

test("several lines share the one account a scanned bill posts to, so Apply covers all of them", () => {
  const view = suggestionView(answer(), 3);
  assert.ok(view.show && view.applyLabel === "Apply to all 3 lines");
});

test("an applied suggestion says so and offers no Apply", () => {
  const applied = answer({ status: "applied", suggestion: { ...PURCHASES, isSupplierDefault: true, reasons: [...PURCHASES.reasons, "Samarahan Steel's default expense account"] },
    currentAccount: { accountId: "a-5000", code: "5000", name: "Purchases", source: "supplier_default" } });
  const view = suggestionView(applied, 2);
  assert.ok(view.show);
  assert.equal(view.applyLabel, null);
  assert.deepEqual(view.moreReasons, ["Samarahan Steel's default expense account"]);
  assert.equal(view.note, "This bill posts to this account."); // the reason above already names the supplier default
  const markup = html(applied, 2);
  assert.match(markup, /Applied/);
  assert.doesNotMatch(markup, /btn primary/);
});

test("alternatives are listed with their reason; the current default is not offered again", () => {
  const repairs = { ...PURCHASES, accountId: "a-6300", code: "6300", name: "Repairs", confidence: "low" as const, usedOn: 1,
    reasons: ["Used on 1 of the last 9 posted Samarahan Steel bills, last on 2 Sep 2026"] };
  const fallback = { ...PURCHASES, accountId: "a-6900", code: "6900", name: "General expenses", confidence: "medium" as const, usedOn: 0,
    isSupplierDefault: true, reasons: ["Not used on the last 9 posted Samarahan Steel bills", "Samarahan Steel's default expense account"] };
  const markup = html(answer({ alternatives: [repairs, fallback] }));
  assert.match(markup, /6300 Repairs<\/strong> · Used on 1 of the last 9/);
  assert.equal(markup.match(/Use instead/g)?.length, 1);
});

test("nothing shows when AI_ASSIST is off, there is no history or supplier, or the document does not apply", () => {
  assert.deepEqual(suggestionView(null), { show: false });
  for (const status of ["no_history", "no_supplier", "not_applicable"] as const) {
    assert.deepEqual(suggestionView(answer({ status, suggestion: null })), { show: false }, status);
  }
  assert.equal(html(null), "");
});

test("a 403 AI_ASSIST_OFF reads as no suggestion; other errors still fail", async () => {
  assert.equal(isSuggestionsOff(new ApiError("off", 403, { code: "AI_ASSIST_OFF" })), true);
  assert.equal(isSuggestionsOff(new ApiError("missing", 404)), false);
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ detail: { code: "AI_ASSIST_OFF", message: "off" } }),
      { status: 403, headers: { "content-type": "application/json" } })) as typeof fetch;
    assert.equal(await getAccountSuggestions("d1"), null);
    globalThis.fetch = (async () => new Response(JSON.stringify(answer()), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    assert.equal((await getAccountSuggestions("d1"))?.suggestion?.code, "5000");
  } finally { globalThis.fetch = previous; }
});

test("the review page shows the panel for supplier documents only, and refreshes the proposed journal after Apply", () => {
  const page = readFileSync(new URL("../src/features/common/documents/document-review.tsx", import.meta.url), "utf8");
  assert.match(page, /!receivable && !setAside && <AccountSuggestionPanel/);
  assert.match(page, /<PostingPreviewPanel documentId=\{documentId\} revision=\{revision\} version=\{accountVersion\} \/>/);
});
