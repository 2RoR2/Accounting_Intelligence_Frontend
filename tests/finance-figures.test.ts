/** Finance polish: money and number components render tabular, right-aligned figures; colours carry one meaning. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the shared UI kit relies on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { Badge, DataTable, Money, StatCard, badgeTone, columnClass } from "../src/components/common/ui";
import { moneyClass, numericColumn } from "../src/lib/figures";
import { bankLineNeedsAttention } from "../src/features/common/money/allocation-logic";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const css = readFileSync(new URL("../src/styles/finance.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");

test("Money renders a tabular, right-alignable figure that never wraps", () => {
  const out = html(createElement(Money, { value: "1234.5" }));
  assert.match(out, /class="money num"/);
  assert.match(out, /1,234\.50/);
  // Signed: clay for a negative, green for a positive change; plain balances stay uncoloured.
  assert.match(html(createElement(Money, { value: -20, signed: true })), /class="money num fin-negative"/);
  assert.match(html(createElement(Money, { value: 20, signed: true })), /class="money num fin-positive"/);
  assert.doesNotMatch(html(createElement(Money, { value: -20 })), /fin-negative/);
  // A missing figure shows a dash, still in the number column.
  assert.match(html(createElement(Money, { value: null })), /class="money num">—</);
  assert.equal(moneyClass(0, { signed: true }), "money num");
});

test("the number classes are tabular and right-aligned in the stylesheet loaded last", () => {
  assert.match(css, /\.num,[\s\S]*?\.money\s*\{\s*font-variant-numeric:\s*tabular-nums lining-nums;/);
  assert.match(css, /:is\(td, th\)\.num[\s\S]*?\{\s*text-align:\s*right !important;/);
  assert.match(css, /\.app-shell,\s*\n\.num/, "every figure inside the app uses tabular digits");
  const imports = [...layout.matchAll(/import "@\/styles\/([a-z-]+)\.css";/g)].map((m) => m[1]);
  assert.equal(imports.at(-1), "finance", "finance.css loads after the older layers it overrides");
});

test("DataTable right-aligns amount, count and percentage columns and leaves labels left", () => {
  type Row = { id: string; name: string; amount: string; count: number };
  const out = html(createElement(DataTable<Row>, {
    rows: [{ id: "1", name: "Ah Seng Hardware", amount: "120.00", count: 3 }],
    rowKey: (row) => row.id,
    columns: [
      { label: "Contact", render: (row) => row.name },
      { label: "Outstanding", render: (row) => row.amount },
      { label: "Entries", render: (row) => row.count },
      { label: "Note", render: () => "12 Jan", align: "right" },
      { label: "Action", render: () => "Open" },
    ],
  }));
  assert.match(out, /<th scope="col">Contact<\/th>/);
  assert.match(out, /<th scope="col" class="num">Outstanding<\/th>/);
  assert.match(out, /<th scope="col" class="num">Entries<\/th>/);
  assert.match(out, /<th scope="col" class="num">Note<\/th>/, "an explicit align wins");
  assert.match(out, /<td class="num">120\.00<\/td>/);
  assert.match(out, /<td>Ah Seng Hardware<\/td>/);
  assert.match(out, /<th scope="col" class="table-action-cell">Action<\/th>/);
  assert.equal(columnClass({ label: "Amount", render: () => null, align: "left" }), undefined);
});

test("numeric column labels: figures right, references and names left", () => {
  for (const label of ["Amount", "Total", "Outstanding", "Debit", "Credit", "Balance", "Net tax", "Change %", "Share", "Entries", "Total outstanding", "1–30 days", "Amount (RM)"]) {
    assert.equal(numericColumn(label), true, label);
  }
  for (const label of ["", "Contact", "Number", "Document number", "Account", "Status", "Date", "Due date", "Description", "Payment", "Ledger", "Source", "Company"]) {
    assert.equal(numericColumn(label), false, label);
  }
});

test("StatCard values use tabular digits", () => {
  assert.match(html(createElement(StatCard, { label: "Overdue", value: "RM 1,200.00" })), /class="stat-value num"/);
});

test("badge colours carry one meaning: success, clay for exceptions, AI accent for proposals", () => {
  assert.equal(badgeTone("MATCHED"), "green");
  assert.equal(badgeTone("POSTED"), "green");
  assert.equal(badgeTone("UNMATCHED"), "neutral");
  assert.equal(badgeTone("EXCEPTION"), "red");
  assert.equal(badgeTone("OVERDUE"), "red");
  assert.equal(badgeTone("PROPOSED"), "ai");
  assert.equal(badgeTone("NEEDS REVIEW"), "amber");
  assert.equal(badgeTone("MONEY IN"), "neutral");
  assert.match(html(createElement(Badge, null, "PROPOSED")), /class="badge ai"/);
});

test("semantic tokens exist for both themes, and danger red is kept for Fraud Shield only", () => {
  // Since UI-02 the light and dark values live once, in tokens.css; finance.css's names point at them.
  const tokens = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
  for (const name of ["success", "clay", "ai", "warn", "danger"]) {
    assert.equal(tokens.split(`--color-${name}:`).length - 1, 2, `--color-${name} has a light and a dark value`);
    assert.match(css, new RegExp(`--fin-${name}: var\\(--color-${name}\\);`), `--fin-${name} points at the token`);
  }
  assert.match(css, /\.ib-card:not\(\[data-kind="fraud"\]\)[\s\S]*?--ib-high: var\(--fin-clay\)/);
});

test("bank lines that still need a decision carry the exception edge", () => {
  assert.equal(bankLineNeedsAttention({ status: "needs_review", matchStatus: "proposed" }), true);
  assert.equal(bankLineNeedsAttention({ status: "imported", matchStatus: "unmatched" }), true);
  assert.equal(bankLineNeedsAttention({ status: "matched", matchStatus: "matched" }), false);
});
