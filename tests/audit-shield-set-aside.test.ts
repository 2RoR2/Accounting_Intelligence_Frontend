import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Deep audit 29 Nov 2026: a set-aside document asked Fraud Shield about itself, got 404 "Document not found" twice and
// showed "Shield unavailable". Set-aside documents are left out of every check, so the page no longer asks.
test("the review page does not ask Fraud Shield about a set-aside document", () => {
  const review = readFileSync(new URL("../src/features/common/documents/document-review.tsx", import.meta.url), "utf8");
  assert.match(review, /useFraudShield\(documentId, data\?\.doc\.contentRevision, !!data && !data\.doc\.excludedAt\)/);
  const shield = readFileSync(new URL("../src/features/common/inbox/shield.tsx", import.meta.url), "utf8");
  assert.match(shield, /if \(!enabled\) \{ setState\(\{ status: "off", flags: \[\] \}\)/);
});
