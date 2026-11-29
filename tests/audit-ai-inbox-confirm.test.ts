import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Deep audit 29 Nov 2026: the AI Inbox confirm dialog showed accountants "This calls POST /api/review/anomalies/…".
test("the AI Inbox confirm dialog keeps the API calls behind Technical details", () => {
  const source = readFileSync(new URL("../src/features/common/inbox/ai-inbox-page.tsx", import.meta.url), "utf8");
  const dialog = source.slice(source.indexOf("export function ConfirmAcceptDialog"), source.indexOf("export function ConfirmBatchDialog"));
  assert.match(dialog, /<details className="ai-confirm-technical">\s*<summary>Technical details<\/summary>/);
  assert.ok(dialog.indexOf("ai-confirm-technical") < dialog.indexOf('aria-label="Calls that will run"'));
});
