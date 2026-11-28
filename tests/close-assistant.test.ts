// Month-end close assistant: the contract, the page states, the "month closed" event and the AI Inbox close cards.
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
(globalThis as { React?: typeof React }).React = React;
import {
  closeHref, headline, money, normaliseClose, requestClipboardText, ringDash, scoreTone, shortDate, signOffButton,
  type CloseState,
} from "../src/features/common/close/close-contract";
import { CloseView } from "../src/features/common/close/close-page";
import { MONTH_CLOSED_EVENT, emitMonthClosed, onMonthClosed } from "../src/features/common/close/close-events";
import { normaliseInbox } from "../src/features/common/inbox/inbox-contract";
import { buildCards, matchesFilter } from "../src/features/common/inbox/inbox-cards";
import { InboxView } from "../src/features/common/inbox/ai-inbox-page";
import { isCloseItem } from "../src/features/common/inbox/close-cards";

const check = (key: string, title: string, status: string, blocking: boolean, fix?: string) => ({
  key, title, status, blocking, detail: `${title} detail`, count: status === "fail" ? 2 : 0,
  fix: status === "pass" || !fix ? null : { label: "Fix it", path: fix }, evidence: status === "fail" ? [{ label: "26 Nov 2026", value: "RM -1,850.00", href: "reconciliation?status=unmatched" }] : [],
});

/** The shape GET /api/close/2026-11 returns for the seeded KNT books on 2 Dec 2026. */
function november(over: Record<string, unknown> = {}) {
  return {
    asOf: "2026-12-02", aiAssist: true,
    period: { code: "2026-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: "open", periodId: "p1", source: "accounting_period" },
    periods: [{ code: "2026-11", label: "November 2026", status: "open" }, { code: "2026-10", label: "October 2026", status: "open" }],
    score: { passed: 3, total: 9, percent: 33, label: "3 of 9 checks pass", blockingFailures: ["bank_matched", "documents_reviewed"] },
    ready: false,
    checks: [
      check("documents_reviewed", "All documents reviewed", "fail", true, "documents?lane=to-review"),
      check("bank_matched", "Every bank line matched", "fail", true, "reconciliation?status=unmatched"),
      check("bank_cash_positive", "No negative bank or cash balance", "pass", true),
      check("recurring_present", "Expected recurring bills received", "fail", false, "#missing"),
    ],
    missingDocuments: { count: 2, summary: "1 bank payment with no document, 1 regular bill not received", items: [
      { id: "a1", kind: "bank_payment", severity: "high", date: "2026-11-26", amount: "1850.00", currency: "MYR", payee: "IBG TRF BORNEO OFFICE FURNITURE",
        need: "the bill, invoice or receipt for this payment", reason: "RM 1,850.00 left the bank on 26 Nov 2026.", evidence: [], fix: { label: "Open bank line", path: "reconciliation?status=unmatched" }, basis: "Bank statement" },
      { id: "a2", kind: "recurring_bill", severity: "medium", date: "2026-11-24", amount: "460.00", currency: "MYR", payee: "Kenyalang Cleaning Services",
        need: "the November bill", reason: "Kenyalang Cleaning Services billed 3 of the last 3 months (Aug, Sep, Oct) around the 24th, about RM 460.00; nothing for November yet.",
        evidence: [{ label: "24 Aug 2026 bill", value: "KCS-0824 · RM 455.00", href: "documents/d1" }], fix: { label: "Upload the bill", path: "upload" }, basis: "Pattern" },
    ] },
    requestList: { subject: "Documents needed to close November 2026", body: "Hi KNT team,\n\n1. around 24 Nov 2026 · about RM 460.00 · Kenyalang Cleaning Services · the November bill", lines: ["x"], count: 2, wording: "template", note: "A draft to copy. AccordAI does not send it." },
    signOff: { allowed: false, reason: "Fix the checks marked as blocking first.", history: [] },
    ...over,
  };
}

const view = (state: CloseState, isLocalAdmin = true, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(CloseView, {
  state, prefix: "company", isLocalAdmin, onRefresh() {}, onPeriod() {}, onSignOff() {}, ...extra } as never));

test("normaliseClose keeps the backend's figures and tolerates missing fields", () => {
  const state = normaliseClose(november());
  assert.equal(state.score.label, "3 of 9 checks pass");
  assert.deepEqual(state.checks.map((c) => c.status), ["fail", "fail", "pass", "fail"]);
  assert.equal(state.checks[2].fix, null);
  assert.equal(state.missing.items[1].kind, "recurring_bill");
  assert.equal(state.period.source, "accounting_period");
  const empty = normaliseClose({});
  assert.deepEqual([empty.checks, empty.missing.items, empty.score.total, empty.signOff.allowed], [[], [], 0, false]);
  assert.equal(normaliseClose({ checks: [{ key: "x", status: "weird" }] }).checks[0].status, "fail");
});

test("display helpers: ring, tone, headline, money and dates", () => {
  const { circumference, dash } = ringDash(50, 10);
  assert.ok(Math.abs(dash - circumference / 2) < 1e-9);
  assert.equal(ringDash(140, 10).dash, ringDash(100, 10).dash);
  const state = normaliseClose(november());
  assert.equal(scoreTone(state), "bad");
  assert.equal(scoreTone({ ...state, ready: true }), "warn");
  assert.equal(scoreTone({ ready: true, checks: [] }), "good");
  assert.equal(headline(state), "2 checks block the close");
  assert.equal(headline({ ...state, ready: true }), "November 2026 is ready to sign off");
  assert.equal(money("1850"), "RM 1,850.00");
  assert.equal(money("-8", "USD"), "-USD 8.00");
  assert.equal(shortDate("2026-11-24"), "24 Nov 2026");
  assert.equal(closeHref("workspace", "2026-11"), "/workspace/close?period=2026-11");
  assert.equal(requestClipboardText(state.requestList).split("\n\n")[0], "Documents needed to close November 2026");
});

test("only a local admin can press Sign off, and only once every blocking check passes", () => {
  const blocked = normaliseClose(november());
  assert.deepEqual(signOffButton(blocked, true), { show: true, enabled: false, reason: "Fix the checks marked as blocking first." });
  const ready = normaliseClose(november({ ready: true, signOff: { allowed: true, reason: null, history: [] } }));
  assert.deepEqual(signOffButton(ready, true), { show: true, enabled: true, reason: undefined });
  assert.equal(signOffButton(ready, false).enabled, false);
  const closed = normaliseClose(november({ period: { ...november().period, status: "closed" } }));
  assert.equal(signOffButton(closed, true).show, false);
});

test("the page shows the score ring, the checklist with fix links and the missing documents", () => {
  const out = view(normaliseClose(november()));
  assert.match(out, /role="img" aria-label="3 of 9 checks pass\. 2 checks block the close\."/);
  assert.match(out, /Close November 2026/);
  assert.match(out, /Blocks sign-off/);
  assert.match(out, /Your call/);
  assert.match(out, /href="\/company\/reconciliation\?status=unmatched"/);
  assert.match(out, /href="#missing"/);
  assert.match(out, /Kenyalang Cleaning Services billed 3 of the last 3 months/);
  assert.match(out, /AI suggestion/);
  assert.match(out, /RM 1,850\.00/);
  assert.match(out, /Copy request list/);
  assert.match(out, /AccordAI does not send it/);
  assert.match(out, /<button type="button" class="btn primary" disabled=""[^>]*>.*Sign off November 2026/);
  assert.match(out, /Fix the checks marked as blocking first\./);
  assert.match(out, /data-slot="mascot"/);
  assert.doesNotMatch(out, /data-month-closed/);
});

test("an accountant sees why they cannot sign off; with AI off the AI checks are greyed", () => {
  const off = normaliseClose(november({ aiAssist: false, checks: [check("fraud_explained", "No unexplained Fraud Shield warnings", "off", true)],
    signOff: { allowed: false, reason: "Only a local admin can sign off a month, as only a local admin can close an accounting period.", history: [] } }));
  const out = view(off, false);
  assert.match(out, /Only a local admin can sign off a month/);
  assert.match(out, /AI off/);
  assert.match(out, /AI suggestions are off on this server/);
});

test("a closed month shows the CSS hook for the celebration and the sign-off history", () => {
  const closed = normaliseClose(november({ ready: true, period: { ...november().period, status: "closed" },
    signOff: { allowed: false, reason: "November 2026 is already closed.", history: [
      { action: "signed_off", by: "Aina (local admin)", at: "2026-12-02T10:00:00+08:00", score: "9 of 9 checks pass", note: "Reviewed with the client" },
      { action: "closed", by: "Aina (local admin)", at: "2026-12-02T10:00:00+08:00" }] } }));
  const out = view(closed, true, { closedNow: true });
  assert.match(out, /class="close-page is-month-closed" data-month-closed="true"/);
  assert.match(out, /November 2026 is closed/);
  assert.match(out, /November 2026 is signed off and closed\./);
  assert.match(out, /Sign-off history/);
  assert.match(out, /Reviewed with the client/);
  assert.doesNotMatch(out, /Sign off November 2026/);
});

test("emitMonthClosed reaches onMonthClosed listeners, and unsubscribing stops them", () => {
  const target = new EventTarget();
  const global = globalThis as unknown as { window?: unknown };
  const before = global.window;
  global.window = target;
  try {
    const seen: string[] = [];
    const stop = onMonthClosed((detail) => seen.push(`${detail.period} ${detail.score}`));
    emitMonthClosed({ period: "2026-11", label: "November 2026", score: "9 of 9 checks pass" });
    stop();
    emitMonthClosed({ period: "2026-12", label: "December 2026", score: "x" });
    assert.deepEqual(seen, ["2026-11 9 of 9 checks pass"]);
    assert.equal(MONTH_CLOSED_EVENT, "accordai:month-closed");
  } finally {
    global.window = before;
  }
});

// ------------------------------------------------------------------ AI Inbox

const inboxItems = () => normaliseInbox({ items: [
  { id: "c".repeat(20), kind: "CLOSE_MISSING_DOCS", severity: "high", title: "November 2026 close: 3 documents to ask the client for",
    why: "1 bank payment with no document. A request list is drafted for you to copy. AccordAI does not send it.",
    evidence: [{ label: "Kenyalang Cleaning Services", value: "billed 3 of the last 3 months", href: "close?period=2026-11" }],
    actions: [{ label: "Copy request list", method: "COPY", path: null }, { label: "Open close assistant", method: "LINK", path: "close?period=2026-11" }],
    basis: ["Bank statement", "Pattern"], draft: { subject: "Documents needed to close November 2026", body: "Hi KNT team,\n\n1. ...", wording: "template" } },
  { id: "d".repeat(20), kind: "CLOSE_READY", severity: "low", title: "October 2026 is ready to sign off · 9 of 9 checks pass", why: "Every blocking check passes.",
    evidence: [{ label: "Every bank line matched", value: "Pass" }], actions: [{ label: "Review and sign off", method: "LINK", path: "close?period=2026-10" }] },
] });

test("close items get their own kind even with a draft, and the Close filter shows them", () => {
  const items = inboxItems();
  assert.deepEqual(items.map((item) => item.kind), ["close", "close"]);
  assert.ok(items.every(isCloseItem));
  const cards = buildCards(items);
  assert.equal(cards.filter((card) => matchesFilter(card, "close")).length, 2);
  // An unknown kind with a draft still becomes a drafted email, as before.
  assert.equal(normaliseInbox({ items: [{ id: "e", kind: "NEW_KIND", draft: { body: "x" } }] })[0].kind, "supplier-email");
});

test("the inbox renders the close cards with copy, link and dismiss", () => {
  const out = renderToStaticMarkup(createElement(InboxView, {
    state: { phase: "ready", items: inboxItems(), error: "", pending: null, batch: null, dismissing: new Set(), notice: "" },
    prefix: "workspace", userName: "Aina", today: new Date("2026-12-02T00:00:00Z"),
    onRetry() {}, onAccept() {}, onConfirm() {}, onCancel() {}, onDismiss() {}, onAcceptMany() {}, onConfirmBatch() {} } as never));
  assert.match(out, /Month-end close/);
  assert.match(out, /data-close-kind="CLOSE_MISSING_DOCS"/);
  assert.match(out, /Copy request list/);
  assert.match(out, /href="\/workspace\/close\?period=2026-11"/);
  assert.match(out, /Includes an AI suggestion/);
  assert.match(out, /Ready<\/span>/);
  assert.match(out, /href="\/workspace\/close\?period=2026-10"/);
  assert.match(out, /Dismiss: October 2026 is ready to sign off/);
});
