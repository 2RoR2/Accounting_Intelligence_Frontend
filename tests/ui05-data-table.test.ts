import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import React, { createElement, useState } from "react";
import { DataTable, type Column } from "../src/components/common/ui";
import {
  DEFAULT_PAGE_SIZE,
  FADE_ROWS,
  clampPage,
  columnDefs,
  columnKey,
  compareSortValues,
  nextFocusIndex,
  pageAfterResize,
  sameKeys,
} from "../src/components/common/ui/data-table-model";

// UI-05: DataTable on TanStack Table 9. The pure rules behind it, and its server-rendered markup.

type Row = { id: string; name: string; amount: number };
const rows: Row[] = Array.from({ length: 20 }, (_, index) => ({ id: `r${index + 1}`, name: `Synthetic ${index + 1}`, amount: index * 10 }));
const columns: Column<Row>[] = [
  { label: "Name", render: (row) => row.name, sortValue: (row) => row.name },
  { label: "Amount", render: (row) => String(row.amount) },
];
// tsx compiles JSX with the classic runtime; the shared UI kit relies on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
const html = (props: Partial<Parameters<typeof DataTable<Row>>[0]> = {}) =>
  renderToStaticMarkup(createElement(DataTable<Row>, { columns, rows, rowKey: (row) => row.id, ...props }));

test("pages: eight rows a page by default, the page kept inside the pages that exist", () => {
  assert.equal(DEFAULT_PAGE_SIZE, 8);
  assert.equal(clampPage(0, 0, 8), 0);
  assert.equal(clampPage(5, 20, 8), 2);
  assert.equal(clampPage(-1, 20, 8), 0);
  assert.equal(clampPage(1, 9, 8), 1);
  // A bigger page keeps the first row the reader was looking at on screen.
  assert.equal(pageAfterResize(3, 8, 25), 0);
  assert.equal(pageAfterResize(4, 8, 25), 1);
  assert.equal(pageAfterResize(1, 25, 8), 3);
});

test("sorting: numbers by size, text in reading order with numbers inside it by size", () => {
  assert.ok(compareSortValues(2, 10) < 0);
  assert.ok(compareSortValues("INV-2", "INV-10") < 0);
  assert.ok(compareSortValues("apple", "Banana") < 0);
  assert.equal(compareSortValues("a", "A"), 0);
  const order = ["2026-12-01", "2026-01-15", "2026-06-30"].sort(compareSortValues);
  assert.deepEqual(order, ["2026-01-15", "2026-06-30", "2026-12-01"]);
});

test("column definitions follow the labels and the sortable columns, not the render functions", () => {
  const key = columnKey(columns);
  assert.equal(key, columnKey([{ ...columns[0], render: () => "other" }, columns[1]]));
  assert.notEqual(key, columnKey([columns[0], { ...columns[1], sortValue: (row: Row) => row.amount }]));
  const defs = columnDefs(key, { columns });
  assert.equal(defs.length, 2);
  assert.equal((defs[0] as { enableSorting?: boolean }).enableSorting, true);
  assert.equal((defs[1] as { enableSorting?: boolean }).enableSorting, false);
  // An empty sort value is read as missing, so it goes last either way.
  const accessor = (defs[0] as unknown as { accessorFn: (row: unknown) => unknown }).accessorFn;
  const empty = columnDefs(columnKey([{ label: "Due", render: () => "", sortValue: () => "" }]), {
    columns: [{ label: "Due", render: () => "", sortValue: () => "" }],
  })[0] as unknown as { accessorFn: (row: unknown) => unknown; sortUndefined: string };
  assert.equal(accessor(rows[0]), "Synthetic 1");
  assert.equal(empty.accessorFn({}), undefined);
  assert.equal(empty.sortUndefined, "last");
});

test("cells use the render functions of the latest render, not the first", () => {
  // DataTable is called as a function, so its hooks belong to Page. Setting state while Page renders makes React
  // render it again with the same refs and memos, as a browser re-render does, and only the last output is kept.
  function Page() {
    const [names, setNames] = useState<Record<string, string>>({});
    if (!names.r1) setNames({ r1: "Loaded later" });
    return DataTable<Row>({
      columns: [{ label: "Name", render: (row) => names[row.id] ?? "Not loaded" }],
      rows: rows.slice(0, 1),
      rowKey: (row) => row.id,
    });
  }
  const page = renderToStaticMarkup(createElement(Page));
  assert.match(page, /<td>Loaded later<\/td>/);
  assert.doesNotMatch(page, /Not loaded/);
});

test("the fade arms only when the set of rows changes, and covers ten rows", () => {
  assert.equal(FADE_ROWS, 10);
  assert.equal(sameKeys(new Set(["a", "b"]), ["b", "a"]), true);
  assert.equal(sameKeys(new Set(["a", "b"]), ["a"]), false);
  assert.equal(sameKeys(new Set(["a", "b"]), ["a", "c"]), false);
  assert.equal(sameKeys(new Set(["a"]), ["a", "a"]), true);
});

test("the arrow keys, Home and End move between the row boxes and stop at the ends", () => {
  assert.equal(nextFocusIndex("ArrowDown", 0, 3), 1);
  assert.equal(nextFocusIndex("ArrowDown", 2, 3), 2);
  assert.equal(nextFocusIndex("ArrowUp", 0, 3), 0);
  assert.equal(nextFocusIndex("Home", 2, 3), 0);
  assert.equal(nextFocusIndex("End", 0, 3), 2);
  assert.equal(nextFocusIndex("Enter", 0, 3), undefined);
  assert.equal(nextFocusIndex("ArrowDown", 0, 0), undefined);
});

test("without the new options the table renders as before: 8 rows, no sort, size, selection or bar", () => {
  const plain = html({ columns: columns.map(({ label, render }) => ({ label, render })) });
  assert.equal((plain.match(/<tr>/g) ?? []).length, 1 + 8);
  assert.match(plain, /1–8<!-- --> <!-- -->of 20 results|1–8 of 20 results/);
  assert.doesNotMatch(plain, /aria-sort|Rows per page|type="checkbox"|data-table-bulk-bar|density-compact/);
  assert.match(plain, /<th scope="col">Name<\/th>/);
  assert.ok(plain.includes('class="table-scroll [&amp;_th]:sticky [&amp;_th]:top-0 [&amp;_th]:z-2"'));
});

test("the new options render: a sort button with aria-sort, page sizes, compact density and selection", () => {
  const full = html({
    pageSizes: [8, 25],
    density: "compact",
    selection: {
      selected: new Set(["r2"]),
      onToggle: () => {},
      onToggleAll: () => {},
      allSelected: false,
      allLabel: "Select all",
      label: (row) => `Select ${row.name}`,
      canSelect: (row) => row.id !== "r3",
      onClear: () => {},
      actions: createElement("button", { type: "button" }, "Act"),
    },
  });
  assert.match(full, /Clear selection/);
  assert.match(full, /aria-sort="none"[^>]*><button type="button"[^>]*>Name/);
  assert.match(full, /Rows per page<select/);
  assert.match(full, /class="table-scroll [^"]*density-compact"/);
  assert.match(full, /data-slot="data-table-bulk-bar"[^>]*><span role="status">1(<!-- -->)? selected/);
  assert.match(full, /aria-label="Select Synthetic 2"[^>]*checked=""/);
  // A row that may not be picked has no box; only one box is in the Tab order.
  assert.doesNotMatch(full, /Select Synthetic 3"/);
  assert.equal((full.match(/data-select-key="[^"]+"[^>]*tabindex="0"|tabindex="0"[^>]*data-select-key/g) ?? []).length, 1);
});

test("with selection on but nothing picked, the bar and its actions are not rendered; select-all still is", () => {
  const none = html({
    selection: {
      selected: new Set(),
      onToggle: () => {},
      onToggleAll: () => {},
      allSelected: false,
      allLabel: "Select all",
      label: (row) => `Select ${row.name}`,
      onClear: () => {},
      actions: createElement("button", { type: "button" }, "Act"),
    },
  });
  assert.doesNotMatch(none, /data-table-bulk-bar|>Act<|Clear selection/);
  assert.match(none, /aria-label="Select all"/);
});

test("the row fade uses @starting-style classes, the duration token and stops with reduced motion", () => {
  const source = readFileSync("src/components/common/ui/index.tsx", "utf8");
  assert.match(source, /starting:translate-y-1 starting:opacity-0/);
  assert.match(source, /duration-\(--duration-base\)/);
  assert.match(source, /motion-reduce:transition-none/);
  // Money is never moved by anything else: only rows that enter after a filter get the class.
  assert.match(source, /fade\.current && rowIndex < FADE_ROWS/);
});

test("UI-10: a row may carry content under it, across the whole table, and only when there is some", () => {
  const out = html({ rowBelow: (row) => (row.id === "r2" ? "Under the second row" : null) });
  assert.equal(out.split("data-row-below").length - 1, 1);
  assert.match(out, /<tr data-row-below="true"><td colSpan="2">Under the second row<\/td><\/tr>/i);
});

test("UI-10: a column's class is on its header and cells, so a phone can leave it out; the table takes a class too", () => {
  const out = html({ columns: [{ ...columns[0], className: "max-sm:hidden" }, columns[1]], className: "approval-table" });
  assert.match(out, /<th[^>]*class="max-sm:hidden"/);
  assert.match(out, /<td[^>]*class="max-sm:hidden"/);
  assert.match(out, /class="[^"]*table-scroll[^"]*approval-table/);
});
