import test from "node:test";
import assert from "node:assert/strict";
import { openInvoiceHref } from "../src/features/common/collections/collections-logic";

// Deep audit 29 Nov 2026: the Collections drawer listed open invoices (SI-2609-02, DN-2610-01, ...) without links.
test("an open item links to its own page", () => {
  assert.equal(openInvoiceHref("/workspace", { id: "a1", source: "typed", documentType: "invoice" }), "/workspace/sales/a1?type=invoice");
  assert.equal(openInvoiceHref("/company", { id: "d1", source: "typed", documentType: "debit-note" }), "/company/sales/d1?type=debit-note");
  assert.equal(openInvoiceHref("/workspace", { id: "a1", source: "typed" }), "/workspace/sales/a1?type=invoice");
  assert.equal(openInvoiceHref("/workspace", { id: "r1", source: "scanned" }), "/workspace/records/r1");
  assert.equal(openInvoiceHref("/workspace", { id: null, source: "opening" }), null);
  assert.equal(openInvoiceHref("/workspace", { id: "x", source: "opening" }), null);
});
