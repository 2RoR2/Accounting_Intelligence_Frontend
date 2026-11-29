import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fraudWarningsOf } from "../src/features/common/documents/approval-fraud";

// Deep audit 29 Nov 2026: bill HS1001, which Fraud Shield flags HIGH "Possible duplicate" of HS-1001, was approved in
// one click from the Approval queue. The document page asks "Approve anyway?" with a reason; the queue skipped it.

test("a missing Fraud Shield result (AI off or failed) means no warnings", () => {
  assert.deepEqual(fraudWarningsOf(null), []);
  assert.deepEqual(fraudWarningsOf(undefined), []);
  const flag = { code: "DUPLICATE", severity: "high" as const, title: "Possible duplicate", message: "", evidence: [], action: "" };
  assert.deepEqual(fraudWarningsOf({ flags: [flag], acknowledgements: [] }), [flag]);
});

test("the approval queue shows the warnings, asks for a reason, and keeps flagged documents out of bulk approve", () => {
  const source = readFileSync(new URL("../src/features/common/documents/approval-queue.tsx", import.meta.url), "utf8");
  assert.match(source, /getDocumentFraud\(doc\.id\)/);
  assert.match(source, /<ShieldFlagList flags=\{warnings\}/);
  assert.match(source, /<ApproveAnywayDialog/);
  assert.match(source, /acknowledgeFraud\(documentId, anywayReason\.codes, anywayReason\.reason\)/);
  assert.match(source, /row\.canApprove && !!row\.revision && row\.warnings\.length === 0/);
});
