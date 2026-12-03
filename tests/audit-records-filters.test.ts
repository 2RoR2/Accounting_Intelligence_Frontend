import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { categoryLabel } from "../src/features/common/records/records";

// Deep audit 29 Nov 2026: Approved records offered "Validation: PASSED" and "Statuses: COMPLETED" (every row matches
// both), and the category filter said "ACCOUNTS RECEIVABLE" while the rows say "AR".
test("approved records filters use the table's words and only filters that can narrow the list", () => {
  assert.equal(categoryLabel("ACCOUNTS_RECEIVABLE"), "Receivables (AR)");
  assert.equal(categoryLabel("ACCOUNTS_PAYABLE"), "Payables (AP)");
  const source = readFileSync(new URL("../src/features/common/records/records.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /options=\{\["PASSED"\]\}/);
  assert.doesNotMatch(source, /options=\{\["COMPLETED"\]\}/);
});
