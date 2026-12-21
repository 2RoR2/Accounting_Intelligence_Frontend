/** Commentary tiles and Ask visuals: figure pills, tile direction and colour, list-to-table and changes-to-bars. */
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;
import { figureInContext, segmentFigures, shortDayLabel, shortFigure, shortMonthLabel, type FigureRef } from "../src/features/common/figures/figures";
import { changeTone, factDirection, tileChange, trendTiles } from "../src/features/common/insights/commentary-logic";
import { normalizeCommentary, type CommentaryFact } from "../src/features/common/insights/insights-api";
import { mockCommentary } from "../src/features/common/insights/insights-mock";
import { answerPieces, answerVisual, changeChart, metricTone, normaliseAnswer, recordTable, totalLabel } from "../src/features/common/assistant/assistant-logic";
import { AnswerView } from "../src/features/common/assistant/answer-view";
import { mockAsk, mockTiming } from "../src/features/common/assistant/mock";
import type { AssistantAnswer, AssistantFact } from "../src/features/common/assistant/types";

const figure = (id: string, display: string, label = `Figure ${id}`): FigureRef => ({ id, label, display, href: null });
const fact = (id: string, label: string, value: string, unit = "MYR", href: string | null = "/workspace/reports"): AssistantFact => ({ id, label, value, unit, href });
const answer = (patch: Partial<AssistantAnswer>): AssistantAnswer => ({
  answer: "", facts: [], citations: [], refused: false, fallback: false, suggestions: [], auditId: null, toolsUsed: [], model: null,
  kind: "answer", capabilities: [], help: null, closest: [], visual: null, memory: null, sections: null, general: null, ...patch,
});

/* ---------- Figure pills ---------- */

test("a pill reads short: whole ringgit from RM 1,000, cents below, millions compact; anything else as sent", () => {
  assert.equal(shortFigure("RM 46,900.00"), "RM 46,900");
  assert.equal(shortFigure("RM 2,006.40"), "RM 2,006");
  assert.equal(shortFigure("RM 2,006.50"), "RM 2,007", "rounded, never cut off");
  assert.equal(shortFigure("-RM 2,200.70"), "-RM 2,201", "the sign is kept");
  assert.equal(shortFigure("RM 70.00"), "RM 70");
  assert.equal(shortFigure("RM 70.55"), "RM 70.55");
  assert.equal(shortFigure("RM 1,234,567.00"), "RM 1.23M");
  for (const plain of ["8.7%", "6", "3 days", "November 2026", "n/a", "RM n/a"]) assert.equal(shortFigure(plain), plain);
});

test("a negative amount after a 'down' word drops its minus sign; after an 'up' word or alone it keeps it", () => {
  assert.equal(figureInContext("-RM 2,200.70", "Income fell by "), "RM 2,200.70");
  assert.equal(figureInContext("-RM 2,200.70", "so net profit was down "), "RM 2,200.70");
  assert.equal(figureInContext("-RM 2,200.70", "Income rose by "), "-RM 2,200.70", "a contradiction is shown as sent, not hidden");
  assert.equal(figureInContext("-RM 2,200.70", "Expenses fell, and the net result was "), "-RM 2,200.70", "a down word in an earlier clause does not count");
  assert.equal(figureInContext("-RM 500.00", "The net result was "), "-RM 500.00");
  assert.equal(figureInContext("RM 500.00", "fell by "), "RM 500.00");
});

test("figures are found only where their own display stands alone in the text", () => {
  const segments = segmentFigures("Paid RM 1,000.00 on 2026-12-04; 4 bills; owed -RM 1,000.00.", [
    figure("a", "RM 1,000.00"), figure("b", "4"), figure("c", "12"), figure("d", "-RM 1,000.00"),
  ]);
  const placed = segments.flatMap((segment) => (segment.type === "figure" ? [`${segment.figure.id}:${segment.text}`] : []));
  assert.deepEqual(placed, ["a:RM 1,000.00", "b:4", "d:-RM 1,000.00"], "no '12' inside the date, and 'RM' does not claim the negative one");
  assert.equal(segments.map((segment) => segment.text).join(""), "Paid RM 1,000.00 on 2026-12-04; 4 bills; owed -RM 1,000.00.", "no text is lost or added");
  // Two figures with the same printed value go to the text in the server's order of use.
  const twice = segmentFigures("RM 5.00 and RM 5.00", [figure("x", "RM 5.00"), figure("y", "RM 5.00")]);
  assert.deepEqual(twice.flatMap((segment) => (segment.type === "figure" ? [segment.figure.id] : [])), ["x", "y"]);
  assert.deepEqual(segmentFigures("Nothing here", [figure("z", "RM 9.00")]), [{ type: "text", text: "Nothing here" }]);
});

test("month and day labels are short and leave anything else alone", () => {
  assert.equal(shortMonthLabel("2026-10"), "Oct 2026");
  assert.equal(shortDayLabel("2026-12-04"), "04 Dec");
  assert.equal(shortMonthLabel("October"), "October");
});

/* ---------- Trend tiles ---------- */

test("tile colour follows what is good for the business: expenses down is good, sales down is bad", () => {
  assert.equal(changeTone("up", true), "good");
  assert.equal(changeTone("down", true), "bad");
  assert.equal(changeTone("down", false), "good", "expenses down");
  assert.equal(changeTone("up", false), "bad", "expenses up");
  assert.equal(changeTone("flat", true), "neutral");
  assert.equal(changeTone(null, false), "neutral");
  assert.equal(factDirection({ value: "-2200.70" }), "down", "from the sign when the backend sent no direction");
  assert.equal(factDirection({ value: "3750.00", direction: "down" }), "down", "the backend's direction wins");
  assert.equal(factDirection({ value: "0.00" }), "flat");
});

test("tiles come from the backend's facts in a fixed order, and only for figures it sent", () => {
  const commentary = normalizeCommentary(mockCommentary("2026-11"))!;
  const tiles = trendTiles(commentary);
  assert.deepEqual(tiles.map((tile) => [tile.key, tile.direction, tile.tone]), [
    ["sales", "up", "good"], ["expenses", "up", "bad"], ["net", "up", "good"], ["cash", "down", "bad"],
  ]);
  assert.equal(tileChange(tiles[0]), "RM 3,750.00 · 8.7%");
  assert.equal(tileChange(tiles[0], shortFigure), "RM 3,750 · 8.7%");
  assert.equal(tiles[0].versus, "October 2026 (same days)");
  // Expenses that fell are good news; a tile with no current figure is not drawn.
  const facts: CommentaryFact[] = [
    { id: "f1", label: "Expenses this period", value: "30000.00", unit: "MYR", display: "RM 30,000.00", href: null },
    { id: "f2", label: "Change in expenses on the comparison period", value: "-1200.00", unit: "MYR", display: "RM 1,200.00", href: null, direction: "down" },
    { id: "f3", label: "Change in sales on the comparison period", value: "500.00", unit: "MYR", display: "RM 500.00", href: null, direction: "up" },
  ];
  const fell = trendTiles({ facts });
  assert.deepEqual(fell.map((tile) => [tile.key, tile.tone]), [["expenses", "good"]]);
  assert.equal(tileChange(fell[0]), "RM 1,200.00", "unsigned: the arrow and colour say which way");
  assert.equal(tileChange({ change: facts[1], percent: null, direction: "flat" }), "No change");
});

/* ---------- Ask: lists become a table ---------- */

const BILLS = [
  fact("f1", "Bills due in the next 7 days", "3", "count"),
  fact("f2", "Total of bills due in the next 7 days", "9300.50", "MYR"),
  fact("f3", "Seladah Utilities BILL-0231, due 2026-12-01", "4810.50", "MYR", "/workspace/purchases/a"),
  fact("f4", "Kedai Ah Seng & Sons no number, due 2026-12-02", "490.00", "MYR", "/workspace/records/b"),
  fact("f5", "Overdue: Borneo Office Supplies BOS-552, due 2026-11-20", "4000.00", "MYR", null),
];

test("record facts become rows (party, number, due date, amount, link) with the server's own total", () => {
  const table = recordTable(BILLS)!;
  assert.deepEqual(table.rows.map((row) => [row.party, row.number, row.due, row.overdue, row.fact.id]), [
    ["Seladah Utilities", "BILL-0231", "2026-12-01", false, "f3"],
    ["Kedai Ah Seng & Sons", null, "2026-12-02", false, "f4"],
    ["Borneo Office Supplies", "BOS-552", "2026-11-20", true, "f5"],
  ]);
  assert.deepEqual(table.totals.map((item) => item.id), ["f2"], "the total is the server's figure, never summed here");
  assert.deepEqual(table.counts.map((item) => item.id), ["f1"]);
  assert.equal(totalLabel("Total of bills due in the next 7 days"), "Total due in the next 7 days");
  // contact_balance words its rows "<contact>: <number>, due <date>".
  assert.deepEqual(recordTable([fact("f1", "Acme Sdn Bhd: INV-104, due 2026-12-09", "120.00")])!.rows.map((row) => [row.party, row.number]), [["Acme Sdn Bhd", "INV-104"]]);
  assert.equal(recordTable([fact("f1", "Total income", "100.00")]), null);
});

test("a list answer renders a compact table with a total row and links on each amount", () => {
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: "You have 3 bills due, together RM 9,300.50.", facts: BILLS }) }));
  assert.match(html, /<table class="ask-table"><caption>Bills due in the next 7 days: 3<\/caption>/);
  assert.match(html, /<th scope="row"><span class="ask-party">Seladah Utilities<\/span><small>BILL-0231<\/small><\/th><td>01 Dec<\/td><td class="num"><a [^>]*href="\/workspace\/purchases\/a">RM 4,810\.50/);
  assert.match(html, /<tr class="is-overdue">[\s\S]*?<span class="ask-tag">Overdue<\/span>20 Nov/);
  assert.match(html, /<tfoot><tr><th scope="row" colSpan="2">Total due in the next 7 days<\/th><td class="num"><a [^>]*>RM 9,300\.50/);
  assert.match(html, /<span title="Overdue: Borneo Office Supplies BOS-552, due 2026-11-20: RM 4,000\.00">RM 4,000\.00<\/span>/, "no link when the server sent none");
});

/* ---------- Ask: period comparisons become bars ---------- */

const CHANGES = [
  fact("f3", "Income, 2026-10", "49101.40"),
  fact("f4", "Income, 2026-11", "46900.70"),
  fact("f5", "Change in income, 2026-10 to 2026-11", "-2200.70"),
  fact("f8", "Change in expenses, 2026-10 to 2026-11", "3160.00"),
  fact("f12", "Change in expense account 5000 Purchases, 2026-10 to 2026-11", "-1580.35"),
];

test("change facts become bars: direction, good or bad, and length relative to the largest change", () => {
  const chart = changeChart(CHANGES)!;
  assert.equal(chart.from, "2026-10");
  assert.equal(chart.to, "2026-11");
  assert.deepEqual(chart.bars.map((bar) => [bar.metric, bar.direction, bar.tone, Number(bar.width.toFixed(3))]), [
    ["Income", "down", "bad", 0.696], ["Expenses", "up", "bad", 1], ["Purchases", "down", "good", 0.5],
  ]);
  assert.deepEqual([chart.bars[0].before?.id, chart.bars[0].after?.id], ["f3", "f4"]);
  assert.equal(chart.bars[1].before, null, "no month figure is made up when the server did not send one");
  assert.equal(metricTone("net profit", "up"), "good");
  assert.equal(metricTone("something else", "up"), "neutral");
  assert.equal(changeChart([fact("f1", "Total income", "100.00")]), null);
});

test("an explain answer draws the bars, and 'fell by -RM' reads 'fell by RM' in the text", () => {
  const text = "Income fell by -RM 2,200.70 and expenses rose by RM 3,160.00.";
  const pieces = answerPieces(text, CHANGES);
  assert.deepEqual(pieces.flatMap((piece) => (piece.type === "fact" ? [`${piece.fact.id}:${piece.shown}`] : [])), ["f5:RM 2,200.70", "f8:RM 3,160.00"]);
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: text, facts: CHANGES }) }));
  assert.match(html, /<figure class="ask-visual ask-bars"><figcaption>Change, Oct 2026 → Nov 2026<\/figcaption>/);
  assert.match(html, /<li class="is-bad"><div class="ask-bar-head"><span title="Change in income, 2026-10 to 2026-11">Income<\/span>/);
  assert.match(html, /<div class="ask-bar-track is-down" aria-hidden="true"><i style="width:34\.8%"><\/i><\/div><small>RM 49,101 → RM 46,901<\/small>/);
  assert.match(html, /fell by <\/span><a class="fig-pill" data-tip="Change in income, 2026-10 to 2026-11: -RM 2,200\.70"[^>]*>RM 2,201<\/a>/, "the exact signed value stays in the label");
  assert.doesNotMatch(html, /fell by <\/span><a [^>]*>-RM/);
});

test("a single-figure answer is one big number; anything else picks the table, then bars, then nothing", () => {
  const one = [fact("f1", "Net profit (recorded tax excluded)", "96240.00"), fact("f2", "Period start", "2026-01-01", "date")];
  assert.deepEqual(answerVisual(answer({ facts: one })), { kind: "figure", fact: one[0] });
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: "Net profit is RM 96,240.00.", facts: one }) }));
  assert.match(html, /<div class="ask-visual ask-big"><span>Net profit \(recorded tax excluded\)<\/span><strong><a [^>]*>RM 96,240\.00/);
  assert.equal(answerVisual(answer({ facts: BILLS }))?.kind, "table");
  assert.equal(answerVisual(answer({ facts: CHANGES }))?.kind, "bars");
  assert.equal(answerVisual(answer({ facts: [fact("a", "Cash", "1.00"), fact("b", "Due", "2.00")] })), null);
  assert.equal(answerVisual(answer({ facts: one, refused: true })), null);
});

test("the mock's three demo answers map to a table, bars and a refusal card", async () => {
  mockTiming.scale = 0;
  const bills = normaliseAnswer(await mockAsk("Which bills are due next week?", { page: "dashboard" }, "1"));
  assert.equal(answerVisual(bills)?.kind, "table");
  const explain = normaliseAnswer(await mockAsk("Explain this report", { page: "insights", period: "2026-11" }, "1"));
  assert.equal(answerVisual(explain)?.kind, "bars");
  const refused = normaliseAnswer(await mockAsk("Pay the Seladah bill now", {}, "1"));
  assert.equal(refused.refused, true);
  assert.match(renderToStaticMarkup(createElement(AnswerView, { answer: refused })), /ask-refusal-line/);
});
