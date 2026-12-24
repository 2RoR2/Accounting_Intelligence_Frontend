import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bankTotals, newestFirst } from "../src/features/common/money/bank-totals";

// UI-11: totals are one exact line per currency, and reconciliation lists the newest line first.
const line = (direction: string, amount: string | null, currency: string | null = "MYR", postedDate: string | null = "2026-11-01") =>
  ({ direction, amount, currency, postedDate });

test("totals are added exactly, never with floating point", () => {
  // 0.1 + 0.2 and a figure past 2^53 cents both go wrong as numbers.
  assert.deepEqual(bankTotals([line("money_in", "0.10"), line("money_in", "0.20")]),
    [{ currency: "MYR", moneyIn: "0.30", moneyOut: "0.00", net: "0.30" }]);
  assert.equal(bankTotals([line("money_in", "90071992547409.93"), line("money_in", "0.01")])[0].moneyIn, "90071992547409.94");
});

test("each currency has its own line, ringgit first", () => {
  const totals = bankTotals([line("money_out", "5.00", "usd"), line("money_in", "10.00", null), line("money_out", "12.50", "RM"), line("money_in", "1.00", "SGD")]);
  assert.deepEqual(totals, [
    { currency: "MYR", moneyIn: "10.00", moneyOut: "12.50", net: "-2.50" },
    { currency: "SGD", moneyIn: "1.00", moneyOut: "0.00", net: "1.00" },
    { currency: "USD", moneyIn: "0.00", moneyOut: "5.00", net: "-5.00" },
  ]);
});

test("money out counts its size whichever sign it was sent with, and a missing amount adds nothing", () => {
  assert.deepEqual(bankTotals([line("money_out", "-4.00"), line("money_out", "6"), line("money_in", null), line("money_in", "n/a")]),
    [{ currency: "MYR", moneyIn: "0.00", moneyOut: "10.00", net: "-10.00" }]);
});

test("more than two decimals are kept", () => {
  assert.equal(bankTotals([line("money_in", "1.005"), line("money_in", "2.00")])[0].moneyIn, "3.005");
});

test("no lines give one ringgit line of zeros", () => {
  assert.deepEqual(bankTotals([]), [{ currency: "MYR", moneyIn: "0.00", moneyOut: "0.00", net: "0.00" }]);
});

test("newest first, keeping the given order within a day and undated lines last", () => {
  const rows = [["a", "2026-10-02"], ["b", null], ["c", "2026-11-05"], ["d", "2026-10-02"]].map(([id, postedDate]) => ({ id, postedDate }));
  assert.deepEqual(newestFirst(rows).map((row) => row.id), ["c", "a", "d", "b"]);
  assert.deepEqual(rows.map((row) => row.id), ["a", "b", "c", "d"], "the caller's list is left alone");
});

const reconciliation = () => readFileSync(new URL("../src/features/common/money/reconciliation-page.tsx", import.meta.url), "utf8");

test("the reconciliation selection is only ever a line the filters show", () => {
  assert.match(reconciliation(), /const selectedRow = visibleRows\.find\(/);
});

test("reconciliation draws its lines in the shared table", () => {
  assert.match(reconciliation(), /<DataTable/);
  assert.doesNotMatch(reconciliation(), /false && /, "the dead cards block is gone");
});
