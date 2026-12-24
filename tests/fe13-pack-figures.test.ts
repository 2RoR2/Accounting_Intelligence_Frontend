/**
 * FE-13: a stored pack's figures (GET /api/agents/evidence-packs/{id}/figures): how the answer is read, what a sum
 * says about itself, and what the box says when the figures cannot be shown.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { canOpen, figuresFailure, normaliseFigures, sumText } from "../src/features/common/close/pack-figures-contract";
import { ApiError } from "../src/lib/api/client";

const answer = {
  packId: "p1", version: 2,
  figures: [
    { key: "statementBalance", label: "Balance per bank statement", amount: "1464.70", start: { label: "Period closing balance", amount: "1464.70" }, entryType: "statementLine", entryCount: 0, sumOf: [] },
    { key: "bookOnlyTotal", label: "Add book entries not on the statement", amount: "-400.00", start: null, entryType: "bookEntry", entryCount: 1, sumOf: [] },
    { key: "adjustedStatementBalance", label: "Adjusted statement balance", amount: "1064.70", start: null, entryType: null, entryCount: 0, sumOf: [{ key: "statementBalance", sign: 1 }, { key: "bookOnlyTotal", sign: 1 }] },
    { key: "difference", label: "Difference", amount: null, start: null, entryType: null, entryCount: 0, sumOf: [{ key: "adjustedStatementBalance", sign: 1 }, { key: "bookOnlyTotal", sign: -1 }] },
  ],
  entries: {
    figure: "bookOnlyTotal", entryType: "bookEntry", total: 1, limit: 100, offset: 0,
    items: [{ type: "bookEntry", id: "j1", date: "2026-11-28", description: null, reference: null, sourceType: "document", amount: "-400.00", cleared: "no", why: "Not on the statement", exception: true,
      documents: [{ id: null, code: "BILL_1", fileName: null, note: "You may not open this document" }], documentNote: null }],
  },
};

test("the answer is read as sent: a missing amount stays missing, a document without an id stays unlinked", () => {
  const read = normaliseFigures(answer);
  assert.deepEqual(read.figures.map((figure) => figure.amount), ["1464.70", "-400.00", "1064.70", null]);
  assert.equal(read.entries!.items[0]!.documents[0]!.id, null);
  assert.equal(read.entries!.items[0]!.why, "Not on the statement");
  assert.equal(normaliseFigures({ ...answer, entries: null }).entries, null);
});

test("a figure opens when something makes it: entries, or a starting balance", () => {
  assert.deepEqual(normaliseFigures(answer).figures.map(canOpen), [true, true, false, false]);
});

test("a sum names the figures it is made of, with their signs", () => {
  const { figures } = normaliseFigures(answer);
  assert.equal(sumText(figures[2]!, figures), "Balance per bank statement, plus Add book entries not on the statement");
  assert.equal(sumText(figures[3]!, figures), "Adjusted statement balance, minus Add book entries not on the statement");
  assert.equal(sumText(figures[1]!, figures), "");
});

test("a server without the route is said apart from a pack that is not there", () => {
  assert.match(figuresFailure(new ApiError("Not Found", 404)), /cannot list a pack's figures yet/);
  assert.equal(figuresFailure(new ApiError("Evidence pack not found.", 404, { code: "EVIDENCE_PACK_NOT_FOUND" })), "Evidence pack not found.");
  assert.equal(figuresFailure(new ApiError("Nothing is shown.", 409, { code: "EVIDENCE_PACK_CHANGED" })), "Nothing is shown.");
  assert.equal(figuresFailure(new Error("Network down")), "Network down");
});
