/** Senior review in the AI Inbox: reading the backend's finding, the decision call, the filter chip and the card. */
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the shared UI kit relies on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { normaliseInbox, type InboxAction, type InboxItem } from "../src/features/common/inbox/inbox-contract";
import { buildCards, matchesFilter, FILTERS } from "../src/features/common/inbox/inbox-cards";
import { barWidths, decisionAction, formatMoney, normaliseReview } from "../src/features/common/inbox/anomaly-logic";
import { AnomalyCard } from "../src/features/common/inbox/anomaly-cards";
import { InboxView } from "../src/features/common/inbox/ai-inbox-page";
import type { InboxState } from "../src/features/common/inbox/inbox-flow";

const ID = "55aa3b835372b9c3f5e3";
const path = `/api/review/anomalies/${ID}/decision`;

/** One SENIOR_REVIEW item as GET /api/inbox sends it (services/anomalies/review.py _inbox_item). */
function rawItem(comparison: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    id: ID, kind: "SENIOR_REVIEW", severity: "medium",
    title: "Senior review · Sejingkat Packaging Supplies Sdn Bhd SPK-1117: 4.2× their usual bill",
    why: "MYR 4,620.00 is 4.2× the median (MYR 1,110.60) of their last 6 posted bills.",
    evidence: [{ label: "Bill", value: "SPK-1117 · 17 Nov 2026 · MYR 4,620.00", href: "purchases/b1?type=bill" },
      { label: "Next step", value: "Check the quantities and prices.", href: null }],
    actions: [{ label: "Open record", method: "LINK", path: "purchases/b1?type=bill", body: null },
      { label: "Looks fine", method: "POST", path, body: { decision: "looks_fine", period: "2026-11" }, confirm: "Mark this as checked and fine?" },
      { label: "Needs follow-up", method: "POST", path, body: { decision: "needs_follow_up", period: "2026-11" } }],
    basis: null, draft: null,
    review: { findingId: ID, check: "SR-AMOUNT", checkName: "Unusual amount for this supplier", period: "2026-11",
      record: { label: "Bill", number: "SPK-1117", party: "Sejingkat Packaging Supplies Sdn Bhd", date: "2026-11-17", amount: "4620.00", currency: "MYR", href: "purchases/b1?type=bill" },
      comparison, nextStep: "Check the quantities and prices.", decision: null, ...extra },
  };
}
const AMOUNT = { type: "amount", currency: "MYR", this: "4620.00", usual: "1110.60", ratio: "4.2", outOf: 6, basis: "median of the last 6 posted bills",
  history: [{ number: "SPK-0908", date: "2026-09-08", amount: "1080.00" }, { number: "SPK-1110", date: "2026-11-10", amount: "1102.80" }] };
const item = (comparison: Record<string, unknown> = AMOUNT, extra: Record<string, unknown> = {}): InboxItem => normaliseInbox([rawItem(comparison, extra)])[0];
const render = (it: InboxItem, onAccept: (item: InboxItem, action: InboxAction) => void = () => {}) =>
  renderToStaticMarkup(createElement(AnomalyCard, { card: buildCards([it])[0], prefix: "company", busy: false, onAccept }));

test("a SENIOR_REVIEW item becomes the senior-review kind and keeps its review object", () => {
  const it = item();
  assert.equal(it.kind, "senior-review");
  const review = normaliseReview(it.review)!;
  assert.equal(review.check, "SR-AMOUNT");
  assert.deepEqual(review.comparison.type === "amount" && [review.comparison.current, review.comparison.usual, review.comparison.outOf], [4620, 1110.6, 6]);
  assert.equal(review.record.href, "purchases/b1?type=bill");
  assert.equal(normaliseReview({}), undefined);
  assert.equal(normaliseReview({ findingId: "x", comparison: { type: "mystery" } })!.comparison.type, "none");
});

test("the card model: plain title, party, number and amount; no generic accept buttons", () => {
  const [card] = buildCards([item()]);
  assert.equal(card.visual.type, "senior-review");
  assert.equal(card.headline, "Sejingkat Packaging Supplies Sdn Bhd SPK-1117: 4.2× their usual bill");
  assert.equal(card.party, "Sejingkat Packaging Supplies Sdn Bhd");
  assert.equal(card.number, "SPK-1117");
  assert.equal(card.amount, "MYR 4,620.00");
  assert.deepEqual(card.accepts, []);
  // A balance finding shows the size of the wrong-side balance.
  const [balance] = buildCards([item({ type: "balance", side: "customer", currency: "MYR", balance: "-500.00", normal: "Amount owed by the customer" })]);
  assert.equal(balance.amount, "MYR 500.00");
  // Without a review object the item still renders, as a plain card.
  const bare = normaliseInbox([{ ...rawItem(AMOUNT), review: undefined }])[0];
  assert.equal(buildCards([bare])[0].visual.type, "plain");
});

test("the decision call is the backend's own action, with the note added only when there is one", () => {
  const it = item();
  assert.deepEqual(decisionAction(it, "looks_fine", "  ")?.body, { decision: "looks_fine", period: "2026-11" });
  const follow = decisionAction(it, "needs_follow_up", " Ask for the delivery note ")!;
  assert.equal(follow.path, path);
  assert.deepEqual(follow.body, { decision: "needs_follow_up", period: "2026-11", note: "Ask for the delivery note" });
  assert.equal(decisionAction({ ...it, actions: [] }, "looks_fine", ""), undefined);
  assert.equal((decisionAction(it, "looks_fine", "x".repeat(900))!.body as { note: string }).note.length, 500);
});

test("helpers: money and bar widths", () => {
  assert.equal(formatMoney(4620), "MYR 4,620.00");
  assert.equal(formatMoney(-500.5, "MYR"), "-MYR 500.50");
  assert.deepEqual(barWidths([4620, 1110.6]), [100, 24]);
  assert.deepEqual(barWidths([0, 0]), [0, 0]);
  assert.deepEqual(barWidths([1, 1000]), [2, 100]);
});

test("the amount card: severity pill, the comparison bars, the next step, Why? and the three buttons", () => {
  const out = render(item());
  assert.match(out, /class="ib-sev is-medium"/);
  assert.match(out, /Unusual amount for this supplier/);
  assert.match(out, /This bill/);
  assert.match(out, /MYR 1,110.60/);
  assert.match(out, /median of 6/);
  assert.match(out, /4.2× their usual/);
  assert.match(out, /Next step:<\/strong> Check the quantities and prices./);
  assert.match(out, /<summary>Why\?<\/summary>/);
  assert.match(out, /href="\/company\/purchases\/b1\?type=bill">Open record/);
  assert.match(out, /aria-label="Looks fine: /);
  assert.match(out, /aria-label="Needs follow-up: /);
  assert.match(out, /<label for="sr-note-55aa3b835372b9c3f5e3">Note for the audit log/);
  // The bars are decoration; the amounts beside them are the readable values.
  assert.match(out, /class="sr-bar" aria-hidden="true"/);
});

test("each comparison type draws its own evidence", () => {
  assert.match(render(item({ type: "account", outOf: 7, this: { code: "6150", name: "Repairs and Maintenance" },
    accounts: [{ code: "5050", name: "Packaging Materials", count: 7, current: false }, { code: "6150", name: "Repairs and Maintenance", count: 0, current: true }] })),
  /7 of 7[\s\S]*0 of 7[\s\S]*Posted to 6150 Repairs and Maintenance/);
  assert.match(render(item({ type: "round", currency: "MYR", amount: "5000.00", account: { code: "6190", name: "Professional Fees" }, threshold: "5000.00" })),
    /MYR 5,000.00[\s\S]*Exactly a round amount/);
  assert.match(render(item({ type: "date", ledgerDate: "2026-11-15", documentDate: "2026-11-15", weekday: "Sunday", weekend: true, holiday: null, gapDays: 0, gapLimit: 45 })),
    /Ledger date[\s\S]*15 Nov 2026[\s\S]*Sunday[\s\S]*Weekend/);
  assert.match(render(item({ type: "balance", side: "customer", currency: "MYR", balance: "-500.00", normal: "Amount owed by the customer" })),
    /We owe them[\s\S]*MYR 500.00<\/strong> on the wrong side/);
  assert.match(render(item({ type: "pair", currency: "MYR", days: 6, limit: 14, sameBill: false,
    first: { number: "PV-AID-1120", date: "2026-11-20", amount: "1118.40" }, second: { number: "PV-AID-1126", date: "2026-11-26", amount: "1118.40" } })),
  /First payment[\s\S]*PV-AID-1120[\s\S]*Second payment[\s\S]*PV-AID-1126[\s\S]*6 days apart/);
  assert.match(render(item({ type: "journal", currency: "MYR", lines: [{ code: "1010", name: "Bank", debit: "3000.00", credit: "0.00", flag: "bank" },
    { code: "4110", name: "Other Income", debit: "0.00", credit: "3000.00", flag: null }] })), /class="is-flagged"[\s\S]*bank \/ cash/);
});

test("a decided finding shows who decided and the note", () => {
  const out = render(item(AMOUNT, { decision: { decision: "needs_follow_up", label: "Needs follow-up", note: "Waiting for the delivery note", by: "Aina (accountant)", at: "2026-11-29T10:00:00+08:00" } }));
  assert.match(out, /sr-decided is-needs_follow_up/);
  assert.match(out, /Needs follow-up · Aina \(accountant\)/);
  assert.match(out, /Note:<\/strong> Waiting for the delivery note/);
});

test("the page groups senior review findings and offers a Senior review chip", () => {
  assert.ok(FILTERS.some((f) => f.key === "review" && f.label === "Senior review"));
  const [card] = buildCards([item()]);
  assert.equal(matchesFilter(card, "review"), true);
  assert.equal(matchesFilter(card, "bank"), false);
  const state: InboxState = { phase: "ready", items: [item()], error: "", pending: null, batch: null, dismissing: new Set(), notice: "" };
  const out = renderToStaticMarkup(createElement(InboxView, { state, prefix: "workspace", userName: "Aina", onRetry() {}, onAccept() {},
    onConfirm() {}, onCancel() {}, onDismiss() {} } as never));
  assert.match(out, /aria-label="Senior review"/);
  assert.match(out, /aria-pressed="false">Senior review <span class="ib-chip-count">1</);
  assert.match(out, /data-kind="senior-review"/);
});
