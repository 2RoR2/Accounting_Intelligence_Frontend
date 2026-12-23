// FE-06: the close board's contract and display rules, the requests it sends, and the agent log's words.
import assert from "node:assert/strict";
import test from "node:test";
import {
  boardSummary, mayBuildPack, normaliseBoard, normalisePack, normalisePacks, openSteps, openStepsNote, packFileName,
  packsForPeriod, splitSteps, stepStatus,
} from "../src/features/common/close/board-contract";
import { buildEvidencePack, getCloseBoard, reopenCloseStep, signCloseStep } from "../src/lib/api/close.service";
import { actionText, agentName, eventText, laneName } from "../src/features/common/agents/agent-words";

export const rawStep = (key: string, over: Record<string, unknown> = {}) => ({
  id: `id-${key}`, key, title: `Step ${key}`, kind: "check", position: 10, blocking: true, status: "open",
  owner: { role: "accountant", agentKey: null, name: "Accountant" }, dueOn: "2026-12-05", overdue: false, waitingFor: "check",
  exception: false, check: { status: "fail", detail: "3 left.", count: 3, fix: { label: "Fix", path: "documents" }, evidence: [] },
  packs: [], doneBy: null, doneAt: null, doneOn: null, revision: 2, reopenedCount: 0, reopenReason: null, changedSinceLastRun: null,
  personOnly: false, canSign: false, canReopen: false, ...over,
});
export const rawBoard = (steps: unknown[], over: Record<string, unknown> = {}) => ({
  asOf: "2026-12-08", live: true, steps, exceptions: [],
  period: { code: "2026-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: "open", periodId: "p1", source: "accounting_period" },
  metrics: { ready: false, readyOn: null, daysFromPeriodEndToReady: null, stepsReopened: 0, reopenings: 0, stepsDone: 1, stepsCounted: 3 },
  sources: [{ key: "bank", title: "Money out with no document", step: "bank_matched", read: false, count: null, items: null }], ...over,
});
export const rawPack = (over: Record<string, unknown> = {}) => ({
  id: "k1", template: "bank_reconciliation", version: 1, bankAccountRef: "SYN-1", accountId: "a", periodStart: "2026-11-01",
  periodEnd: "2026-11-30", inputSha256: "a1", workbookSha256: "b2", pdfSha256: "c3", review: { status: "reviewed", reviewer: "Aina", reviewedOn: "2026-12-03" },
  agentKey: null, actionId: "x", builtBy: "u", createdAt: "2026-12-04T01:00:00+00:00", ...over,
});

test("anything missing or unknown reads as not done and not signable", () => {
  const [step] = normaliseBoard({ steps: [{ key: "x", status: "finished", canSign: "true", canReopen: 1, waitingFor: "magic" }] }).steps;
  assert.deepEqual([step.status, step.canSign, step.canReopen, step.waitingFor, step.check, step.doneBy], ["open", false, false, null, null, null]);
  const empty = normaliseBoard(null);
  assert.deepEqual([empty.steps, empty.live, empty.metrics.ready], [[], false, false]);
  assert.equal(normalisePack({ id: "p", review: { status: "odd" } }).reviewStatus, "pending");
  assert.equal(normaliseBoard(rawBoard([])).sources[0].read, false);
});

test("exceptions are split out and both lists keep the backend's order", () => {
  const board = normaliseBoard(rawBoard([rawStep("b", { exception: true }), rawStep("c", { exception: true }), rawStep("a"), rawStep("d")]));
  const { exceptions, others } = splitSteps(board);
  assert.deepEqual([exceptions.map((s) => s.key), others.map((s) => s.key)], [["b", "c"], ["a", "d"]]);
});

test("each status has its own words", () => {
  const label = (over: Record<string, unknown>) => stepStatus(normaliseBoard(rawBoard([rawStep("a", over)])).steps[0]).label;
  assert.deepEqual([label({}), label({ waitingFor: "period_end" }), label({ waitingFor: "earlier_steps" }), label({ status: "ready" }), label({ status: "done" }), label({ status: "off" })],
    ["Check fails", "Month not ended", "Waiting", "Ready to sign", "Done", "Off"]);
});

test("ready comes from the backend, and steps that do not block are not counted as open", () => {
  const steps = [rawStep("a", { status: "done" }), rawStep("b", { blocking: false }), rawStep("c", { status: "off" })];
  const ready = normaliseBoard(rawBoard(steps, { metrics: { ready: true, readyOn: "2026-12-07", stepsDone: 1, stepsCounted: 2 } }));
  assert.equal(boardSummary(ready), "1 of 2 steps done. Every step that must be done is done. Ready for sign-off.");
  assert.equal(openStepsNote(ready), null);
  const open = normaliseBoard(rawBoard([rawStep("a"), rawStep("b", { status: "ready" })]));
  assert.equal(openSteps(open).length, 2);
  assert.equal(openStepsNote(open), "2 close steps are not done: Step a; Step b.");
  assert.doesNotMatch(boardSummary(open), /Ready/);
  assert.match(boardSummary(normaliseBoard(rawBoard(steps, { live: false }))), /closed/);
  assert.equal(openStepsNote(undefined), null);
});

test("a pack is offered for the bank reconciliation only, after the month has ended and while it is open", () => {
  const may = (key: string, over = {}) => { const board = normaliseBoard(rawBoard([rawStep(key)], over)); return mayBuildPack(board, board.steps[0]); };
  assert.equal(may("reconciliation_done"), true);
  assert.equal(may("payroll"), false);
  assert.equal(may("reconciliation_done", { asOf: "2026-11-30" }), false);
  assert.equal(may("reconciliation_done", { live: false }), false);
});

test("the newest pack of each bank account is shown, for this month only", () => {
  const packs = normalisePacks({ items: [rawPack({ id: "new", version: 2, createdAt: "2026-12-05T01:00:00+00:00" }), rawPack(),
    rawPack({ id: "other-account", bankAccountRef: "SYN-2" }), rawPack({ id: "october", periodEnd: "2026-10-31" }), rawPack({ id: "" })] });
  assert.deepEqual(packsForPeriod(packs, "bank_reconciliation", "2026-11-30").map((p) => p.id), ["new", "other-account"]);
  assert.equal(packFileName(packs[0], "xlsx"), "bank-reconciliation-evidence-2026-11-30-v2.xlsx");
});

test("signing, reopening and building send the agreed bodies, once each", async () => {
  const calls: Array<{ url: string; method: string; body: unknown; key: string | null }> = [];
  const before = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url).replace(/^https?:\/\/[^/]+/, ""), method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : null,
      key: new Headers(init.headers).get("Idempotency-Key") });
    return new Response(JSON.stringify(rawBoard([])), { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    await getCloseBoard("2026-11");
    await signCloseStep("2026-11", "payroll", 3, "  ");
    await signCloseStep("2026-11", "payroll", 3, " Checked ");
    await reopenCloseStep("NOV 26", "payroll", 4, " Late payslip ");
    await buildEvidencePack("2026-11-30");
    await buildEvidencePack("2026-11-30", "SYN-2");
  } finally { globalThis.fetch = before; }
  const base = "/api/agents/close-board";
  assert.deepEqual(calls.map(({ url, method, body }) => [method, url, body]), [
    ["GET", `${base}?period=2026-11`, null],
    ["POST", `${base}/2026-11/steps/payroll/sign`, { expectedRevision: 3 }],
    ["POST", `${base}/2026-11/steps/payroll/sign`, { expectedRevision: 3, note: "Checked" }],
    ["POST", `${base}/NOV%2026/steps/payroll/reopen`, { expectedRevision: 4, reason: "Late payslip" }],
    ["POST", "/api/agents/evidence-packs", { template: "bank_reconciliation", asOf: "2026-11-30" }],
    ["POST", "/api/agents/evidence-packs", { template: "bank_reconciliation", asOf: "2026-11-30", bankAccountRef: "SYN-2" }],
  ]);
  assert.ok(calls.every((call) => call.key === null), "the backend has no Idempotency-Key on these writes");
});

test("the agent log says what the close board and the evidence packs did", () => {
  assert.equal(eventText("pack_built"), "Evidence pack built");
  assert.equal(actionText("evidence.build_pack"), "Build an evidence pack");
  assert.equal(actionText("close.sign_step"), "Sign a close step");
  assert.equal(actionText("some.new_action"), "Some new action");
  assert.equal(agentName("close"), "Close agent");
  assert.equal(laneName("close.step_proven"), "Tick a close step proven by an evidence pack");
});
