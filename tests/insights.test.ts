import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnomalyList, BucketTable, CategoryDonut, ForecastChart, KpiRow, SupplierBars, TrendChart } from "../src/features/common/insights/charts";
import { CommentaryBody, CommentarySection } from "../src/features/common/insights/commentary-card";
import {
  commentaryPath, getInsightsCommentary, normalizeCommentary, normalizeOverview, overviewPath, type Commentary, type InsightsOverview,
} from "../src/features/common/insights/insights-api";
import {
  currentPeriod, forecastColumns, forecastIsEmpty, forecastSummary, forecastTable, formatFact, horizonFor, niceScale, percent, periodLabel,
  resolveHref, shiftPeriod, spendRows, spendSummary, spendTable, trendColumns, trendSummary, trendTable, unplottedAnomalies,
} from "../src/features/common/insights/insights-data";
import { mockCommentary, mockOverview } from "../src/features/common/insights/insights-mock";

(globalThis as { React?: typeof React }).React = React;
const overview = (): InsightsOverview => normalizeOverview(mockOverview("2026-11"))!;
const commentary = (options: { fallback?: boolean; reason?: string } = {}): Commentary =>
  normalizeCommentary(mockCommentary("2026-11", options))!;
const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);
const noop = () => undefined;
const BASE = "/workspace";

/* ---------- requests and periods ---------- */

test("the requests carry only the chosen period, encoded", () => {
  assert.equal(overviewPath("2026-11"), "/api/insights/overview?period=2026-11");
  assert.equal(commentaryPath("2026-11"), "/api/insights/commentary?period=2026-11");
  assert.equal(overviewPath("2026-11&x=1"), "/api/insights/overview?period=2026-11%26x%3D1");
});

test("periods: current month in Kuala Lumpur, stepping across years, readable labels", () => {
  // 30 Nov 2026 20:00 UTC is already 1 Dec 2026 in Kuala Lumpur.
  assert.equal(currentPeriod(new Date("2026-11-30T20:00:00Z")), "2026-12");
  assert.equal(shiftPeriod("2026-01", -1), "2025-12");
  assert.equal(shiftPeriod("2026-12", 1), "2027-01");
  assert.match(periodLabel("2026-11"), /November 2026/);
});

/* ---------- chart data mapping ---------- */

test("the 30, 60 and 90 day toggle adds one due-date bucket at a time", () => {
  const { forecast } = overview();
  assert.deepEqual(forecastColumns(forecast, 30).map((column) => column.key), ["opening", "overdue", "d1_30"]);
  assert.deepEqual(forecastColumns(forecast, 60).map((column) => column.key), ["opening", "overdue", "d1_30", "d31_60"]);
  // "After 90 days" is on no chart
  assert.deepEqual(forecastColumns(forecast, 90).map((column) => column.key), ["opening", "overdue", "d1_30", "d31_60", "d61_90"]);
});

test("each projected balance is the backend's own horizon figure and past-due items carry none", () => {
  const { forecast } = overview();
  const columns = forecastColumns(forecast, 90);
  const byKey = Object.fromEntries(columns.map((column) => [column.key, column]));
  assert.equal(byKey.opening.balance, forecast.openingBalance);
  assert.equal(byKey.overdue.balance, null);
  assert.equal(byKey.d1_30.balance, horizonFor(forecast, 30)!.projectedBalance);
  assert.equal(byKey.d31_60.balance, horizonFor(forecast, 60)!.projectedBalance);
  assert.equal(byKey.d61_90.balance, horizonFor(forecast, 90)!.projectedBalance);
  assert.equal(byKey.d1_30.receivables, forecast.buckets.find((bucket) => bucket.key === "d1_30")!.receivables);
});

test("an axis always includes zero so a negative balance is drawn below it", () => {
  const scale = niceScale([1200, -3400, 800]);
  assert.ok(scale.min <= -3400 && scale.max >= 1200);
  assert.ok(scale.ticks.includes(0));
  assert.deepEqual(niceScale([0, 0]), { min: 0, max: 1, ticks: [0, 1] });
});

test("spend rows keep the API order with zero and negative rows dropped, and shares come from the API", () => {
  const section = {
    total: "60.00",
    items: [
      { key: "b", name: "B", amount: "30.00", share: "50.00", entries: 2, isOther: false },
      { key: "z", name: "Z", amount: "0.00", share: "0.00", entries: 0, isOther: false },
      { key: "n", name: "N", amount: "-5.00", share: null, entries: 1, isOther: false },
      { key: "o", name: "Other", amount: "30.00", share: "50.00", entries: 4, isOther: true },
    ],
  };
  assert.deepEqual(spendRows(section).map((row) => row.key), ["b", "o"]);
  assert.equal(percent("33.97"), "34%");
  assert.equal(percent(null), null);
});

test("only month anomalies are marked on the trend; supplier anomalies and older months are listed without a marker", () => {
  const { trend, anomalies } = overview();
  assert.equal(anomalies.find((anomaly) => anomaly.kind === "supplier")?.month, "2026-10");
  const columns = trendColumns(trend, anomalies);
  assert.deepEqual(columns.map((column) => column.anomalies.length), [0, 0, 0, 0, 0, 1]);
  const older = { ...anomalies[1], id: "old", month: "2026-01" };
  assert.deepEqual(unplottedAnomalies(trend, [...anomalies, older]).map((anomaly) => anomaly.id), ["a1", "old"]);
});

test("fact values use the backend's wording, else read from their unit", () => {
  assert.equal(formatFact({ value: "3160.00", unit: "MYR", display: "RM 3,160.00" }), "RM 3,160.00");
  assert.match(formatFact({ value: "3160.00", unit: "MYR" }), /^RM\s3,160\.00$/);
  assert.equal(formatFact({ value: "12.5", unit: "percent" }), "12.5%");
  assert.equal(formatFact({ value: "3", unit: "count" }), "3");
  assert.equal(formatFact({ value: "12", unit: "days" }), "12 days");
  assert.equal(formatFact({ value: "n/a", unit: "MYR" }), "n/a");
});

test("only in-app paths the signed-in role can open become links", () => {
  // Audit 2026-11-29: a figure opens the report behind it (its own page since R2), with the figure's dates.
  assert.equal(resolveHref("/reports/profit-and-loss?fromDate=2026-11-01&toDate=2026-11-27", "/workspace"), "/workspace/reports?view=profit-and-loss&fromDate=2026-11-01&toDate=2026-11-27");
  assert.equal(resolveHref("/reports/balance-sheet?asOf=2026-11-27", "/workspace"), "/workspace/reports?view=balance-sheet&asOf=2026-11-27");
  assert.equal(resolveHref("/reports/ageing?type=payables&asOf=2026-11-27", "/company"), "/company/reports?view=payables-ageing&asOf=2026-11-27");
  assert.equal(resolveHref("/reports/ageing?type=receivables&asOf=2026-11-27", "/company"), "/company/reports?view=receivables-ageing&asOf=2026-11-27");
  assert.equal(resolveHref("/reports/unknown", "/company"), "/company/reports?view=catalog");
  assert.equal(resolveHref("/records", "/company"), "/company/records");
  assert.equal(resolveHref("/contacts/abc", "/workspace"), "/workspace/contacts/abc");
  assert.equal(resolveHref("/workspace/records", "/workspace"), "/workspace/records");
  for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/\\evil", "records/1", "", "/nowhere", "/company/users", null, undefined]) {
    assert.equal(resolveHref(bad, "/workspace"), null, String(bad));
  }
  assert.equal(resolveHref("/workspace/records", "/company"), null, "another role's area is not opened");
});

/* ---------- the response is reshaped, never invented ---------- */

test("missing or malformed fields become empty values instead of zeros", () => {
  const empty = normalizeOverview({ period: "2026-11", forecast: { openingBalance: "abc" }, trend: { months: [{ month: "2026-11", revenue: "1.00" }] } })!;
  assert.equal(empty.forecast.openingBalance, null);
  assert.equal(horizonFor(empty.forecast, 30), null);
  assert.deepEqual(empty.trend, []);
  assert.deepEqual(empty.spendBySupplier, { total: null, items: [] });
  assert.equal(normalizeOverview("nope"), null);
  assert.equal(normalizeCommentary(null), null);
});

test("the real response shape is read: buckets, horizons, spend sections, trend months, anomalies", () => {
  const data = overview();
  assert.equal(data.forecast.buckets.length, 5);
  assert.equal(data.forecast.horizons.length, 3);
  assert.equal(data.spendBySupplier.items[0].share, "36.81");
  assert.equal(data.spendByCategory.items[0].key, "a-5000");
  assert.equal(data.trend.length, 6);
  assert.equal(data.trend[5].partial, true);
  assert.equal(data.anomalies[0].subject, "Seladah Hardware Sdn Bhd");
  assert.match(data.forecast.basis ?? "", /^Projection from recorded due dates/);
});

/* ---------- empty and zero states ---------- */

test("unavailable key figures say so instead of showing RM 0.00", () => {
  const blank = normalizeOverview({ period: "2026-11" })!;
  const markup = html(createElement(KpiRow, { overview: blank }));
  assert.equal((markup.match(/Not available/g) ?? []).length, 4);
  assert.doesNotMatch(markup, /RM\s?0\.00/);
});

test("real key figures show the API values", () => {
  const data = overview();
  const markup = html(createElement(KpiRow, { overview: data }));
  assert.match(markup, /RM\s?38,250\.00/);
  assert.match(markup, new RegExp(`RM\\s?${horizonFor(data.forecast, 30)!.projectedBalance!.replace(/(\d)(?=(\d{3})+\.)/g, "$1,").replace(".", "\\.")}`));
  // Audit #7: the 30-day figures are labelled as slices, not as what is owed.
  assert.match(markup, /Bills due in the next 30 days/);
  assert.match(markup, /Invoices due in the next 30 days/);
  assert.match(markup, /A slice, not the total owed: open invoices due by 27 Dec 2026/);
  assert.match(markup, /Projected cash, 30 days/);
});

test("audit #7: Insights shows the shared owed figure with its basis, above the 30-day slices", () => {
  const data = overview();
  assert.equal(data.owed?.receivables.total, "37850.00");
  const markup = html(createElement(KpiRow, { overview: data }));
  assert.match(markup, /Customers owe/);
  assert.match(markup, /We owe suppliers/);
  assert.match(markup, /RM\s?37,850\.00/);
  assert.match(markup, /Posted balance at 27 Nov 2026, as on the balance sheet/);
  assert.match(markup, /Open invoices RM 38,350\.00 less RM 500\.00 received on account, not yet allocated\./);
  assert.ok(markup.indexOf("Customers owe") < markup.indexOf("Invoices due in the next 30 days"));
  // An older backend without the block: no owed tiles, nothing invented.
  const older = html(createElement(KpiRow, { overview: { ...data, owed: null } }));
  assert.doesNotMatch(older, /Customers owe/);
});

test("a forecast with nothing falling due says so, and a missing forecast does too", () => {
  const data = overview();
  const quiet = { ...data.forecast, buckets: data.forecast.buckets.map((bucket) => ({ ...bucket, receivables: "0.00", payables: "0.00" })) };
  assert.ok(forecastIsEmpty(quiet, 30));
  assert.match(html(createElement(ForecastChart, { forecast: quiet, days: 30 })), /No open invoices or bills have a recorded due date in the next 30 days/);
  const none = { ...data.forecast, openingBalance: null, buckets: [] };
  assert.match(html(createElement(ForecastChart, { forecast: none, days: 90 })), /No cash forecast is available/);
});

test("the forecast chart has its sentence, its key and the last period's figures; the drawing itself loads on demand", () => {
  const { forecast } = overview();
  const markup = html(createElement(ForecastChart, { forecast, days: 60 }));
  assert.equal(forecastSummary(forecast, 60), "Projected cash over the next 60 days from recorded due dates: RM\u00a038,250.00 now, RM\u00a033,039.25 at the end.");
  assert.match(markup, /Projected cash over the next 60 days from recorded due dates: RM\s38,250\.00 now/);
  assert.match(markup, /Receivables due/);
  assert.match(markup, /Payables due/);
  assert.match(markup, /31-60 days/, "the read-out starts on the last period with a balance");
  assert.match(markup, /RM\s9,800\.00 \(4 invoices\)/);
  assert.match(markup, /Show as table/);
  assert.match(markup, /aria-label="Loading the chart"/);
});

test("each table has the chart's own figures, as the API gave them", () => {
  const data = overview();
  const forecast = forecastTable(forecastColumns(data.forecast, 60), 60);
  assert.deepEqual(forecast.rows, [
    ["Bank and cash balance today", "—", "—", "RM\u00a038,250.00"],
    ["Already due", "RM\u00a03,150.00 (2 invoices)", "RM\u00a04,620.50 (3 bills)", "Counted in the 30-day figure"],
    ["1-30 days", "RM\u00a016,550.00 (6 invoices)", "RM\u00a017,350.00 (7 bills)", "RM\u00a035,979.50"],
    ["31-60 days", "RM\u00a09,800.00 (4 invoices)", "RM\u00a012,740.25 (5 bills)", "RM\u00a033,039.25"],
  ]);
  const spend = spendTable(spendRows(data.spendBySupplier), "Spend", "Supplier");
  assert.deepEqual(spend.columns.map((column) => column.label), ["Supplier", "Amount", "Share of spend", "Entries"]);
  assert.deepEqual(spend.rows[0], ["Seladah Hardware Sdn Bhd", "RM\u00a012,410.00", "36.8%", "14"]);
  assert.equal(spend.rows.length, 6);
  assert.deepEqual(spendTable(spendRows(data.spendByCategory), "Spend", "Category").rows[0], ["Purchases", "RM\u00a021,530.50", "63.9%"]);
  const trend = trendTable(trendColumns(data.trend, data.anomalies));
  assert.deepEqual(trend.rows[0], ["June 2026", "RM\u00a041,200.00", "RM\u00a029,850.00", "RM\u00a011,350.00", "None"]);
  assert.match(trend.rows[5].join("|"), /^November 2026 \(to date\)\|RM\s46,900\.00\|RM\s38,420\.00\|RM\s8,480\.00\|Expenses of RM\s38,420\.00/);
  for (const table of [forecast, spend, trend]) assert.ok(table.rows.every((row) => row.length === table.columns.length));
});

test("each sentence says what the chart shows, and invents nothing when a figure is missing", () => {
  const data = overview();
  assert.equal(trendSummary(trendColumns(data.trend, data.anomalies)),
    "Of the full months, net result was highest at RM\u00a013,830.00 in July 2026 and lowest at RM\u00a07,890.00 in October 2026; 1 flagged item is marked.");
  assert.equal(trendSummary(trendColumns(data.trend.slice(0, 1), [])), "Net result was RM\u00a011,350.00 in June 2026; 0 flagged items are marked.");
  assert.equal(spendSummary(spendRows(data.spendByCategory), "category"), "Purchases is the largest category, at RM\u00a021,530.50 (63.9% of spend).");
  assert.equal(spendSummary([{ key: "o", name: "Other", amount: "5.00", share: null, entries: null, isOther: true }], "supplier"),
    "Spend is not split by supplier for this month.");
  assert.equal(forecastSummary({ ...data.forecast, openingBalance: null, horizons: [] }, 30), "Projected cash over the next 30 days from recorded due dates.");
});

test("the bucket table lists every due-date bucket and the items with no due date", () => {
  const markup = html(createElement(BucketTable, { forecast: overview().forecast }));
  assert.match(markup, /Already due/);
  assert.match(markup, /After 90 days/);
  assert.match(markup, /No due date/);
  assert.match(markup, /RM\s?1,250\.00/);
});

test("zero spend shows an empty message for the supplier bars and the category donut", () => {
  const zero = { total: "0.00", items: [{ key: "z", name: "Nobody", amount: "0.00", share: null, entries: null, isOther: false }] };
  assert.match(html(createElement(SupplierBars, { section: zero, period: "2026-11" })), /No supplier spend is recorded for November 2026/);
  assert.match(html(createElement(SupplierBars, { section: { total: null, items: [] }, period: "2026-11" })), /No supplier spend/);
  assert.match(html(createElement(CategoryDonut, { section: zero, period: "2026-11" })), /No expenses are recorded for November 2026/);
});

test("supplier bars and the donut show real amounts and shares", () => {
  const bars = html(createElement(SupplierBars, { section: overview().spendBySupplier, period: "2026-11" }));
  assert.match(bars, /Seladah Hardware Sdn Bhd/);
  assert.match(bars, /RM\s?12,410\.00/);
  assert.match(bars, /36\.8% of spend/);
  assert.match(bars, /14 entries/);
  const donut = html(createElement(CategoryDonut, { section: overview().spendByCategory, period: "2026-11" }));
  assert.match(donut, /Purchases/);
  assert.match(donut, /RM\s?21,530\.50/);
  assert.equal((donut.match(/<li/g) ?? []).length, 5, "every category is in the list; none is merged");
});

test("a six-month trend with no activity shows an empty message", () => {
  const flat = ["2026-09", "2026-10", "2026-11"].map((month) => ({ month, revenue: "0.00", expenses: "0.00", net: "0.00", partial: false }));
  assert.match(html(createElement(TrendChart, { trend: flat, anomalies: [] })), /No posted sales or expenses in the last six months/);
  assert.match(html(createElement(TrendChart, { trend: [], anomalies: [] })), /No posted sales or expenses/);
});

test("the trend marks flagged months and shows each reason as text", () => {
  const { trend, anomalies } = overview();
  const markup = html(createElement(TrendChart, { trend, anomalies }));
  assert.match(markup, /1 flagged item is marked/, "the supplier anomaly in October gets no marker");
  assert.match(markup, /Flagged item/);
  assert.match(markup, /Expenses of RM 38,420\.00 in Nov 2026 is higher than the usual RM 31,020\.00/);
  assert.match(markup, /Month to date/);
  const list = html(createElement(AnomalyList, { anomalies }));
  assert.match(list, /far above its usual RM 1,500\.00/);
  assert.match(list, /Supplier spend/);
  assert.match(html(createElement(AnomalyList, { anomalies: [] })), /No flagged items in this window/);
});

/* ---------- commentary ---------- */

test("a template commentary carries the Template, not AI badge and an AI one carries AI draft", () => {
  const template = html(createElement(CommentaryBody, { commentary: commentary({ fallback: true }), base: BASE, onExplain: noop }));
  assert.match(template, /Template, not AI/);
  assert.doesNotMatch(template, /AI draft/);
  assert.match(template, /Same figures, fixed wording/);
  const ai = html(createElement(CommentaryBody, { commentary: commentary(), base: BASE, onExplain: noop }));
  assert.doesNotMatch(ai, /Template, not AI/);
  assert.match(ai, /AI draft/);
  assert.match(ai, /Review before sending/);
  assert.match(ai, /Month-end commentary/);
  assert.match(ai, /Explain this report/);
  assert.match(ai, /title="AI draft commentary\. Check it against the figures before you send it\."/, "the backend's own label stays on the badge");
});

test("the Explain button is hidden when the assistant is not offered", () => {
  const on = html(createElement(CommentaryBody, { commentary: commentary(), base: BASE, onExplain: noop }));
  assert.match(on, /Explain this report/);
  const off = html(createElement(CommentaryBody, { commentary: commentary(), base: BASE, onExplain: noop, canExplain: false }));
  assert.doesNotMatch(off, /Explain this report/);
  assert.match(off, /Month-end commentary/);
});

test("the commentary shows trend tiles, short inline figure pills and every figure behind one toggle", () => {
  const markup = html(createElement(CommentaryBody, { commentary: commentary(), base: BASE, onExplain: noop }));
  // Tiles: Sales, Expenses, Net result, Cash, each linking to its report.
  assert.equal((markup.match(/class="ins-tile is-/g) ?? []).length, 4);
  assert.match(markup, /<li class="ins-tile is-good"><a aria-label="Sales RM 46,900\.00, up RM 3,750\.00 · 8\.7% on October 2026 \(same days\), better for the business\. Open the source\."[^>]*href="\/workspace\/reports\?view=profit-and-loss[^"]*">/);
  assert.match(markup, /<strong class="ins-tile-value">RM 46,900<\/strong><span class="ins-tile-change is-good">[^<]*(<svg[\s\S]*?<\/svg>)?RM 3,750 · 8\.7%<\/span>/);
  assert.match(markup, /<li class="ins-tile is-bad"><a [^>]*aria-label="Expenses RM 38,420\.00, up RM 3,160\.00/);
  assert.match(markup, /<li class="ins-tile is-bad"><a [^>]*aria-label="Cash RM 38,250\.00, down RM 2,200\.70/);
  // Inline pills: a short value, with the full label and exact value on hover and focus.
  assert.match(markup, /<a class="fig-pill" data-tip="Sales this period: RM 46,900\.00" aria-label="Sales this period: RM 46,900\.00\. Open the source\." href="\/workspace\/reports\?view=profit-and-loss[^"]*">RM 46,900<\/a>/);
  assert.match(markup, /data-tip="Change in expense account 1 on last month: up RM 2,006\.00"[^>]*>RM 2,006<\/a>/, "a change says which way in its label");
  assert.doesNotMatch(markup, /ins-chip/, "no rows of long chips after each sentence");
  // Every figure, in a compact table behind one toggle.
  assert.match(markup, /<summary>Show all 25 figures<\/summary>/);
  assert.match(markup, /<th scope="row">Change in expense account 1 on last month<\/th><td><a [^>]*>up RM 2,006\.00/);
  assert.match(markup, /<th scope="row">Change in bank and cash balance on the comparison period end<\/th><td><a [^>]*>down RM 2,200\.70/);
  assert.doesNotMatch(markup, /href="\/reports/, "report paths are opened in this role's own Reports page");
});

test("a pill is drawn only for a figure the paragraph cites and whose value it printed; unsafe links stay text", () => {
  const stray = { ...commentary(), paragraphs: [{ text: "Only a stray citation.", factIds: ["missing"] }] };
  assert.doesNotMatch(html(createElement(CommentaryBody, { commentary: stray, base: BASE, onExplain: noop })), /fig-pill/);
  const unsafe = {
    ...commentary(),
    facts: [{ id: "f1", label: "Bad", value: "7", unit: "count", display: null, href: "javascript:alert(1)" }],
    paragraphs: [{ text: "There were 7 of them.", factIds: ["f1"] }],
  };
  const unsafeMarkup = html(createElement(CommentaryBody, { commentary: unsafe, base: BASE, onExplain: noop }));
  assert.doesNotMatch(unsafeMarkup, /href="javascript/);
  assert.match(unsafeMarkup, /<span class="fig-pill is-static" data-tip="Bad: 7" tabindex="0" aria-label="Bad: 7">7<\/span>/);
});

test("model text is rendered as plain text, never as markup", () => {
  const hostile = {
    ...commentary(),
    paragraphs: [{ text: "<img src=x onerror=alert(1)> **bold** [link](javascript:alert(2)) {{f1}} <b>tax is 0</b> <script>alert('h')</script>", factIds: [] }],
    label: "<i>label</i>",
  };
  const markup = html(createElement(CommentaryBody, { commentary: hostile, base: BASE, onExplain: noop }));
  assert.doesNotMatch(markup, /<img/);
  assert.doesNotMatch(markup, /<script/);
  assert.doesNotMatch(markup, /<b>/);
  assert.doesNotMatch(markup, /<i>label/);
  assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(markup, /\*\*bold\*\*/);
  assert.match(markup, /\{\{f1\}\}/);
});

test("with the AI features off the commentary card is not drawn at all", () => {
  const props = { loading: false, error: "", retry: noop, base: BASE, onExplain: noop };
  assert.equal(html(createElement(CommentarySection, { ...props, result: { status: "off" } })), "");
  assert.equal(html(createElement(CommentarySection, { ...props, result: { status: "off" }, loading: true })), "");
  const ready = html(createElement(CommentarySection, { ...props, result: { status: "ready", commentary: commentary() } }));
  assert.match(ready, /Month-end commentary/);
  assert.match(html(createElement(CommentarySection, { ...props, result: undefined, loading: true })), /aria-busy="true"/);
});

async function withFetch(response: () => Response, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => response()) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = original; }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("the loader treats a switched-off AI as off, keeps a template as a template, and other failures as errors", async () => {
  // AI_ASSIST off: the backend answers 200 with a template and fallbackReason "ai_disabled"
  await withFetch(() => json(mockCommentary("2026-11", { fallback: true, reason: "ai_disabled" })), async () => {
    assert.deepEqual(await getInsightsCommentary("2026-11"), { status: "off" });
  });
  await withFetch(() => json({ detail: "AI features are off." }, 503), async () => {
    assert.deepEqual(await getInsightsCommentary("2026-11"), { status: "off" });
  });
  await withFetch(() => json({ detail: "Not found" }, 404), async () => {
    assert.deepEqual(await getInsightsCommentary("2026-11"), { status: "off" });
  });
  await withFetch(() => json({ enabled: false }), async () => {
    assert.deepEqual(await getInsightsCommentary("2026-11"), { status: "off" });
  });
  await withFetch(() => json({ detail: "boom" }, 500), async () => {
    await assert.rejects(getInsightsCommentary("2026-11"), /boom/);
  });
  // AI on but the provider failed: a template, shown with its badge
  await withFetch(() => json(mockCommentary("2026-11", { fallback: true, reason: "provider_unavailable" })), async () => {
    const result = await getInsightsCommentary("2026-11");
    assert.equal(result.status, "ready");
    if (result.status === "ready") assert.equal(result.commentary.fallback, true);
  });
  await withFetch(() => json(mockCommentary("2026-11")), async () => {
    const result = await getInsightsCommentary("2026-11");
    assert.equal(result.status === "ready" && result.commentary.fallback, false);
  });
});
