import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PackReportBody } from "../src/features/common/reports/report-pack-tables";
import {
  askContext, barFractions, CATALOG, CATALOG_GROUPS, catalogFor, catalogGroups, catalogHref, defaultListQuery, defaultPackQuery,
  failedChecks, isListReport, isPackReport, LIST_KEYS, linePoints, monthRange, PACK_KEYS, parseFavourites, percentText, periodText,
  previousMonth, queryIsValid, toggleFavourite,
} from "../src/features/common/reports/report-pack-logic";
import { ListReportTable, listCell } from "../src/features/common/reports/list-report-table";
import { listFileName, listReportPath, type ListReport } from "../src/lib/api/list-reports";
import { packFileName, packReportPath, type BankReconciliation, type ByContact, type ExpensesByMonth } from "../src/lib/api/report-pack";

(globalThis as { React?: typeof React }).React = React;

const check = (passed = true) => ({ key: "k", label: "Total sales equals the profit and loss", passed, expected: "100.00", actual: passed ? "100.00" : "90.00", difference: passed ? "0.00" : "-10.00" });

test("the catalog shows every group and every new report, each card linked to a real view", () => {
  assert.deepEqual(catalogGroups().map((group) => group.title),
    ["Financial reports", "Ageing reports", "Sales reports", "Purchase reports", "Cash and bank", "Tax (recorded only)", "Month-end"]);
  assert.equal(CATALOG_GROUPS.length, 7);
  for (const key of [...PACK_KEYS, ...LIST_KEYS]) {
    const entry = CATALOG.find((item) => item.key === key);
    assert.ok(entry, key);
    assert.equal(entry.query, `view=${key}`);
    assert.equal(entry.isNew, true);
  }
  // Audit R2: the core reports (the old Financial reports tabs) are catalog pages too.
  const tabs = ["profit-and-loss", "balance-sheet", "general-ledger", "receivables-ageing", "payables-ageing", "tax-summary", "statement-of-account"];
  for (const tab of tabs) assert.equal(CATALOG.find((item) => item.key === tab)?.query, `view=${tab}`);
  assert.equal(new Set(CATALOG.map((item) => item.key)).size, CATALOG.length);
  assert.ok(isPackReport("cash-flow") && !isPackReport("catalog") && !isPackReport(null) && !isPackReport("toString"));
  assert.ok(isListReport("bill-summary") && !isListReport("cash-flow") && !isListReport("constructor"));
  // Bukku's groups: the four ageing reports, and the sales and purchase list reports where accountants look for them.
  const titles = (key: string) => catalogGroups().find((group) => group.key === key)?.entries.map((entry) => entry.title);
  assert.deepEqual(titles("ageing"), ["Receivables ageing", "Payables ageing", "Aged receivables summary", "Aged receivables detail", "Aged payables summary", "Aged payables detail"]);
  assert.deepEqual(titles("financial")?.slice(1, 5), ["Balance sheet", "Profit and loss", "Comparative profit and loss", "Cash flow summary"]);
  assert.ok(titles("sales")?.includes("Sales payment summary") && titles("purchases")?.includes("Purchase payment summary"));
});

test("Insights is listed only with the AI features on, and links outside Reports", () => {
  assert.ok(!catalogFor(false).some((entry) => entry.key === "insights"));
  const insights = catalogFor(true).find((entry) => entry.key === "insights");
  assert.ok(insights);
  assert.equal(catalogHref(insights, "/company/reports"), "/company/insights");
  assert.equal(catalogHref(CATALOG.find((entry) => entry.key === "bill-summary")!, "/workspace/reports"), "/workspace/reports?view=bill-summary");
});

test("favourites keep only known reports and survive bad storage", () => {
  assert.deepEqual(parseFavourites(JSON.stringify(["bill-summary", "nope", "bill-summary", 3])), ["bill-summary"]);
  assert.deepEqual(parseFavourites("{not json"), []);
  assert.deepEqual(parseFavourites(null), []);
  assert.deepEqual(toggleFavourite(["a"], "b"), ["a", "b"]);
  assert.deepEqual(toggleFavourite(["a", "b"], "a"), ["b"]);
});

test("list report paths, defaults and the Ask context", () => {
  assert.deepEqual(defaultListQuery("aged-payables-detail", "2026-11-23"), { report: "aged-payables-detail", asOf: "2026-11-23" });
  assert.deepEqual(defaultListQuery("invoice-summary", "2026-11-23"), { report: "invoice-summary", fromDate: "2026-11-01", toDate: "2026-11-23" });
  assert.equal(listReportPath({ report: "invoice-summary", fromDate: "2026-11-01", toDate: "2026-11-30", contact: " Kuini & Co " }, "xlsx"),
    "/api/reports/lists/invoice-summary?fromDate=2026-11-01&toDate=2026-11-30&contact=Kuini+%26+Co&format=xlsx");
  assert.equal(listReportPath({ report: "aged-receivables-summary", asOf: "2026-11-23", contact: "" }), "/api/reports/lists/aged-receivables-summary?asOf=2026-11-23");
  assert.equal(listFileName({ report: "bill-summary", fromDate: "2026-11-01", toDate: "2026-11-30" }, "pdf"), "bill-summary-2026-11-01-to-2026-11-30.pdf");
  assert.deepEqual(askContext({ report: "aged-receivables-detail", asOf: "2026-11-23" }),
    { page: "reports", reportType: "ageing", period: "2026-11", label: "Aged receivables detail, as of 2026-11-23" });
  assert.equal(askContext({ report: "bill-summary", fromDate: "2026-11-01", toDate: "2026-11-30" }).label, "Bill summary, November 2026");
  assert.ok(queryIsValid({ report: "bill-summary", fromDate: "2026-11-01", toDate: "2026-11-30" }));
});

test("the shared list shows groups, subtotals and the server's totals without adding anything up", () => {
  const columns: ListReport["columns"] = [
    { key: "documentNumber", label: "Number", kind: "text" }, { key: "documentDate", label: "Date", kind: "date" },
    { key: "total", label: "Total", kind: "money" }, { key: "items", label: "Items", kind: "number" },
  ];
  const report: ListReport = {
    report: "sales-orders-by-customer", title: "Sales orders by customer", group: "sales", currency: "MYR", company: "KNT",
    fromDate: "2026-11-01", toDate: "2026-11-30", contact: null, partyLabel: "Customer", columns, count: 3, basis: "Orders are records.",
    checks: [], passed: true, totals: { total: "999.00" },
    sections: [
      { label: "Kuini", count: 2, totals: { total: "15.00" }, rows: [
        { id: "a", documentNumber: "SO-1", documentDate: "2026-11-02", total: "10.00", items: 1 },
        { id: "b", documentNumber: "SO-2", documentDate: "2026-11-03", total: "5.00", items: null }] },
      { label: "Belian", count: 1, totals: { total: "-7.50" }, rows: [{ id: "c", documentNumber: "SO-3", documentDate: "2026-11-04", total: "-7.50", items: 2 }] },
    ],
  };
  const html = renderToStaticMarkup(createElement(ListReportTable, { report }));
  assert.ok(html.includes('scope="rowgroup" colSpan="4">Kuini <span class="rp-muted">(2)</span>'));
  assert.match(html, /Total Kuini<\/th><td[^>]*><\/td><td class="rp-num">RM\s?15\.00/);
  // The grand total is the server's figure, even when it is not the sum of the rows.
  assert.match(html, /Total \(3\)<\/th><td[^>]*><\/td><td class="rp-num">RM\s?999\.00/);
  assert.match(html, /class="rp-num rp-neg">\(RM\s?7\.50\)/, "a report shows a negative in brackets (UI-07)");
  assert.equal(listCell(columns[3], null), "");
  const empty = renderToStaticMarkup(createElement(ListReportTable, { report: { ...report, count: 0, contact: "zz", sections: [] } }));
  assert.match(empty, /Nothing matches &quot;zz&quot;/);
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

test("every report offers Excel and PDF, with CSV under More, and no second Ask button", async () => {
  const { ExportButtons } = await import("../src/features/common/reports/export-buttons");
  const html = renderToStaticMarkup(createElement(ExportButtons, { disabled: false, busy: null, onExport: () => undefined }));
  assert.match(html, /Export Excel/);
  assert.match(html, /Export PDF/);
  assert.match(html, /<details class="rp-more"><summary[^>]*>More/);
  assert.match(html, /CSV \(for importing into other software\)/);
  assert.match(renderToStaticMarkup(createElement(ExportButtons, { disabled: true, busy: "pdf", onExport: () => undefined })), /Preparing…/);
  const { readFileSync } = await import("node:fs");
  for (const file of ["report-pack-view.tsx", "list-report-view.tsx", "financial-reports.tsx"]) {
    const source = readFileSync(`src/features/common/reports/${file}`, "utf8");
    assert.ok(!source.includes("Ask about this"), file);
    assert.ok(source.includes("<ExportButtons"), file);
  }
  const { financialReportPath } = await import("../src/lib/api/financial-report-query");
  assert.equal(financialReportPath({ report: "profit-and-loss", fromDate: "2026-11-01", toDate: "2026-11-29" }, "pdf"),
    "/api/reports/financial/profit-and-loss?fromDate=2026-11-01&toDate=2026-11-29&format=pdf");
});

test("comparisons show the server's period labels, so month to date reads as the same days", () => {
  const report: ByContact = {
    ...common, report: "sales-by-customer", partyLabel: "Customer", fromDate: "2026-11-01", toDate: "2026-11-29",
    periodLabel: "November 2026 to date (1-29 Nov)",
    previous: { fromDate: "2026-10-01", toDate: "2026-10-29", label: "October 2026, same days (1-29 Oct)" },
    rows: [{ name: "Kuini", named: true, amount: "10.00", count: 1, sharePercent: 100, previousAmount: "5.00", change: "5.00", changePercent: 100 }],
    totals: { amount: "10.00", count: 1, previousAmount: "5.00", change: "5.00", changePercent: 100, parties: 1 },
  };
  const html = renderToStaticMarkup(createElement(PackReportBody, { report }));
  assert.match(html, /Previous period: October 2026, same days \(1-29 Oct\)\./);
});
