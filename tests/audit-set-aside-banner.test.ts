import test from "node:test";
import assert from "node:assert/strict";
import { reasonSentence } from "../src/features/common/documents/set-aside";

// Deep audit 29 Nov 2026: "Set aside on 29 Nov 2026: duplicate scan of the same page.. It is left out of every list".
test("the set-aside banner does not double the reason's full stop", () => {
  assert.equal(reasonSentence("Duplicate scan of the same page."), "Duplicate scan of the same page");
  assert.equal(reasonSentence("Wrong company  . "), "Wrong company");
  assert.equal(reasonSentence("Not ours"), "Not ours");
});
