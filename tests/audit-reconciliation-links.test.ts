import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { linkedPeriod } from "../src/features/common/money/reconciliation-page";

// Deep audit 29 Nov 2026: the close page's "Match bank lines" (1 line in October) opened every unmatched line of every
// month. The backend now links reconciliation?status=unmatched&period=2026-10(&line=<id>); the page reads both.
test("the reconciliation page takes its period and opened line from the link", () => {
  assert.equal(linkedPeriod("2026-10"), "2026-10");
  assert.equal(linkedPeriod("2026-13"), "");
  assert.equal(linkedPeriod("october"), "");
  assert.equal(linkedPeriod(null), "");
  const source = readFileSync(new URL("../src/features/common/money/reconciliation-page.tsx", import.meta.url), "utf8");
  assert.match(source, /useState\(\(\) => linkedPeriod\(searchParams\.get\("period"\)\)\)/);
  assert.match(source, /useState<string \| null>\(\(\) => searchParams\.get\("line"\)\)/);
});
