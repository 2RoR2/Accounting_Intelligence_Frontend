import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Deep audit 29 Nov 2026: the menu badge said 16 while the AI Inbox page said "All 15"; the page joins a supplier email
// draft to its bank-change warning. The badge now counts the same cards as the page.
test("the AI Inbox menu badge counts the page's cards", () => {
  const source = readFileSync(new URL("../src/features/common/inbox/use-inbox.ts", import.meta.url), "utf8");
  assert.match(source, /buildCards\(state\.items\)\.length/);
  assert.doesNotMatch(source, /count: state\.items\.length/);
});
