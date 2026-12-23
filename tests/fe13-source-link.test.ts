/**
 * FE-13: which fields a proposal lists as read, and what each says about its stored place. A place is never guessed:
 * without a page or a box the line says so.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { placeText, readFields } from "../src/components/common/documents/source-link";
import type { Extraction } from "../src/types";

const box = { l: 1, t: 2, r: 30, b: 12, coord_origin: "TOPLEFT" };
const field = (label: string, value: string | null, evidence: object[] = []) =>
  ({ label, value, original: value, confidence: null, evidence });
const extraction = {
  documentId: "d1", lineItems: [],
  fields: {
    supplier: field("Supplier", "Example Supplies", [{ page: 1, bbox: box }]),
    total: field("Total", "1240.00", [{ page: 1, bbox: box, bbox_scope: "source_block" }]),
    dueDate: field("Due date", "2026-11-30", [{ page: 2 }]),
    reference: field("Reference", "R-7"),
    tax: field("Tax", null),
  },
} as unknown as Extraction;

test("every field that was read is listed, the checked ones first and in the agent's order", () => {
  const rows = readFields(extraction, [{ key: "total", pages: [1], value: "1240.00" }]);
  assert.deepEqual(rows.map((row) => row.key), ["total", "supplier", "dueDate", "reference"]);
  assert.deepEqual(rows.map((row) => row.checked), [true, false, false, false]);
});

test("a checked field is listed even when the extraction could not be loaded", () => {
  const rows = readFields(null, [{ key: "total", pages: [1], value: null }]);
  assert.deepEqual(rows, [{ key: "total", pages: [1], value: null, checked: true }]);
});

test("a checked field without a value or pages of its own takes the extraction's", () => {
  const [row] = readFields(extraction, [{ key: "dueDate", pages: [], value: null }]);
  assert.deepEqual([row!.value, row!.pages], ["2026-11-30", [2]]);
});

test("the line says the page, and says when the place or the page is not stored", () => {
  assert.equal(placeText(extraction.fields.supplier!.evidence, [1]), "Page 1");
  assert.equal(placeText(extraction.fields.dueDate!.evidence, [2]), "Page 2, place not stored");
  assert.equal(placeText(extraction.fields.reference!.evidence, []), "Page not recorded");
  assert.equal(placeText(undefined, [3]), "Page 3, place not stored");
});

test("a box without a page is not a stored place", () => {
  assert.equal(placeText([{ bbox: box }], []), "Page not recorded");
});
