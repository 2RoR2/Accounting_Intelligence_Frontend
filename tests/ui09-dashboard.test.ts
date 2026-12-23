import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { cashflowChart, incomeChart, profitChart, statusRows } from "../src/lib/dashboard-charts";
import { formatMoney } from "../src/lib/format";
import { closeLineView, type HomeSummary } from "../src/lib/today";

const rm = (amount: string) => formatMoney(amount, { currency: "MYR", fractionDigits: 2 });
const periods = [
  { period: "2026-11-01", currency: "MYR", income: "1200.10", expenses: "1500.40", netProfit: "-300.30" },
  { period: "2026-12-01", currency: "MYR", income: "2000.20", expenses: "500.00", netProfit: "1500.20" },
];

test("income: one column per month, the table says what the chart draws, the sentence carries the total", () => {
  const chart = incomeChart(periods, { granularity: "month", currency: "MYR", total: "3200.30", periodLabel: "Last 12 Months" });
  assert.deepEqual(chart.data.map((row) => [row.label, row.value]), [["Nov 26", 1200.1], ["Dec 26", 2000.2]]);
  assert.deepEqual(chart.table.rows, [["Nov 2026", rm("1200.10")], ["Dec 2026", rm("2000.20")]]);
  assert.equal(chart.summary, `${rm("3200.30")} of posted income, last 12 months, by month.`);
  assert.deepEqual(chart.columns[1], { title: "Dec 2026", items: [{ label: "Income", value: rm("2000.20") }] });
});

test("profit and loss: a loss is below zero on the axis, red and signed in words", () => {
  const chart = profitChart(periods, { granularity: "month", currency: "MYR", total: "1199.90", periodLabel: "This Year" });
  assert.equal(chart.data[0].value, -300.3);
  assert.ok(chart.scale.min < 0, "the axis reaches below zero");
  assert.deepEqual(chart.columns[0].items, [{ label: "Net loss", value: rm("-300.30"), tone: "danger" }]);
  assert.deepEqual(chart.columns[1].items, [{ label: "Net profit", value: rm("1500.20") }]);
  assert.match(chart.summary, /A loss is drawn below the line\.$/);
});

test("cashflow: money in less money out to the cent, by day with day labels that cannot repeat", () => {
  const chart = cashflowChart([
    { key: "2026-12-01", moneyIn: 100.1, moneyOut: 100.3 },
    { key: "2026-12-02", moneyIn: 0.2, moneyOut: 0.1 },
  ], { granularity: "day", currency: "MYR", periodLabel: "This Month" });
  assert.deepEqual(chart.data.map((row) => row.label), ["01 Dec", "02 Dec"]);
  assert.deepEqual(chart.table.rows[0], ["01 Dec 2026", rm("100.10"), rm("100.30"), rm("-0.20")]);
  assert.deepEqual(chart.columns[0].items.map((item) => [item.label, item.tone]), [["Money in", undefined], ["Money out", undefined], ["Net", "danger"]]);
});

test("processing status: four counts that add up to the documents there are", () => {
  const rows = statusRows(["QUEUED", "UPLOADED", "PROCESSING", "FAILED", "EXTRACTED", "COMPLETED"].map((status) => ({ status })));
  assert.deepEqual(rows.map((row) => [row.label, row.value]), [["Queued", 2], ["Processing", 1], ["Extracted", 2], ["Failed", 1]]);
  assert.equal(rows.reduce((sum, row) => sum + row.value, 0), 6);
});

test("the close block is told the month and how many checks block it", () => {
  const close = { available: true, period: { code: "FY26-11", label: "November 2026", status: "open" }, passed: 7, total: 9, percent: 78,
    scoreLabel: "7 of 9 checks pass", blocking: 2, ready: false, blockingChecks: [], missingDocuments: 0, headline: "h", link: null };
  const view = closeLineView({ close } as unknown as HomeSummary, "ACCOUNTANT");
  assert.deepEqual(view.month, { label: "November 2026", blocking: 2 });
  assert.equal(closeLineView({} as HomeSummary, "ACCOUNTANT").month, null);
});

test("no dashboard file draws the banner, the old sales chart or the mini chart", () => {
  const files = [
    ...["dashboard-page", "dashboard-parts", "dashboard-tables", "dashboard-widgets", "money-chart", "month-close"].map((name) => `src/features/common/today/${name}.tsx`),
    "src/features/common/dashboard/dashboard.tsx",
  ];
  for (const file of files) {
    assert.doesNotMatch(readFileSync(join(process.cwd(), file), "utf8"), /malaysia-day-night|MalaysiaDayNight|total-sales-chart|dashboard-mini-chart/, file);
  }
});
