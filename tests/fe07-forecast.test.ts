import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChartKey, type ChartSeries } from "../src/components/common/charts";
import { getForecast, normalizeForecast, type WeeklyForecast, type WeeklyView } from "../src/features/common/insights/insights-api";
import {
  firstLowWeek, fromSen, hasChanges, NO_CHANGES, readMinimum, toSen, weekIndex, weeklyBasis, weeklyIsEmpty, weeklyParties, weeklyPicture,
  weeklySummary, weeklyTable, type Scenario, type WeeklyPicture,
} from "../src/features/common/insights/insights-data";
import { mockForecast } from "../src/features/common/insights/insights-mock";

// FE-07: the weekly forecast's figures and what-ifs, without a browser. Synthetic data only.
type Raw = ReturnType<typeof mockForecast>;
const read = (raw: unknown = mockForecast()): WeeklyForecast => normalizeForecast(raw)!;
const closings = (picture: WeeklyPicture) => picture.columns.map((column) => fromSen(column.closing));
const change = (part: Partial<Scenario>): Scenario => ({ ...NO_CHANGES, ...part });
const key = (forecast: WeeklyForecast, name: string) => forecast.items.find((item) => item.party === name)!.partyKey!;
const VIEWS: WeeklyView[] = ["committed", "expected"];

/** What each week should hold, worked out again from the items alone. */
function fromItems(forecast: WeeklyForecast, dateOf: (item: WeeklyForecast["items"][number]) => string | null) {
  let balance = toSen(forecast.openingBalance);
  return Array.from({ length: 13 }, (_, week) => {
    for (const item of forecast.items) {
      const date = dateOf(item);
      if (date && weekIndex(forecast.asOf, date, 13) === week) balance += item.direction === "in" ? toSen(item.amount) : -toSen(item.amount);
    }
    return fromSen(balance);
  });
}
const plus = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

test("amounts are whole sen, both ways, with no floating point", () => {
  for (const text of ["0.00", "0.01", "-0.01", "1234567890123.45", "-86050.10"]) assert.equal(fromSen(toSen(text)), text);
  assert.equal(fromSen(toSen("0.10") + toSen("0.20")), "0.30");
  assert.throws(() => toSen("1e3"));
});

test("a date falls in the backend's week: past in the first, day 90 in the last, day 91 in none, across a year end", () => {
  assert.equal(weekIndex("2026-12-15", "2026-11-01", 13), 0);
  assert.equal(weekIndex("2026-12-15", "2026-12-21", 13), 0);
  assert.equal(weekIndex("2026-12-15", "2026-12-22", 13), 1);
  assert.equal(weekIndex("2026-12-15", "2027-01-05", 13), 3);
  assert.equal(weekIndex("2026-12-15", "2027-03-15", 13), 12);
  assert.equal(weekIndex("2026-12-15", "2027-03-16", 13), null);
});

test("with no changes every figure is the backend's own, and the items of each week add up to it", () => {
  const raw = mockForecast();
  const forecast = read(raw);
  for (const view of VIEWS) {
    const picture = weeklyPicture(forecast, view, NO_CHANGES);
    const buckets = raw.lines[view].buckets as Array<Record<string, unknown>>;
    assert.equal(picture.columns.length, 13);
    picture.columns.forEach((column, index) => {
      assert.equal(fromSen(column.moneyIn), buckets[index].moneyIn);
      assert.equal(fromSen(column.moneyOut), buckets[index].moneyOut);
      assert.equal(fromSen(column.closing), buckets[index].closingBalance);
      assert.equal(column.recorded, column.closing);
      assert.equal(column.low === null ? undefined : fromSen(column.low), buckets[index].closingLow);
      assert.equal(column.high === null ? undefined : fromSen(column.high), buckets[index].closingHigh);
      for (const direction of ["in", "out"] as const) {
        const sum = column.items.filter(({ item }) => item.direction === direction).reduce((total, { item }) => total + toSen(item.amount), 0n);
        assert.equal(sum, direction === "in" ? column.moneyIn : column.moneyOut);
      }
    });
    // The page's own week of each item is the backend's.
    raw.items.forEach((item) => {
      const week = view === "committed" ? item.committedWeek : item.expectedWeek;
      const found = picture.columns.find((column) => column.items.some((entry) => entry.item.id === item.id));
      assert.equal(found?.week ?? null, week, `${view} ${item.id}`);
    });
  }
  assert.equal(new Set(weeklyPicture(forecast, "committed", NO_CHANGES).columns.map((column) => column.label)).size, 13);
});

test("leaving one invoice out lowers the balance by exactly its amount from its week on, and putting it back restores it", () => {
  const forecast = read();
  const item = forecast.items.find((entry) => entry.documentNumber === "INV-0045")!;
  const before = weeklyPicture(forecast, "committed", NO_CHANGES);
  const after = weeklyPicture(forecast, "committed", change({ leftOut: [item.id] }));
  const week = weekIndex(forecast.asOf, item.dueDate!, 13)!;
  after.columns.forEach((column, index) => {
    assert.equal(before.columns[index].closing - column.closing, index >= week ? toSen(item.amount) : 0n);
    assert.equal(column.recorded, before.columns[index].closing);
  });
  const row = after.columns[week].items.find((entry) => entry.item.id === item.id)!;
  assert.equal(row.leftOut, true, "it stays in its week, so it can be put back");
  assert.deepEqual(closings(weeklyPicture(forecast, "committed", NO_CHANGES)), closings(before));
});

test("a customer 30 days late and a supplier 14 days later count from the due date in both views", () => {
  const forecast = read();
  const customer = key(forecast, "Syarikat Pelanggan Contoh Sdn Bhd");
  const supplier = key(forecast, "Sampel Supplies Sdn Bhd");
  const scenario = change({ lateCustomers: [customer], laterSuppliers: [supplier] });
  for (const view of VIEWS) {
    const usual = (item: WeeklyForecast["items"][number]) => (view === "committed" ? item.dueDate : item.expectedDate);
    assert.deepEqual(closings(weeklyPicture(forecast, view, scenario)), fromItems(forecast, (item) =>
      item.partyKey === customer && item.dueDate ? plus(item.dueDate, 30) : item.partyKey === supplier && item.dueDate ? plus(item.dueDate, 14) : usual(item)));
  }
});

test("a regular bill's delay counts from its usual bill day, and it is on the payment-history view only", () => {
  const forecast = read();
  const landlord = key(forecast, "Contoh Realty Sdn Bhd");
  const scenario = change({ laterSuppliers: [landlord] });
  assert.deepEqual(closings(weeklyPicture(forecast, "committed", scenario)), closings(weeklyPicture(forecast, "committed", NO_CHANGES)));
  assert.deepEqual(closings(weeklyPicture(forecast, "expected", scenario)), fromItems(forecast, (item) =>
    item.partyKey === landlord ? plus(item.expectedDate!, 14) : item.expectedDate));
  assert.ok(!weeklyParties(forecast, "out", "committed").some((party) => party.key === landlord));
  assert.ok(weeklyParties(forecast, "out", "expected").some((party) => party.key === landlord));
});

test("an item moved past week thirteen leaves the weeks and is counted as later", () => {
  const forecast = read();
  const before = weeklyPicture(forecast, "committed", NO_CHANGES);
  const after = weeklyPicture(forecast, "committed", change({ lateCustomers: [key(forecast, "Restoran Sampel Bersatu")] }));
  // INV-0056 is due on day 66: thirty days later is day 96.
  assert.equal(after.later.count, before.later.count + 1);
  assert.equal(after.later.moneyIn - before.later.moneyIn, toSen("5200.00"));
  assert.ok(!after.columns.some((column) => column.items.some(({ item }) => item.documentNumber === "INV-0056")));
  assert.equal(before.columns[12].closing - after.columns[12].closing, toSen("5200.00"));
});

test("the band moves with the changes and always holds the balance", () => {
  const forecast = read();
  const customer = key(forecast, "Kedai Contoh Enterprise");
  const item = forecast.items.find((entry) => entry.documentNumber === "INV-0047")!;
  for (const scenario of [NO_CHANGES, change({ lateCustomers: [customer] }), change({ leftOut: [item.id] }), change({ lateCustomers: [customer], leftOut: [item.id] })]) {
    const picture = weeklyPicture(forecast, "expected", scenario);
    for (const column of picture.columns) assert.ok(column.low! <= column.closing && column.closing <= column.high!, `week ${column.week}`);
    const late = (entry: typeof item, date: string | null) =>
      scenario.leftOut.includes(entry.id) ? null : scenario.lateCustomers.includes(entry.partyKey!) && entry.dueDate ? plus(entry.dueDate, 30) : date;
    assert.deepEqual(picture.columns.map((column) => fromSen(column.low!)), fromItems(forecast, (entry) => late(entry, entry.direction === "in" ? entry.lateDate : entry.earlyDate)));
    assert.deepEqual(picture.columns.map((column) => fromSen(column.high!)), fromItems(forecast, (entry) => late(entry, entry.direction === "in" ? entry.earlyDate : entry.lateDate)));
  }
});

test("changes never alter the response they started from", () => {
  const forecast = read();
  const copy = structuredClone(forecast);
  weeklyPicture(forecast, "expected", change({ lateCustomers: weeklyParties(forecast, "in", "expected").map((party) => party.key), leftOut: [forecast.items[0].id] }));
  assert.deepEqual(forecast, copy);
  assert.equal(hasChanges(NO_CHANGES), false);
});

test("the warning is the first week strictly under the minimum: equal is not under, one sen under is", () => {
  const forecast = read();
  const picture = weeklyPicture(forecast, "committed", NO_CHANGES);
  const lowest = picture.columns.reduce((least, column) => (column.closing < least.closing ? column : least));
  assert.equal(firstLowWeek(picture, forecast.openingBalance, null), null);
  assert.equal(firstLowWeek(picture, forecast.openingBalance, lowest.closing), null);
  const low = firstLowWeek(picture, forecast.openingBalance, lowest.closing + 1n)!;
  assert.equal(low.index, picture.columns.findIndex((column) => column.closing === lowest.closing));
  assert.equal(low.shortfall, 1n);
  assert.equal(low.openingBelow, false);
  assert.equal(firstLowWeek(picture, forecast.openingBalance, toSen("99999999.00"))!.openingBelow, true);
});

test("a typed minimum is read exactly, or refused", () => {
  assert.equal(readMinimum(""), null);
  assert.equal(readMinimum("  "), null);
  assert.equal(readMinimum("0"), 0n);
  assert.equal(readMinimum("RM 30,000.50"), 3000050n);
  assert.equal(readMinimum("5000.5"), 500050n);
  for (const bad of ["-1", "1.234", "abc", "1e5", "3,00", "1.", ".5", "1234567890123"]) assert.equal(readMinimum(bad), "invalid", bad);
});

test("one unreadable figure, date or item refuses the whole forecast instead of leaving it out", () => {
  const broken = (edit: (raw: Raw) => void) => { const raw = structuredClone(mockForecast()); edit(raw); return normalizeForecast(raw); };
  assert.ok(broken(() => undefined));
  assert.equal(normalizeForecast(null), null);
  assert.equal(normalizeForecast({}), null);
  assert.equal(broken((raw) => { raw.lines.committed.buckets.pop(); }), null);
  assert.equal(broken((raw) => { raw.lines.committed.buckets[3].closingBalance = "NaN"; }), null);
  assert.equal(broken((raw) => { raw.items[2].amount = "12.345"; }), null);
  assert.equal(broken((raw) => { raw.items[2].dueDate = "soon"; }), null);
  assert.equal(broken((raw) => { raw.kind = "prediction"; }), null);
});

test("the sentence, the table and the basis say what the figures are", () => {
  const forecast = read();
  const picture = weeklyPicture(forecast, "committed", NO_CHANGES);
  assert.match(weeklySummary(forecast, picture, null, null), /^On recorded due dates, the bank and cash balance goes from RM\s38,250\.00 on 27 Nov 2026 to a projected RM\s.+ on 25 Feb 2027\.$/);
  assert.match(weeklySummary(forecast, picture, null, 0n), /No week closes under your minimum\.$/);
  for (const view of VIEWS) for (const changed of [true, false]) {
    const table = weeklyTable(weeklyPicture(forecast, view, NO_CHANGES), changed, null);
    assert.equal(table.rows.length, 13);
    assert.ok(table.rows.every((row) => row.length === table.columns.length));
  }
  const basis = weeklyBasis(forecast, picture).join(" ");
  assert.match(basis, /9 open invoices and 6 open bills/);
  assert.match(basis, /34 settled invoices and 21 settled bills, and adds 3 regular bills not yet billed/);
  assert.match(basis, /usual bill day, not its usual payment day/);
  assert.match(basis, /the day a payment was entered/);
  assert.match(basis, /no due date is recorded: RM\s1,250\.00 in and RM\s860\.50 out/);
  assert.match(basis, /falls after 25 Feb 2027: RM\s2,400\.00 in/);
});

test("nothing due is an empty forecast, not a row of zeros", () => {
  const raw = mockForecast();
  const bare = { ...raw, items: [], lines: Object.fromEntries(VIEWS.map((view) => [view, { ...raw.lines[view],
    buckets: raw.lines[view].buckets.map((bucket) => ({ ...bucket, moneyIn: "0.00", moneyOut: "0.00", closingBalance: "38250.00", closingLow: "38250.00", closingHigh: "38250.00" })) }])) };
  assert.ok(weeklyIsEmpty(weeklyPicture(read(bare), "committed", NO_CHANGES)));
  assert.ok(!weeklyIsEmpty(weeklyPicture(read(), "committed", NO_CHANGES)));
});

test("the request is one GET with nothing the person tried in it", async (t) => {
  const calls: Array<[string, string]> = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    calls.push([init?.method ?? "GET", String(url)]);
    return new Response(JSON.stringify(mockForecast()), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  assert.equal((await getForecast()).items.length, 18);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "GET");
  assert.match(calls[0][1], /\/api\/agents\/forecast$/);
});

(globalThis as { React?: typeof React }).React = React;

test("the chart key shows a band and a dashed limit only when they are asked for", () => {
  const line: ChartSeries = { key: "closing", label: "Closing balance", kind: "line", slot: 3 };
  const plain = renderToStaticMarkup(createElement(ChartKey, { series: [line] }));
  assert.equal((plain.match(/<li /g) ?? []).length, 1);
  assert.doesNotMatch(plain, /opacity-30|color-warn\)" strokeWidth/);
  const full = renderToStaticMarkup(createElement(ChartKey, {
    series: [{ key: "range", label: "Usual range", kind: "band", slot: 3 }, line], limit: "Minimum balance", markers: "Below the minimum",
  }));
  assert.match(full, /opacity-30" style="background:var\(--color-chart-3\)"><\/i>Usual range/);
  assert.match(full, /stroke="var\(--color-warn\)"[^>]*stroke-dasharray="5 3"><\/line><\/svg>Minimum balance/);
  assert.match(full, /Below the minimum/);
});

test("the band, the limit and picking are extras: a chart that does not ask for them has none of their parts", () => {
  const plots = readFileSync("src/components/common/charts/plots.tsx", "utf8");
  assert.match(plots, /limit\?: number;/);
  assert.match(plots, /onPick\?: \(index: number\) => void;/);
  assert.match(plots, /\{limit !== undefined && \(/);
  assert.match(plots, /\{onPick && <Picks /);
  assert.match(plots, /const pickByKey = onPick && /);
});
