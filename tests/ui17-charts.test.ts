// UI-17: the shared chart parts. What only a browser can show (the drawing, the keyboard, motion) is in
// tests/browser/ui17-charts.spec.ts and ui17-parts.spec.ts.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChartFrame, ChartKey, ChartReadout, DonutPlot, RankedBars, SeriesPlot, type ChartRow, type ChartTable } from "../src/components/common/charts";
import { rowColor } from "../src/components/common/charts/types";
// @ts-expect-error plain JavaScript module without types
import { CHART_LIMIT, compare, KB, OTHER_LIMIT } from "../scripts/route-size.mjs";

(globalThis as { React?: typeof React }).React = React;
const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
const name = (path: string) => relative(".", path).replaceAll("\\", "/");
const importing = (pattern: RegExp) => sources("src").filter((path) => pattern.test(readFileSync(path, "utf8"))).map(name).sort();

test("the chart library is reached one way only: on demand, through lazy.tsx", () => {
  assert.deepEqual(importing(/from "recharts/), ["src/components/common/charts/plots.tsx", "src/components/ui/chart.tsx"]);
  assert.deepEqual(importing(/(from |import\()"(@\/components\/ui|\.)\/chart"/), ["src/components/common/charts/plots.tsx"]);
  assert.deepEqual(importing(/import\("[^"]*\/plots"\)/), ["src/components/common/charts/lazy.tsx"]);
  assert.deepEqual(importing(/^import (?!type)[^;]*\/plots"/m), [], "no plain import, which would put the library in the page");
  assert.match(readFileSync("src/components/common/charts/lazy.tsx", "utf8"), /import type \{[^}]+\} from "\.\/plots"/, "only its types come in with the page");
  assert.doesNotMatch(readFileSync("src/components/common/ui/index.tsx", "utf8"), /common\/charts|\.\.\/charts/, "the shared component file does not export the charts");
});

test("the library is pinned to one exact version", () => {
  assert.equal(JSON.parse(readFileSync("package.json", "utf8")).dependencies.recharts, "3.8.0");
  assert.equal(JSON.parse(readFileSync("package-lock.json", "utf8")).packages["node_modules/recharts"].version, "3.8.0");
});

const table: ChartTable = { caption: "Sales", columns: [{ label: "Month" }, { label: "Sales", numeric: true }], rows: [["May 2026", "RM 10.00"]] };
const frame = (props: Partial<Parameters<typeof ChartFrame>[0]> = {}) =>
  html(createElement(ChartFrame, { title: "Sales by month", summary: "Sales rose.", table, ...props }, createElement("p", null, "the plot")));

test("the frame names the figure by its title and describes it by its sentence", () => {
  const markup = frame();
  const [, labelled, described] = markup.match(/<figure[^>]*aria-labelledby="([^"]+)" aria-describedby="([^"]+)"/)!;
  assert.match(markup, new RegExp(`<figcaption id="${labelled}"[^>]*>Sales by month<`));
  assert.match(markup, new RegExp(`<p id="${described}"[^>]*>Sales rose\\.<`));
  assert.match(markup, /aria-pressed="false"[^>]*>Show as table</);
  assert.match(markup, /the plot/);
  assert.match(frame({ showTitle: false }), /<figcaption[^>]*class="sr-only">Sales by month</, "a hidden title is still read out");
  assert.doesNotMatch(frame({ table: undefined }), /Show as table/);
});

test("the frame shows one state at a time: error, then loading, then empty, then the chart", () => {
  const error = frame({ error: "Sales could not be loaded.", loading: true, empty: "No sales yet.", onRetry: () => undefined });
  assert.match(error, /role="alert"/);
  assert.match(error, /Sales could not be loaded\./);
  assert.match(error, /Try again/);
  assert.doesNotMatch(error, /No sales yet|the plot|Loading/);
  const loading = frame({ loading: true, empty: "No sales yet.", height: 240 });
  assert.match(loading, /aria-label="Loading the chart"[^>]*style="height:240px"/);
  assert.doesNotMatch(loading, /No sales yet|the plot/);
  const empty = frame({ empty: "No sales yet." });
  assert.match(empty, /No sales yet\./);
  assert.doesNotMatch(empty, /the plot|Show as table|Sales rose/);
});

test("the read-out speaks as a whole, and the key tells series apart without colour", () => {
  const strip = html(createElement(ChartReadout, { label: "May 2026", items: [{ label: "Net result", value: "-RM 5.00", tone: "danger" }] }));
  assert.match(strip, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(strip, /text-danger[^>]*>-RM 5\.00</);
  const key = html(createElement(ChartKey, {
    series: [
      { key: "a", label: "Sales", kind: "bar", slot: 1 }, { key: "b", label: "Expenses", kind: "bar", slot: 2, mark: "hatch" },
      { key: "c", label: "Net", kind: "line", slot: 3, mark: "dash" },
    ],
    markers: "Flagged item",
  }));
  assert.match(key, /background:var\(--color-chart-1\)/);
  assert.match(key, /repeating-linear-gradient\(135deg, var\(--color-chart-2\)/);
  assert.match(key, /stroke-dasharray="5 3"/);
  assert.match(key, /Flagged item/);
});

test("rows are read as text before the drawing arrives, and a sixth colour is never made up", () => {
  const rows: ChartRow[] = Array.from({ length: 11 }, (_, index) => ({
    key: String(index), label: `Category ${index + 1}`, value: 11 - index, valueText: `RM ${11 - index}.00`, note: "9%", muted: index === 10,
  }));
  assert.deepEqual(rows.slice(0, 5).map(rowColor), [1, 2, 3, 4, 5].map((slot) => `var(--color-chart-${slot})`));
  assert.deepEqual(new Set(rows.slice(5).map((row, index) => rowColor(row, index + 5))), new Set(["var(--color-ink-faint)"]));
  assert.equal(rowColor({ ...rows[0], muted: true }, 0), "var(--color-ink-faint)", "Other is grey wherever it stands");
  const donut = html(createElement(DonutPlot, { rows, centre: "Expenses", active: null, onActive: () => undefined, label: "Spend by category" }));
  assert.equal((donut.match(/<li/g) ?? []).length, 11);
  assert.match(donut, /Expenses/);
  assert.match(html(createElement(DonutPlot, { rows, centre: "Expenses", active: "1", onActive: () => undefined, label: "Spend" })), /line-clamp-2[^>]*>Category 2</);
  const bars = html(createElement(RankedBars, { rows, label: "Spend by supplier" }));
  assert.match(bars, /<ol aria-label="Spend by supplier"/);
  assert.match(bars, /RM 11\.00/);
  assert.match(bars, /aria-hidden="true" data-slot="ranked-bars"/);
});

test("a plot holds its place while its code loads", () => {
  const props = { data: [{ label: "May", sales: 1 }], series: [], xKey: "label", domain: [0, 1] as [number, number], ticks: [0, 1], formatTick: String, active: 0, onActive: () => undefined, label: "Sales" };
  assert.match(html(createElement(SeriesPlot, props)), /h-\[250px\] @min-\[520px\]:h-\[300px\]/);
  assert.match(html(createElement(SeriesPlot, { ...props, height: 180 })), /style="height:180px"/);
  assert.match(html(createElement(SeriesPlot, props)), /aria-label="Loading the chart"/);
});

test("route-size: a chart route may grow by 130 KB, any other by 1 KB, and the library may never be in a first load", () => {
  const plain = { first: 1000, onDemand: 0, chart: false, chartInFirstLoad: false };
  const chart = { ...plain, chart: true };
  const one = (after: object) => compare({ "/a": plain }, { "/a": after })[0].over;
  assert.equal(KB, 1024);
  assert.equal(one({ ...chart, onDemand: CHART_LIMIT }), false);
  assert.equal(one({ ...chart, onDemand: CHART_LIMIT + 1 }), true);
  assert.equal(one({ ...plain, first: 1000 + OTHER_LIMIT }), false);
  assert.equal(one({ ...plain, first: 1001 + OTHER_LIMIT }), true);
  assert.equal(one({ ...chart, chartInFirstLoad: true }), true);
  assert.equal(compare({ "/a": plain }, { "/b": plain }).every((row: object & { over: boolean }) => "only" in row && !row.over), true);
});
