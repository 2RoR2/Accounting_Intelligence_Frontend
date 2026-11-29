/** AI Inbox redesign: the card mapping (signals, number diff, progress maths, merged drafts) and "confirm all". */
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the shared UI kit relies on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { normaliseInbox, type InboxAction, type InboxItem } from "../src/features/common/inbox/inbox-contract";
import {
  ageOf, bankSignals, buildCards, closeProgress, daysBetween, formatDate, matchesFilter, nameOnBankLine, numberDiff,
  parseFraudTitle, parseStep, percent, periodName, plainStatus, signalCount, strongMatches, summarise, withoutRuleCode,
  type CardModel,
} from "../src/features/common/inbox/inbox-cards";
import { InboxFlow, type InboxDeps, type InboxState } from "../src/features/common/inbox/inbox-flow";
import { ConfirmBatchDialog, InboxView } from "../src/features/common/inbox/ai-inbox-page";
import { mockInbox } from "../src/features/common/inbox/inbox-mock";

const TODAY = new Date(2026, 10, 28);
async function demoItems(): Promise<InboxItem[]> {
  mockInbox.reset();
  return normaliseInbox(await mockInbox.list());
}
const byVisual = (cards: CardModel[], type: CardModel["visual"]["type"]) => cards.filter((card) => card.visual.type === type);

// ------------------------------------------------------------------ pure helpers

test("number diff marks only the characters that differ (HS-1001 vs HS1001, O vs 0)", () => {
  assert.deepEqual(numberDiff("HS1001", "HS-1001"), {
    a: [{ text: "HS1001", changed: false }],
    b: [{ text: "HS", changed: false }, { text: "-", changed: true }, { text: "1001", changed: false }],
  });
  const lookAlike = numberDiff("INV-0O1", "INV-001");
  assert.deepEqual(lookAlike.a.filter((s) => s.changed).map((s) => s.text), ["O"]);
  assert.deepEqual(lookAlike.b.filter((s) => s.changed).map((s) => s.text), ["0"]);
  assert.deepEqual(numberDiff("A1", "A1"), { a: [{ text: "A1", changed: false }], b: [{ text: "A1", changed: false }] });
  assert.deepEqual(numberDiff("", "X"), { a: [], b: [{ text: "X", changed: true }] });
});

test("bank-match signals: four rows from the basis codes, in plain words", () => {
  const all = bankSignals({ basis: ["Rule", "Match", "Similar"], number: "BL-0090", party: "Seladah Utilities Sdn Bhd", description: "IBG SELADAH UTILITIES SDN BHD BL-0090", amount: "MYR 462.35" });
  assert.deepEqual(all.map((signal) => [signal.key, signal.met]), [["amount", true], ["reference", true], ["name", true], ["history", true]]);
  assert.deepEqual(all.map((signal) => signal.label), ["Same amount (MYR 462.35)", "Reference BL-0090 is on the bank line", "Name on the bank line matches", "Matching rules already proposed it"]);
  assert.equal(signalCount(all), 4);

  const similarByName = bankSignals({ basis: ["Similar"], number: "HS-1001", party: "Hup Seng Stationery Sdn Bhd", description: "DUITNOW HUP SENG STATIONERY" });
  assert.equal(signalCount(similarByName), 2);
  assert.equal(similarByName[2].label, "Name on the bank line matches");
  assert.equal(similarByName[1].label, "Reference not on the bank line");
  // "Similar" without a visible name match can only have been the date.
  assert.equal(bankSignals({ basis: ["Similar"], party: "Meranti Sdn Bhd", description: "IBG 88123" })[2].label, "Dated within 7 days of the bank line");
  assert.deepEqual(bankSignals({ basis: ["Memory"] }).map((signal) => signal.met), [true, false, false, true]);
  assert.equal(bankSignals({ basis: ["Memory"] })[3].label, "Matched to this party before");
  assert.equal(bankSignals({ basis: [] })[3].label, "No earlier rule or match");
});

test("a party name matches the bank line on a meaningful word, not on Sdn Bhd or transfer words", () => {
  assert.equal(nameOnBankLine("Hup Seng Stationery Sdn Bhd", "DUITNOW HUP SENG STATIONERY"), true);
  assert.equal(nameOnBankLine("Meranti Sdn Bhd", "IBG TRANSFER SDN BHD"), false);
  assert.equal(nameOnBankLine(undefined, "anything"), false);
});

test("close progress: steps are done/total from 'n of m left', and the total is their sum", () => {
  assert.deepEqual(parseStep({ label: "Documents still to review", value: "13 of 29 left" }), { label: "Documents reviewed", done: 16, total: 29, href: undefined });
  assert.equal(parseStep({ label: "Bank lines to match", value: "4 of 7 left", href: "reconciliation" })?.done, 3);
  assert.equal(parseStep({ label: "Usually bills monthly", value: "No bill yet for 2026-11" }), undefined);
  assert.equal(parseStep({ label: "x", value: "5 of 4 left" }), undefined);
  assert.equal(parseStep({ label: "x", value: "0 of 0 left" }), undefined);
  assert.deepEqual(closeProgress([{ label: "a", done: 16, total: 29 }, { label: "b", done: 3, total: 7 }, { label: "c", done: 3, total: 4 }, { label: "d", done: 0, total: 1 }]),
    { done: 22, total: 41, percent: 54 });
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(5, 4), 100);
  assert.equal(percent(1, 3), 33);
  assert.equal(periodName("2026-11"), "November 2026");
  assert.equal(periodName("FY2026"), "FY2026");
});

test("dates, ages, statuses and rule codes read plainly", () => {
  assert.equal(formatDate("2026-11-21"), "21 Nov 2026");
  assert.equal(formatDate("soon"), "soon");
  assert.equal(daysBetween("2026-11-12", "2026-11-09"), 3);
  assert.equal(daysBetween("2026-11-12", undefined), undefined);
  assert.deepEqual(ageOf("2026-11-20", TODAY), { old: false });
  assert.deepEqual(ageOf("2026-08-04", TODAY), { old: true, label: "3 mo old" });
  assert.equal(plainStatus("completed"), "Already approved and saved");
  assert.equal(plainStatus("in_review"), "In review");
  assert.equal(plainStatus("weird_state"), "Weird state");
  assert.equal(withoutRuleCode("The supplier check (EX-008) could not find it."), "The supplier check could not find it.");
  assert.deepEqual(parseFraudTitle("Fraud Shield · Bank account changed · Seladah Utilities Sdn Bhd BL-0098"),
    { flag: "Bank account changed", party: "Seladah Utilities Sdn Bhd", number: "BL-0098" });
  assert.deepEqual(parseFraudTitle("Fraud Shield · Possible duplicate · Pauh Builders INV 22", "INV 22"),
    { flag: "Possible duplicate", party: "Pauh Builders", number: "INV 22" });
  assert.deepEqual(parseFraudTitle("Something else"), { flag: "Something else" });
});

// ------------------------------------------------------------------ cards from the backend's shapes

test("the drafted email joins the bank-change card; the two accounts are side by side", async () => {
  const items = await demoItems();
  const cards = buildCards(items, TODAY);
  assert.equal(cards.length, items.length - 1);
  assert.equal(cards.some((card) => card.kind === "supplier-email"), false);
  const [change] = byVisual(cards, "bank-change");
  assert.equal(change.headline, "Bank account changed");
  assert.equal(change.party, "Seladah Utilities Sdn Bhd");
  assert.equal(change.number, "BL-0098");
  assert.equal(change.code, "INVOICE_100010");
  assert.equal(change.amount, "MYR 462.00");
  assert.deepEqual(change.items.map((item) => item.kind), ["fraud", "supplier-email"]);
  assert.ok(change.draft?.body.includes("ends in 4417"));
  assert.deepEqual(change.visual.type === "bank-change" && change.visual.before, { account: "…2093", count: 3, latest: "2026-10-18", href: "documents/doc-100007" });
  assert.deepEqual(change.visual.type === "bank-change" && change.visual.printed, { account: "…4417", date: "2026-11-18" });
  // "Read from: Extracted field" is reworded and folded away.
  assert.deepEqual(change.facts[0], { label: "Where the account was read", value: "The bank account field read from the bill" });
});

test("a draft with no matching warning stays its own card", () => {
  const draft = normaliseInbox([{ id: "d1", kind: "SUPPLIER_QUERY_DRAFT", severity: "high", title: "Draft", why: "w",
    evidence: [{ label: "Document", value: "INVOICE_1 · X-1", href: "documents/zzz" }], actions: [], draft: { subject: "S", body: "B" } }]);
  const cards = buildCards(draft, TODAY);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].kind, "supplier-email");
  assert.equal(cards[0].draft?.body, "B");
});

test("a possible duplicate shows both documents, the differing character and a plain status", async () => {
  const [dup] = byVisual(buildCards(await demoItems(), TODAY), "duplicate");
  assert.equal(dup.headline, "Possible duplicate");
  assert.equal(dup.number, "HS1001");
  assert.equal(dup.party, "Hup Seng Stationery Sdn Bhd");
  if (dup.visual.type !== "duplicate") throw new Error("not a duplicate");
  assert.deepEqual(dup.visual.sides.map((side) => [side.number, side.status]), [["HS1001", "Not approved yet"], ["HS-1001", "Already approved and saved"]]);
  assert.equal(dup.visual.sides[1].code, "INVOICE_100011");
  assert.equal(dup.visual.sameAmount, true);
  assert.equal(dup.visual.daysApart, 3);
  assert.deepEqual(dup.visual.diff.b.filter((segment) => segment.changed).map((segment) => segment.text), ["-"]);
});

test("bank matches put the supplier's number first and flag the strong one", async () => {
  const matches = byVisual(buildCards(await demoItems(), TODAY), "bank-match");
  assert.deepEqual(matches.map((card) => [card.number, card.code, card.party, card.amount]), [
    ["BL-0090", "INVOICE_100009", "Seladah Utilities Sdn Bhd", "MYR 462.35"],
    ["HS-1001", "INVOICE_100011", "Hup Seng Stationery Sdn Bhd", "MYR 1,284.60"],
  ]);
  assert.deepEqual(matches.map((card) => card.visual.type === "bank-match" && [signalCount(card.visual.signals), card.visual.strong]), [[4, true], [2, false]]);
  assert.doesNotMatch(matches[0].why, /Similar|Rule|Match\b/);
});

test("a match whose accept cannot run is never counted as ready", () => {
  const [card] = buildCards(normaliseInbox([{ id: "m", kind: "BANK_MATCH", severity: "medium", title: "t", why: "w", basis: ["Rule", "Match", "Similar"],
    evidence: [{ label: "Bank line", value: "2026-11-20 · MYR 1.00 · X" }, { label: "INV", value: "P · N · outstanding MYR 1.00" }],
    actions: [{ label: "Confirm match", method: "POST", path: "https://evil.example/api/x" }] }]), TODAY);
  assert.equal(card.visual.type === "bank-match" && card.visual.strong, false);
});

test("grouped exceptions: plain headline, rule code folded, old documents marked", async () => {
  const cards = byVisual(buildCards(await demoItems(), TODAY), "exceptions");
  const [supplier, reference] = cards;
  assert.equal(supplier.headline, "Supplier \"Pakar Aircond Services\" is not on your list");
  assert.doesNotMatch(supplier.why, /EX-008/);
  assert.deepEqual(supplier.facts, [{ label: "Check that raised it", value: "Supplier and customer list (EX-008)" }]);
  assert.equal(supplier.visual.type === "exceptions" && supplier.visual.count, 2);
  if (reference.visual.type !== "exceptions") throw new Error("not exceptions");
  assert.deepEqual(reference.visual.rows.map((row) => [row.date, row.old, row.age]), [["2026-11-20", false, undefined], ["2026-08-04", true, "3 mo old"], ["2026-07-15", true, "4 mo old"]]);
});

test("close blocker (audit R1): the close assistant's period, score and blocking checks, linking to the close page", async () => {
  const [close] = byVisual(buildCards(await demoItems(), TODAY), "close");
  assert.equal(close.headline, "Close October 2026: 3 checks block · 6 of 9 checks pass");
  if (close.visual.type !== "close") throw new Error("not close");
  assert.equal(close.visual.period, "October 2026");
  assert.deepEqual(close.visual.score, { passed: 6, total: 9, percent: 67, label: "6 of 9 checks pass" });
  assert.deepEqual(close.visual.checks.map((check) => check.label), ["Nothing approved but unposted", "Every bank line matched", "Bank reconciliation completed"]);
  assert.equal(close.links.at(-1)?.path, "close?period=2026-10");
  assert.doesNotMatch(close.headline, /%|November/, "no second percentage and no other month");
});

test("summary and filters", async () => {
  const cards = buildCards(await demoItems(), TODAY);
  // The close tile is the close assistant's score for its period, linking to the close page; never a step percentage.
  assert.deepEqual(summarise(cards), { needsYou: 7, high: 2, ready: 1, close: { period: "October 2026", passed: 6, total: 9, percent: 67, blocking: 3, path: "close?period=2026-10" } });
  assert.equal(strongMatches(cards).length, 1);
  const count = (filter: Parameters<typeof matchesFilter>[1]) => cards.filter((card) => matchesFilter(card, filter)).length;
  assert.deepEqual([count("all"), count("high"), count("fraud"), count("exceptions"), count("bank"), count("close")], [7, 2, 2, 2, 2, 1]);
});

// ------------------------------------------------------------------ the page

const ready = (items: InboxItem[], over: Partial<InboxState> = {}): InboxState => ({ phase: "ready", items, error: "", pending: null, batch: null, dismissing: new Set(), notice: "", ...over });
const page = (state: InboxState, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(InboxView, {
  state, prefix: "workspace", userName: "Aina", today: TODAY, onRetry() {}, onAccept() {}, onConfirm() {}, onCancel() {}, onDismiss() {}, onAcceptMany() {}, onConfirmBatch() {}, ...extra } as never));

test("the page leads with the summary strip and filter chips, then compact visual cards", async () => {
  const out = page(ready(await demoItems()));
  assert.match(out, /Needs you now/);
  assert.match(out, /Ready to accept/);
  // Audit R1: the close tile is the close assistant's period and score, and opens the close page.
  assert.match(out, /October close/);
  assert.match(out, />6 of 9</);
  assert.match(out, /href="\/workspace\/close\?period=2026-10"/);
  assert.doesNotMatch(out, /November close|\d+%</);
  for (const chip of ["All", "High", "Fraud", "Exceptions", "Bank", "Close"]) assert.match(out, new RegExp(`aria-pressed="(true|false)">${chip} `));
  // Bank change: two boxes and a copy-only email on the same card.
  assert.match(out, /Paid before \(3 bills\)/);
  assert.match(out, /…2093/);
  assert.match(out, /Printed on this bill/);
  assert.match(out, /Copy email to supplier/);
  assert.doesNotMatch(out, /Drafted supplier emails/);
  assert.doesNotMatch(out, /Open in mail app|mailto:/);
  // Duplicate: the hyphen is highlighted.
  assert.match(out, /<mark class="ib-diff"[^>]*>-<\/mark>/);
  // Bank match: checklist and confidence, no basis chips.
  assert.match(out, /4 of 4 signals/);
  assert.match(out, /2 of 4 signals/);
  assert.match(out, /Confirm the strong match/);
  // Close: the close assistant's score and its blocking checks.
  assert.match(out, /checks pass for October 2026/);
  assert.match(out, /Bank reconciliation completed/);
  // The noisy wording is folded behind "Why?" and reworded.
  assert.match(out, /<summary>Why\?<\/summary>/);
  assert.doesNotMatch(out, /Status of the other document|Read from|\(EX-008\)\./);
  assert.match(out, /Already approved and saved/);
  assert.match(out, /3 mo old/);
});

test("the supplier's own number comes before the internal code on the title line", async () => {
  const out = page(ready(await demoItems()));
  const article = out.slice(out.indexOf('data-visual="bank-change"'));
  const meta = article.slice(article.indexOf('class="ib-meta"'), article.indexOf("</p>"));
  assert.ok(meta.indexOf("BL-0098") > -1 && meta.indexOf("BL-0098") < meta.indexOf("INVOICE_100010"), meta);
  assert.match(meta, /class="ib-code">INVOICE_100010/);
});

test("a filter shows only its cards", async () => {
  const out = page(ready(await demoItems()), { initialFilter: "bank" });
  assert.match(out, /Bank-match proposals/);
  assert.doesNotMatch(out, /Fraud warnings|Grouped exceptions|Close blockers/);
});

test("a merged card stands for both the warning and its draft, so Dismiss hides both", async () => {
  const [change] = byVisual(buildCards(await demoItems(), TODAY), "bank-change");
  assert.deepEqual(change.items.map((item) => item.id), ["a3f9c2e1b07d4c5e8f10", "b4a0d3f2c18e5d6f9a21"]);
});

// ------------------------------------------------------------------ "confirm all strong matches"

const CONFIRM: InboxAction = { label: "Confirm match", method: "POST", path: "/api/bank/reconciliation/decisions", body: { candidateId: "c1" }, then: [] };
const match = (id: string, path = CONFIRM.path): InboxItem => ({ id, kind: "bank-match", rawKind: "BANK_MATCH", severity: "medium", title: `Bank match ${id}`, why: "", evidence: [], basis: ["Rule"], actions: [{ ...CONFIRM, path }] });

function flow(fail?: (path: string) => boolean) {
  const ran: string[] = [];
  let loads = 0;
  const deps: InboxDeps = {
    load: async () => { loads += 1; return []; },
    run: async (action) => { if (fail?.(action.path)) throw new Error("409 conflict"); ran.push(action.path); },
    dismiss: async () => {},
  };
  return { inbox: new InboxFlow(deps), ran, loads: () => loads };
}

test("confirm all only opens one confirmation; nothing runs until it is confirmed", () => {
  const { inbox, ran } = flow();
  const entries = [match("a", "/api/a"), match("b", "/api/b")].map((item) => ({ item, action: item.actions[0] }));
  assert.equal(inbox.requestAcceptMany(entries), true);
  assert.equal(inbox.getState().batch?.entries.length, 2);
  assert.deepEqual(ran, []);
});

test("confirm all runs each match in order, then refreshes", async () => {
  const { inbox, ran, loads } = flow();
  inbox.requestAcceptMany([match("a", "/api/a"), match("b", "/api/b")].map((item) => ({ item, action: item.actions[0] })));
  assert.equal(await inbox.confirmBatch(), true);
  assert.deepEqual(ran, ["/api/a", "/api/b"]);
  assert.equal(inbox.getState().batch, null);
  assert.match(inbox.getState().notice, /confirmed 2 matches/);
  assert.equal(loads(), 1);
});

test("confirm all stops at the first failure, says where, and a retry continues from there", async () => {
  let broken = true;
  const { inbox, ran, loads } = flow((path) => broken && path === "/api/b");
  inbox.requestAcceptMany([match("a", "/api/a"), match("b", "/api/b"), match("c", "/api/c")].map((item) => ({ item, action: item.actions[0] })));
  assert.equal(await inbox.confirmBatch(), false);
  assert.deepEqual(ran, ["/api/a"]);
  assert.equal(inbox.getState().batch?.done, 1);
  assert.match(inbox.getState().batch?.error ?? "", /1 of 3 done\. Stopped at "Bank match b": 409 conflict/);
  broken = false;
  assert.equal(await inbox.confirmBatch(), true);
  assert.deepEqual(ran, ["/api/a", "/api/b", "/api/c"]);
  assert.equal(loads(), 1);
});

test("closing a part-run batch reloads the list; drafts and unsafe calls are never batched", async () => {
  const { inbox, loads } = flow((path) => path === "/api/b");
  inbox.requestAcceptMany([match("a", "/api/a"), match("b", "/api/b")].map((item) => ({ item, action: item.actions[0] })));
  await inbox.confirmBatch();
  inbox.cancel();
  assert.equal(inbox.getState().batch, null);
  await Promise.resolve();
  assert.equal(loads(), 1);
  const unsafe = match("x", "https://evil.example/api/x");
  const draft: InboxItem = { ...match("d"), draft: { body: "B" } };
  assert.equal(inbox.requestAcceptMany([{ item: unsafe, action: unsafe.actions[0] }, { item: draft, action: draft.actions[0] }]), false);
});

test("the batch confirmation lists every match with its call before anything runs", () => {
  const items = [match("a", "/api/a"), match("b", "/api/b")];
  const out = renderToStaticMarkup(createElement(ConfirmBatchDialog, { batch: { entries: items.map((item) => ({ item, action: item.actions[0] })), running: false, done: 0, error: "" },
    userName: "Aina", onConfirm() {}, onCancel() {} }));
  assert.match(out, /Confirm 2 strong matches/);
  assert.match(out, /as Aina/);
  assert.match(out, /POST \/api\/a/);
  assert.match(out, /POST \/api\/b/);
  assert.match(out, /posting the payments stays a separate step/);
  assert.match(out, />Yes, confirm 2</);
});
