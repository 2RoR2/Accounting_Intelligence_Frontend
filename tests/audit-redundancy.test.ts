/**
 * Audit 29 Nov 2026, redundancy decisions (#7, R1–R5, R7): old Reports URLs redirect to the catalog pages, one
 * "owed" definition with its basis, one month-end close line, and headers that say which list is which.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { CATALOG, CORE_REPORTS, coreReportDates, isCoreReport, legacyReportsQuery } from "../src/features/common/reports/report-pack-logic";
import { OWED_LABELS, isOwedPosition, overdueBasisLine, owedBasisLines } from "../src/lib/owed";
import { closeLineView, type HomeSummary } from "../src/lib/today";
import { PAGE_PURPOSE, otherPageHref } from "../src/lib/page-purpose";

test("R2: old Financial reports URLs redirect to the report's own catalog page, keeping valid dates", () => {
  assert.equal(legacyReportsQuery(""), "view=catalog", "a bare /reports opens the catalog");
  assert.equal(legacyReportsQuery("tab=balance-sheet"), "view=balance-sheet");
  assert.equal(legacyReportsQuery("tab=profit-and-loss&fromDate=2026-10-01&toDate=2026-10-31"), "view=profit-and-loss&fromDate=2026-10-01&toDate=2026-10-31");
  assert.equal(legacyReportsQuery("tab=payables-ageing&asOf=2026-11-27"), "view=payables-ageing&asOf=2026-11-27");
  assert.equal(legacyReportsQuery("tab=general-ledger&fromDate=nonsense"), "view=general-ledger", "bad dates are dropped");
  assert.equal(legacyReportsQuery("tab=unknown"), "view=catalog");
  for (const view of ["catalog", "business-summary", "month-pack", "trial-balance", "balance-sheet"]) {
    assert.equal(legacyReportsQuery(`view=${view}`), null, `${view} is current`);
  }
});

test("R2: every core report is a catalog page; General ledger and Trial balance stay reachable from Reports", () => {
  for (const key of Object.keys(CORE_REPORTS)) {
    assert.ok(isCoreReport(key));
    assert.equal(CATALOG.find((entry) => entry.key === key)?.query, `view=${key}`, key);
  }
  assert.ok(CATALOG.some((entry) => entry.key === "trial-balance" && entry.query === "view=trial-balance"));
  assert.ok(!CATALOG.some((entry) => entry.query.startsWith("tab=")), "no card opens a tab of the old page");
  assert.ok(!isCoreReport("toString") && !isCoreReport(null));
  assert.deepEqual(coreReportDates("balance-sheet", "asOf=2026-11-27"), { asOf: "2026-11-27" });
  assert.deepEqual(coreReportDates("profit-and-loss", "fromDate=2026-11-01&toDate=2026-11-27"), { fromDate: "2026-11-01", toDate: "2026-11-27" });
  assert.equal(coreReportDates("profit-and-loss", "fromDate=2026-11-30&toDate=2026-11-01"), null, "reversed dates use the default");
  assert.equal(coreReportDates("balance-sheet", "fromDate=2026-11-01&toDate=2026-11-27"), null);
});

const OWED = {
  available: true as const, asOf: "2026-11-29",
  receivables: { total: "70950.13", openItems: "71450.13", unallocated: "500.00", overdue: "35064.35", overdueCount: 9, openCount: 20,
    basis: "Posted balance at 29 Nov 2026, as on the balance sheet: posted invoices less receipts and credits not yet allocated to an invoice.",
    note: "Open invoices RM 71,450.13 less RM 500.00 received on account, not yet allocated.",
    overdueBasis: "Open invoices past their due date at 29 Nov 2026 (ageing)." },
  payables: { total: "71911.48", openItems: "77083.73", unallocated: "5172.25", overdue: "45601.44", overdueCount: 12, openCount: 30,
    basis: "Posted balance at 29 Nov 2026, as on the balance sheet: posted bills less payments and credits not yet allocated to a bill.", note: null },
};

test("#7: one owed definition, its basis written under the figure, slices labelled", () => {
  assert.ok(isOwedPosition(OWED));
  assert.ok(!isOwedPosition({ available: false, reason: "x" }) && !isOwedPosition(undefined));
  assert.deepEqual(owedBasisLines(OWED.receivables), [OWED.receivables.basis, OWED.receivables.note]);
  assert.deepEqual(owedBasisLines(OWED.payables), [OWED.payables.basis], "no note when open items agree");
  assert.equal(overdueBasisLine(OWED.receivables, "receivables"), "Open invoices past their due date at 29 Nov 2026 (ageing).");
  assert.equal(overdueBasisLine({ overdueBasis: null }, "payables"), "Open bills past their due date (ageing).", "older backend wording");
  assert.deepEqual([OWED_LABELS.receivables.total, OWED_LABELS.payables.total], ["Customers owe", "We owe suppliers"]);
});

function summary(close: HomeSummary["close"]): HomeSummary {
  return { asOf: "2026-11-29", currency: "MYR", role: "ACCOUNTANT", tiles: {} as HomeSummary["tiles"],
    monthEnd: { available: false, reason: "x", link: null }, close };
}

test("R1: the Dashboard's month-end line is the close assistant's headline, linking to the close page", () => {
  const view = closeLineView(summary({
    available: true, period: { code: "2026-10", label: "October 2026", startsOn: "2026-10-01", endsOn: "2026-10-31", status: "open" },
    passed: 6, total: 9, percent: 67, scoreLabel: "6 of 9 checks pass", blocking: 3, ready: false, missingDocuments: 1,
    blockingChecks: [
      { key: "posted", title: "Nothing approved but unposted", detail: "2 approved records not posted.", fix: { label: "Post records", path: "records?posting=to-post" } },
      { key: "matched", title: "Every bank line matched", detail: "1 bank line in October 2026 still to match.", fix: { label: "Match bank lines", path: "reconciliation?status=unmatched&period=2026-10" } },
      { key: "reconciled", title: "Bank reconciliation completed", detail: "Account …9901 is not completed.", fix: null },
    ],
    headline: "Close October 2026: 3 checks block · 6 of 9 checks pass", link: { page: "close", query: "period=2026-10" },
  }), "ACCOUNTANT");
  assert.equal(view.headline, "Close October 2026: 3 checks block · 6 of 9 checks pass");
  assert.equal(view.href, "/workspace/close?period=2026-10");
  assert.equal(view.tone, "attention");
  assert.equal(view.detail, "These checks stop October 2026 from being signed off.");
  // The card lists the close assistant's own score and checks (no empty card, no recount).
  assert.deepEqual(view.score, { passed: 6, total: 9, percent: 67, label: "6 of 9 checks pass" });
  assert.deepEqual(view.checks.map((check) => [check.title, check.action, check.href]), [
    ["Nothing approved but unposted", "Post records", "/workspace/records?posting=to-post"],
    ["Every bank line matched", "Match bank lines", "/workspace/reconciliation?status=unmatched&period=2026-10"],
    ["Bank reconciliation completed", "Open", "/workspace/close?period=2026-10"],
  ]);
  assert.equal(view.missing, "1 document to ask the client for");
  assert.doesNotMatch(view.headline, /%/, "no percentage that could disagree with another page");
  // Older backend, or the check failed: still opens the close page, and says so.
  const older = closeLineView(summary(undefined), "LOCAL_ADMIN");
  assert.equal(older.href, "/company/close");
  assert.equal(older.tone, "unavailable");
  assert.deepEqual([older.score, older.checks, older.missing], [null, [], null]);
});

test("R4, R5, R7: overlapping pages say which list they are and link to the other", () => {
  assert.match(PAGE_PURPOSE.exceptions.description, /^One row per failed check/);
  assert.match(PAGE_PURPOSE.needsFixing.description, /^Documents with at least one failed check/);
  assert.equal(otherPageHref("/workspace", "exceptions"), "/workspace/documents?lane=needs-fixing");
  assert.equal(otherPageHref("/workspace", "needsFixing"), "/workspace/exceptions");
  assert.match(PAGE_PURPOSE.moneyIn.description, /Match and reconcile lines on Reconciliation\.$/);
  assert.equal(otherPageHref("/company", "moneyOut"), "/company/reconciliation");
  assert.match(PAGE_PURPOSE.reconciliation.description, /Money in and Money out list the lines by direction/);
  assert.equal(otherPageHref("/workspace", "billsToCheck"), "/workspace/purchases?type=bill");
  assert.equal(otherPageHref("/workspace", "purchaseBills"), "/workspace/documents?tab=purchase-bills");
});

test("#22: the reconciliation account filter shows a masked number, not the raw reference", async () => {
  const { bankAccountLabel } = await import("../src/lib/page-purpose");
  assert.equal(bankAccountLabel("000026119901"), "Account …9901");
  assert.equal(bankAccountLabel("5140-1234-5678"), "Account …5678");
  assert.equal(bankAccountLabel("Maybank Current"), "Maybank Current");
  assert.equal(bankAccountLabel(""), "Unnamed account");
});
