import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ageingSegments, ago, day, describeNote, draftClipboard, isMonth, monthOf, normaliseDetail, normaliseDraft,
  normaliseInboxPromise, normaliseOverview, noteBody, receivedPercent, reminderBody, rm, statementsFileName,
  statementsPath, wordingText, type Note,
} from "../src/features/common/collections/collections-logic";
import { PromiseVisual } from "../src/features/common/inbox/collections-cards";
import { buildCards } from "../src/features/common/inbox/inbox-cards";
import { groupByKind, normaliseInbox, resolveEvidenceHref } from "../src/features/common/inbox/inbox-contract";
import { activeNavItem, jobNavigation, navParent } from "../src/components/common/layout/navigation";
import { isAllowedWorkspaceRoute } from "../src/lib/constants/routes";

const CUSTOMER = "3f6a7c1e-1d2b-4c5d-8e9f-0a1b2c3d4e5f";
const overview = () => normaliseOverview({
  asOf: "2026-11-29", currency: "MYR",
  stages: [{ key: "friendly", label: "Friendly reminder", fromDay: 1, toDay: 14 }, { key: "final", label: "Final reminder", fromDay: 45, toDay: null }],
  summary: { totalOverdue: "35064.35", customersOverdue: 2, promisedThisWeek: "450.00", promisesThisWeek: 1, brokenPromises: 1,
    disputed: 0, byStage: { friendly: 1, firm: 0, final: 1 } },
  customers: [
    { customerId: CUSTOMER, name: "Kuini Office Works Sdn. Bhd.", netOverdue: "5182.05", unappliedCredits: "50.00", score: 173074,
      buckets: { current: "0.00", "1-30": "1150.05", "31-60": "0.00", "61-90": "4032.00", "90+": "0.00" }, daysOverdue: 73,
      oldest: { number: "IV-2026-00002", date: "2026-08-17", dueDate: "2026-09-16", daysOverdue: 73, outstanding: "4032.00" },
      stage: "final", stageLabel: "Final reminder", lastPayment: { date: "2026-10-16", amount: "500.00" },
      lastReminder: null, daysSinceReminder: null,
      promise: { noteId: "n1", amount: "450.00", promisedDate: "2026-11-20", madeOn: "2026-11-10", by: "Aina", received: "0.00", status: "broken", daysLate: 9 },
      dispute: null },
    { name: "No id: dropped" },
  ],
});

test("the overview is read defensively and keeps the server's order", () => {
  const data = overview();
  assert.equal(data.customers.length, 1);
  const [row] = data.customers;
  assert.equal(row.stage, "final");
  assert.equal(row.promise?.status, "broken");
  assert.equal(row.code, null);
  assert.equal(row.notDue, "0.00"); // missing amounts become zero, never NaN
  assert.equal(data.summary.byStage.final, 1);
  assert.equal(normaliseOverview(null).customers.length, 0);
  assert.equal(normaliseOverview({ customers: [{ customerId: "x", stage: "urgent" }] }).customers[0].stage, null);
});

test("the ageing bar shows only overdue buckets and always adds up to 100", () => {
  const [row] = overview().customers;
  const segments = ageingSegments(row.buckets);
  assert.deepEqual(segments.map((s) => s.bucket), ["1-30", "61-90"]);
  assert.equal(segments.reduce((sum, s) => sum + s.percent, 0), 100);
  const thirds = ageingSegments({ current: "9", "1-30": "1", "31-60": "1", "61-90": "1", "90+": "0" });
  assert.equal(thirds.reduce((sum, s) => sum + s.percent, 0), 100);
  assert.deepEqual(ageingSegments({ current: "500", "1-30": "0", "31-60": "0", "61-90": "0", "90+": "0" }), []);
});

test("money, dates and ages read plainly", () => {
  assert.equal(rm("12345.6"), "RM 12,345.60");
  assert.equal(rm("-50"), "-RM 50.00");
  assert.equal(rm("abc"), "RM 0.00");
  assert.equal(day("2026-11-29"), "29 Nov 2026");
  assert.equal(day(null), "—");
  assert.equal(ago(null), "Never");
  assert.equal(ago(0), "Today");
  assert.equal(ago(1), "1 day ago");
  assert.equal(ago(12), "12 days ago");
});

test("the promise form checks what the server checks", () => {
  const today = "2026-11-29";
  assert.deepEqual(noteBody({ type: "promise", amount: "1,500", promisedDate: "2026-12-05", text: " Call Ali " }, today).body,
    { type: "promise", amount: "1500", promisedDate: "2026-12-05", text: "Call Ali" });
  assert.match(noteBody({ type: "promise", amount: "0", promisedDate: "2026-12-05", text: "" }, today).error!, /amount/);
  assert.match(noteBody({ type: "promise", amount: "10.123", promisedDate: "2026-12-05", text: "" }, today).error!, /amount/);
  assert.match(noteBody({ type: "promise", amount: "10", promisedDate: "2026-11-01", text: "" }, today).error!, /past/);
  assert.match(noteBody({ type: "promise", amount: "10", promisedDate: "", text: "" }, today).error!, /date/);
  assert.match(noteBody({ type: "dispute", amount: "", promisedDate: "", text: " " }, today).error!, /disputes/);
  assert.match(noteBody({ type: "note", amount: "", promisedDate: "", text: "" }, today).error!, /note/);
  assert.deepEqual(noteBody({ type: "resolved", amount: "", promisedDate: "", text: "" }, today).body, { type: "resolved", text: undefined });
  assert.deepEqual(reminderBody("whatsapp", "firm"), { type: "reminder", channel: "whatsapp", stage: "firm" });
});

test("the log describes each note in one sentence", () => {
  const note = (extra: Partial<Note>): Note => ({ id: "1", type: "note", amount: null, promisedDate: null, channel: null, text: "", by: "Aina", role: "accountant", at: "2026-11-29T10:00:00+08:00", ...extra });
  assert.equal(describeNote(note({ type: "promise", amount: "450.00", promisedDate: "2026-12-05" })), "Promised to pay RM 450.00 by 05 Dec 2026");
  assert.equal(describeNote(note({ type: "dispute", text: "Goods short" })), "Disputed: Goods short");
  assert.equal(describeNote(note({ type: "reminder", channel: "whatsapp" })), "Reminder sent by WhatsApp");
  assert.equal(describeNote(note({ type: "resolved" })), "Resolved");
  const detail = normaliseDetail({ customerId: CUSTOMER, notes: [{ id: "a", type: "promise", amount: "1" }, { id: "b", type: "sent-email" }],
    invoices: [{ number: "IV-1", bucket: "weird", total: "10", paid: "4", outstanding: "6", overdue: true }] });
  assert.deepEqual(detail.notes.map((n) => n.id), ["a"]);
  assert.equal(detail.invoices[0].bucket, "current");
});

test("drafts are copied, never sent, and only this app's statement link is followed", () => {
  const draft = normaliseDraft({ customerId: CUSTOMER, stage: "firm", channel: "email", subject: "Second reminder", body: "Dear Kuini",
    wording: "template", fallbackReason: "ai_disabled", warnings: ["No email address"],
    statement: { from: "2026-08-01", to: "2026-11-29", pdfPath: `/api/contacts/${CUSTOMER}/statement?from=2026-08-01&to=2026-11-29&format=pdf` } });
  assert.equal(draft.sendsNothing, true);
  assert.equal(draftClipboard(draft), "Subject: Second reminder\n\nDear Kuini");
  assert.equal(draftClipboard({ subject: null, body: "Hi" }), "Hi");
  assert.ok(draft.statement);
  assert.equal(normaliseDraft({ statement: { pdfPath: "https://evil.example/x" } }).statement, null);
  assert.match(wordingText(draft), /Standard wording/);
  assert.match(wordingText({ wording: "model", fallbackReason: null }), /filled in from your books/);
  assert.match(wordingText({ wording: "template", fallbackReason: "invalid_answer" }), /number check/);
});

test("batch statements ask for one month as ZIP or Excel", () => {
  assert.equal(statementsPath("2026-11", "zip"), "/api/collections/statements?period=2026-11&format=zip");
  assert.equal(statementsFileName("2026-11", "xlsx"), "statements-2026-11.xlsx");
  assert.equal(isMonth("2026-11"), true);
  assert.equal(isMonth("2026-13"), false);
  assert.equal(monthOf("2026-11-29"), "2026-11");
});

const promiseItem = {
  id: "a".repeat(20), kind: "COLLECTIONS_PROMISE", severity: "high",
  title: "Broken promise · Kuini Office Works Sdn. Bhd. promised RM 450.00 by 2026-11-20", why: "Promised on 2026-11-10…",
  evidence: [{ label: "Promise", value: "RM 450.00 by 2026-11-20", href: `collections?customer=${CUSTOMER}` }],
  actions: [{ label: "Open in Collections", method: "LINK", path: `collections?customer=${CUSTOMER}`, body: null }],
  promise: { customerId: CUSTOMER, customerName: "Kuini Office Works Sdn. Bhd.", amount: "450.00", promisedDate: "2026-11-20",
    madeOn: "2026-11-10", received: "150.00", netOverdue: "5182.05", daysLate: 9, stage: "final" },
};

test("a broken promise is its own AI Inbox kind with a link to Collections", () => {
  const items = normaliseInbox({ items: [promiseItem] });
  assert.equal(items[0].kind, "collections-promise");
  assert.equal(items[0].promise?.amount, "450.00");
  assert.deepEqual(groupByKind(items).map((group) => group.kind), ["collections-promise"]);
  const [card] = buildCards(items);
  assert.equal(card.visual.type, "collections-promise");
  assert.equal(card.headline, "Broken promise to pay");
  assert.equal(card.accepts.length, 0); // nothing to run: only the link
  assert.equal(resolveEvidenceHref(card.links[0].path, "company"), `/company/collections?customer=${CUSTOMER}`);
  const markup = renderToStaticMarkup(createElement(PromiseVisual, { card }));
  assert.match(markup, /RM 450\.00/);
  assert.match(markup, /20 Nov 2026/);
  assert.match(markup, /33%/);
  assert.match(markup, /AccordAI sends nothing/);
  assert.equal(receivedPercent({ amount: "0", received: "5" }), 0);
  assert.equal(normaliseInboxPromise({}), undefined);
});

test("Collections sits under Sales for both roles and its routes are allowed", () => {
  for (const role of ["ACCOUNTANT", "LOCAL_ADMIN"] as const) {
    const menu = jobNavigation(role);
    const item = activeNavItem(menu, "collections");
    assert.equal(item?.label, "Collections");
    assert.equal(navParent(menu, item)?.label, "Sales");
  }
  assert.equal(isAllowedWorkspaceRoute(["workspace", "collections"], "ACCOUNTANT"), true);
  assert.equal(isAllowedWorkspaceRoute(["company", "collections"], "LOCAL_ADMIN"), true);
  assert.equal(isAllowedWorkspaceRoute(["admin", "collections"], "SUPER_ADMIN"), false);
});
