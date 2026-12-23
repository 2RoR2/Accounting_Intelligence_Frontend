import test from "node:test";
import assert from "node:assert/strict";
import { compareSortValues, LIST_PAGE_SIZES, sortDate, sortNumber, sortSeverity } from "../src/components/common/ui/data-table-model";

// UI-10: "Each list sorts and pages on the new table". Lists sort on the value behind the cell, never on its text.

test("every list offers 8, 25 and 50 rows, starting at 8", () => {
  assert.deepEqual(LIST_PAGE_SIZES, [8, 25, 50]);
});

test("amounts sort as numbers, negatives and zero included", () => {
  const amounts = ["1,000.01", "10.00", "2", -5, "0.00"].map(sortNumber);
  assert.deepEqual([...amounts].sort(compareSortValues), [-5, 0, 2, 10, 1000.01]);
});

test("a missing or unreadable amount or date has no sort value, so it goes last", () => {
  for (const value of [undefined, null, "", "  ", "n/a"]) {
    assert.equal(sortNumber(value), undefined, `number ${JSON.stringify(value)}`);
    assert.equal(sortDate(value), undefined, `date ${JSON.stringify(value)}`);
  }
});

test("dates sort by the moment they name, whatever offset they were written with", () => {
  assert.ok(sortDate("2026-11-02T08:00:00+08:00")! < sortDate("2026-11-02T01:00:00Z")!);
  assert.ok(sortDate("2026-09-30")! < sortDate("2026-10-01")!);
});

test("severity sorts by rank, not by spelling", () => {
  assert.deepEqual(["MEDIUM", "HIGH", "LOW"].sort((a, b) => compareSortValues(sortSeverity(a), sortSeverity(b))), ["LOW", "MEDIUM", "HIGH"]);
  assert.equal(sortSeverity("UNKNOWN"), undefined);
});
