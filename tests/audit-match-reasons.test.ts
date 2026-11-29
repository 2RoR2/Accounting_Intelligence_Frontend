import test from "node:test";
import assert from "node:assert/strict";
import { matchReasonText } from "../src/features/common/money/match-reasons";

test("bank-match evidence is shown in words, not codes", () => {
  assert.equal(matchReasonText(["EXACT_AMOUNT", "CURRENCY_MATCH", "REFERENCE_MATCH", "DIRECTION_MATCH"], "-"),
    "Same amount, same currency, reference matches, money in/out matches");
  assert.equal(matchReasonText(["NEW_THING"], "-"), "New thing");
  assert.equal(matchReasonText([], "Suggested match"), "Suggested match");
  assert.equal(matchReasonText(undefined, "No reason supplied"), "No reason supplied");
});
