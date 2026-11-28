import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PackReportBody } from "../src/features/common/reports/report-pack-tables";
import {
  askContext, barFractions, CATALOG, CATALOG_GROUPS, catalogGroups, defaultPackQuery, failedChecks, isPackReport, linePoints,
  monthRange, PACK_KEYS, percentText, periodText, previousMonth, queryIsValid,
} from "../src/features/common/reports/report-pack-logic";
import { packFileName, packReportPath, type BankReconciliation, type ByContact, type ExpensesByMonth } from "../src/lib/api/report-pack";

(globalThis as { React?: typeof React }).React = React;

const check = (passed = true) => ({ key: "k", label: "Total sales equals the profit and loss", passed, expected: "100.00", actual: passed ? "100.00" : "90.00", difference: passed ? "0.00" : "-10.00" });

test("the catalog shows every group and every new report, each card linked to a real view", () => {
  assert.deepEqual(catalogGroups().map((group) => group.title),
    ["Financial statements", "Sales", "Purchases", "Cash and bank", "Tax recorded", "Month-end"]);
  assert.equal(CATALOG_GROUPS.length, 6);
  for (const key of PACK_KEYS) {
    const entry = CATALOG.find((item) => item.key === key);
    assert.ok(entry, key);
    assert.equal(entry.query, `view=${key}`);
    assert.equal(entry.isNew, true);
  }
  const tabs = ["profit-and-loss", "balance-sheet", "general-ledger", "receivables-ageing", "payables-ageing", "tax-summary", "statement-of-account"];
  for (const tab of tabs) assert.equal(CATALOG.find((item) => item.key === tab)?.query, `tab=${tab}`);
  assert.equal(new Set(CATALOG.map((item) => item.key)).size, CATALOG.length);
  assert.ok(isPackReport("cash-flow") && !isPackReport("catalog") && !isPackReport(null) && !isPackReport("toString"));
});

test("report paths carry only the report's own parameters, trimmed and encoded", () => {
  assert.equal(packReportPath({ report: "trial-balance", asOf: "2026-11-23" }), "/api/reports/financial/trial-balance?asOf=2026-11-23");
  assert.equal(packReportPath({ report: "sales-by-customer", fromDate: "2026-11-01", toDate: "2026-11-30" }, "xlsx"),
    "/api/reports/financial/sales-by-customer?fromDate=2026-11-01&toDate=2026-11-30&format=xlsx");
  assert.equal(packReportPath({ report: "expenses-by-month", toMonth: "2026-11" }, "pdf"), "/api/reports/financial/expenses-by-month?toMonth=2026-11&format=pdf");
  assert.equal(packReportPath({ report: "bank-reconciliation", asOf: "2026-11-23", bankAccountRef: " 0001&x ", statementBalance: "" }),
    "/api/reports/financial/bank-reconciliation?asOf=2026-11-23&bankAccountRef=0001%26x");
  assert.equal(packFileName({ report: "cash-flow", fromDate: "2026-11-01", toDate: "2026-11-23" }, "pdf"), "cash-flow-2026-11-01-to-2026-11-23.pdf");
});

test("default periods and the month shortcuts", () => {
  assert.deepEqual(defaultPackQuery("cash-flow", "2026-11-23"), { report: "cash-flow", fromDate: "2026-11-01", toDate: "2026-11-23" });
  assert.deepEqual(defaultPackQuery("trial-balance", "2026-11-23"), { report: "trial-balance", asOf: "2026-11-23" });
  assert.deepEqual(defaultPackQuery("expenses-by-month", "2026-11-23"), { report: "expenses-by-month", toMonth: "2026-11" });
  assert.deepEqual(monthRange("2026-11", "2026-11-23"), { fromDate: "2026-11-01", toDate: "2026-11-23" });
  assert.deepEqual(monthRange("2026-02", "2026-11-23"), { fromDate: "2026-02-01", toDate: "2026-02-28" });
  assert.equal(previousMonth("2026-01"), "2025-12");
  assert.ok(queryIsValid({ report: "cash-flow", fromDate: "2026-11-01", toDate: "2026-11-01" }));
  assert.ok(!queryIsValid({ report: "cash-flow", fromDate: "2026-11-02", toDate: "2026-11-01" }));
  assert.ok(!queryIsValid({ report: "expenses-by-month", toMonth: "2026-13" }));
  assert.ok(!queryIsValid({ report: "trial-balance", asOf: "" }));
});

test("Explain this report pins the Ask panel to the report type and the month it ends in", () => {
  assert.deepEqual(askContext({ report: "sales-by-customer", fromDate: "2026-11-01", toDate: "2026-11-30" }),
    { page: "reports", reportType: "business-summary", period: "2026-11", label: "Sales by customer, November 2026" });
  assert.deepEqual(askContext({ report: "bank-reconciliation", asOf: "2026-10-31" }),
    { page: "reports", reportType: "business-summary", period: "2026-10", label: "Bank reconciliation, as of 2026-10-31" });
  assert.equal(askContext({ report: "trial-balance", asOf: "2026-10-31" }).reportType, "balance-sheet");
  assert.equal(askContext({ report: "comparative-profit-and-loss", fromDate: "2026-10-01", toDate: "2026-10-31" }).reportType, "profit-and-loss");
  // Only the report types the Ask API accepts today (it answers 422 for any other).
  for (const key of PACK_KEYS) {
    assert.ok(["profit-and-loss", "balance-sheet", "ageing", "business-summary"].includes(askContext(defaultPackQuery(key, "2026-11-23")).reportType), key);
  }
  assert.equal(askContext({ report: "expenses-by-month", toMonth: "2026-11" }).label, "Expenses by account (12 months), 12 months to November 2026");
  assert.equal(periodText({ report: "cash-flow", fromDate: "2026-11-01", toDate: "2026-11-23" }), "2026-11-01 to 2026-11-23");
});

test("chart geometry only scales the server's amounts", () => {
  assert.deepEqual(barFractions(["50.00", "-100.00", "0.00"]), [0.5, 1, 0]);
  assert.deepEqual(barFractions(["0.00"]), [0]);
  assert.deepEqual(linePoints(["0.00", "100.00"], 100, 50, 0), [{ x: 0, y: 50 }, { x: 100, y: 0 }]);
  assert.equal(percentText(12.5), "+12.5%");
  assert.equal(percentText(null), "–");
  assert.deepEqual(failedChecks([check(true), check(false)]), ["Total sales equals the profit and loss"]);
});

const common = { title: "Sales by customer", currency: "MYR" as const, company: "KNT", passed: true, checks: [check()] };

test("sales by customer renders the bars, the rows and the total from the server figures", () => {
  const report: ByContact = {
    ...common, report: "sales-by-customer", partyLabel: "Customer", fromDate: "2026-11-01", toDate: "2026-11-30",
    previous: { fromDate: "2026-10-01", toDate: "2026-10-31" },
    rows: [{ name: "Kuini Office Works", named: true, amount: "1200.00", count: 3, sharePercent: 80, previousAmount: "1000.00", change: "200.00", changePercent: 20 },
      { name: "Other sales (no customer named)", named: false, amount: "300.00", count: 1, sharePercent: 20, previousAmount: "0.00", change: "300.00", changePercent: null }],
    totals: { amount: "1500.00", count: 4, previousAmount: "1000.00", change: "500.00", changePercent: 50, parties: 1 },
  };
  const html = renderToStaticMarkup(createElement(PackReportBody, { report }));
  assert.match(html, /Top customers/);
  assert.match(html, /Kuini Office Works/);
  assert.match(html, /RM\s?1,500\.00/);
  assert.match(html, /\+20\.0%/);
  assert.match(html, /class="rp-unnamed"/);
  assert.match(html, /aria-label="Kuini Office Works: RM\s?1,200\.00, 80\.0% of total · 3 entries"/);
});

test("an empty twelve-month grid still draws its trend line and says nothing was posted", () => {
  const months = ["2025-12", ...Array.from({ length: 11 }, (_, index) => `2026-${String(index + 1).padStart(2, "0")}`)];
  const report: ExpensesByMonth = {
    ...common, title: "Expenses by account (12 months)", report: "expenses-by-month", fromDate: "2025-12-01", toDate: "2026-11-30",
    months, rows: [], totals: { months: Array(12).fill("0.00"), total: "0.00", average: "0.00" },
  };
  const html = renderToStaticMarkup(createElement(PackReportBody, { report }));
  assert.match(html, /Total expenses by month/);
  assert.match(html, /No posted expenses in these twelve months/);
});

test("the bank reconciliation lists both kinds of unmatched item and the difference", () => {
  const report: BankReconciliation = {
    ...common, title: "Bank reconciliation", report: "bank-reconciliation", asOf: "2026-11-23", bankAccountRef: "000026119901",
    bankAccountName: "Public Bank Current Account", account: { accountId: "a", code: "1010", name: "Bank" },
    statementSource: { source: "period-closing" }, coverageFrom: "2026-09-15",
    summary: { statementBalance: "25538.76", bookBalance: "25368.76", statementOnlyTotal: "170.00", bookOnlyTotal: "0.00",
      adjustedStatementBalance: "25538.76", adjustedBookBalance: "25538.76", difference: "0.00", statementLines: 17, clearedLines: 14, clearedByDateAndAmount: 2 },
    statementOnly: [{ bankTransactionId: "t1", date: "2026-11-23", description: "Transfer pending identification", reference: "REF1", amount: "80.00", status: "imported" }],
    bookOnly: [],
  };
  const html = renderToStaticMarkup(createElement(PackReportBody, { report }));
  assert.match(html, /Balance per bank statement/);
  assert.match(html, /Transfer pending identification/);
  assert.match(html, /Not matched/);
  assert.match(html, /14 of 17 statement lines are in the books \(2 paired by date and amount\)/);
  assert.match(html, /In the books, not on the statement/);
});
