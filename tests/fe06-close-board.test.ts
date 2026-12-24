// FE-06: the close board's contract and display rules, the requests it sends, and the agent log's words.
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
(globalThis as { React?: typeof React }).React = React;
import { BuildForm, CloseBoardView, PackFacts, StepDialog, type BuildState } from "../src/features/common/close/close-board";
import { CloseView, SignOffDialog } from "../src/features/common/close/close-page";
import { normaliseClose } from "../src/features/common/close/close-contract";
import {
  boardSummary, mayBuildPack, normaliseBoard, normalisePack, normalisePacks, openSteps, openStepsNote, packFileName,
  packsForPeriod, sameBooks, splitSteps, stepStatus,
} from "../src/features/common/close/board-contract";
import { buildEvidencePack, getCloseBoard, reopenCloseStep, signCloseStep } from "../src/lib/api/close.service";
import { actionText, agentName, eventText, laneName } from "../src/features/common/agents/agent-words";

const rawStep = (key: string, over: Record<string, unknown> = {}) => ({
  id: `id-${key}`, key, title: `Step ${key}`, kind: "check", position: 10, blocking: true, status: "open",
  owner: { role: "accountant", agentKey: null, name: "Accountant" }, dueOn: "2026-12-05", overdue: false, waitingFor: "check",
  exception: false, check: { status: "fail", detail: "3 left.", count: 3, fix: { label: "Fix", path: "documents" }, evidence: [] },
  packs: [], doneBy: null, doneAt: null, doneOn: null, revision: 2, reopenedCount: 0, reopenReason: null, changedSinceLastRun: null,
  personOnly: false, canSign: false, canReopen: false, noteRequired: false, noteReason: null, ...over,
});
const rawBoard = (steps: unknown[], over: Record<string, unknown> = {}) => ({
  asOf: "2026-12-08", live: true, steps, exceptions: [],
  period: { code: "2026-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: "open", periodId: "p1", source: "accounting_period" },
  metrics: { ready: false, readyOn: null, daysFromPeriodEndToReady: null, stepsReopened: 0, reopenings: 0, stepsDone: 1, stepsCounted: 3 },
  sources: [{ key: "bank", title: "Money out with no document", step: "bank_matched", read: false, count: null, items: null }], ...over,
});
const rawPack = (over: Record<string, unknown> = {}) => ({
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

const noop = () => {};
const render = (raw: unknown, over: { packs?: unknown[] | null; building?: BuildState; notice?: string } = {}) => renderToStaticMarkup(createElement(CloseBoardView, {
  board: normaliseBoard(raw), packs: over.packs === null ? null : normalisePacks({ items: over.packs ?? [] }), prefix: "workspace",
  building: over.building, notice: over.notice, onSign: noop, onReopen: noop, onPack: noop, onBuild: noop }));

test("a step shows its owner, due day, status and proof; exceptions come before everything else", () => {
  const out = render(rawBoard([rawStep("late", { exception: true, overdue: true }), rawStep("next", { status: "ready", waitingFor: "signature", canSign: true })]));
  assert.ok(out.indexOf("Needs attention (1)") < out.indexOf("Step late"));
  assert.ok(out.indexOf("Step late") < out.indexOf("Close steps"));
  for (const words of ["Accountant", "5 Dec 2026", "Overdue", "Check fails", "3 left.", "No pack for this step", 'href="/workspace/documents"', "Ready to sign"]) assert.ok(out.includes(words), words);
  assert.match(out, /aria-label="Sign Step next"/);
  assert.doesNotMatch(out, /aria-label="Sign Step late"/);
  assert.doesNotMatch(render(rawBoard([rawStep("a")])), /Needs attention/);
});

test("an agent's tick names the agent; a person's signature names the person and the time", () => {
  const done = { status: "done", waitingFor: null, doneAt: "2026-12-04T01:05:00+00:00", doneOn: "2026-12-04" };
  const out = render(rawBoard([
    rawStep("a", { ...done, doneBy: { kind: "agent", role: "agent", name: "Close agent", agentKey: "close" } }),
    rawStep("b", { ...done, doneBy: { kind: "person", role: "accountant", name: "Aina Rahman", agentKey: null }, canReopen: true })]));
  assert.match(out, /badge ai"[^>]*><span class="badge-dot"><\/span>Ticked by the Close agent/);
  assert.match(out, /Signed by Aina Rahman, 04 Dec 2026, 9:05/);
  assert.match(out, /aria-label="Reopen Step b"/);
});

test("nobody without canSign gets a Sign button, and a reopened step says why", () => {
  const out = render(rawBoard([
    rawStep("agent", { status: "ready", owner: { role: "agent", agentKey: "close", name: "Close agent" } }),
    rawStep("final_review", { status: "ready", kind: "person", check: null, owner: { role: "local_admin", agentKey: null, name: "Local admin" } }),
    rawStep("again", { status: "ready", reopenedCount: 1, reopenReason: "A late bill.", exception: true })]));
  assert.doesNotMatch(out, /aria-label="Sign /);
  assert.match(out, /Local admin signs/);
  assert.match(out, /Reopened: A late bill\./);
});

test("a pack that does not prove the step says so, and Build pack is off while one is built", () => {
  const step = (over = {}) => rawStep("reconciliation_done", { status: "ready", ...over });
  const pending = render(rawBoard([step()]), { packs: [rawPack({ review: { status: "pending" } })] });
  assert.match(pending, /Pack v1/); assert.match(pending, /Review pending/);
  const ref = { id: "k1", template: "bank_reconciliation", version: 1, bankAccountRef: "SYN-1", reviewStatus: "reviewed", createdAt: "2026-12-04T01:00:00+00:00" };
  const proof = render(rawBoard([step({ packs: [ref] })]), { packs: [rawPack({ id: "k2", version: 2, createdAt: "2026-12-06T01:00:00+00:00" }), rawPack()] });
  assert.match(proof, /Pack v1[\s\S]*Reviewed<[\s\S]*Pack v2[\s\S]*Reviewed, not used as proof/);
  assert.match(render(rawBoard([step()])), /No pack yet[\s\S]*<button type="button" class="btn small">Build pack/);
  assert.match(render(rawBoard([step()]), { building: "building" }), /disabled="">Building…/);
  assert.match(render(rawBoard([step()]), { building: "unsure" }), /disabled="">Build pack[\s\S]*Press Refresh to look for it/);
  assert.match(render(rawBoard([step()]), { packs: null }), /could not be read/);
});

test("a source that could not be read is never shown as nothing to do", () => {
  assert.match(render(rawBoard([rawStep("a")])), /Could not be read just now: Money out with no document/);
});

test("no accounting period and a closed month without steps say different things", () => {
  const period = { code: "2026-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: null, periodId: null, source: "calendar_month" };
  assert.match(render(rawBoard([], { live: false, period })), /no accounting period for November 2026/);
  assert.match(render(rawBoard([], { live: false, period: { ...period, status: "closed", periodId: "p" } })), /No steps were kept for November 2026/);
});

test("another pack needs a confirmation that names the one already there", () => {
  const form = (packs: unknown[], accounts = [{ bankAccountRef: "SYN-1", name: "Current" }], more = {}) => renderToStaticMarkup(createElement(BuildForm, {
    accounts, packs: normalisePacks({ items: packs }), endsOn: "2026-11-30", busy: false, error: "", onBuild: noop, onCancel: noop, ...more }));
  const again = form([rawPack()]);
  assert.match(again, /Pack v1 for SYN-1 up to 30 Nov 2026 already exists\. It is reviewed by Aina, built 04 Dec 2026/);
  assert.match(again, />Keep v1</); assert.match(again, />Build another pack, v2</);
  assert.match(form([rawPack({ periodEnd: "2026-10-31" })]), />Build pack</);
  assert.match(form([rawPack()], undefined, { busy: true }), /disabled="">Building…/);
  assert.match(form([rawPack()], undefined, { blocked: true }), /disabled="">Build another/);
  assert.match(form([], [{ bankAccountRef: "A", name: "A" }, { bankAccountRef: "B", name: "B" }]), /Choose a bank account[\s\S]*disabled="">Build pack/);
  assert.match(form([], []), /no bank account/);
  const [now, before] = normalisePacks({ items: [rawPack({ id: "k2", version: 2 }), rawPack()] });
  assert.equal(sameBooks(now, before), true);
  assert.equal(sameBooks(now, undefined), false);
  assert.equal(sameBooks({ ...now, inputSha256: "zz" }, before), false);
});

test("the pack's facts, and the two step dialogs", () => {
  const facts = renderToStaticMarkup(createElement(PackFacts, { pack: normalisePack(rawPack()) }));
  for (const words of ["Bank reconciliation", "SYN-1", "30 Nov 2026", "Aina, 03 Dec 2026", 'data-pack-id="k1"', "a1", "b2", "c3"]) assert.ok(facts.includes(words), words);
  const step = (over: Record<string, unknown>) => normaliseBoard(rawBoard([rawStep("a", over)])).steps[0];
  const dialog = (mode: "sign" | "reopen", over: Record<string, unknown>) => renderToStaticMarkup(createElement(StepDialog, { mode, step: step(over), busy: false, error: "", onConfirm: noop, onCancel: noop }));
  assert.match(dialog("sign", { status: "ready", canSign: true }), /does not close the month[\s\S]*btn primary">Sign this step/);
  assert.match(dialog("sign", { status: "ready" }), /disabled="">Sign this step/);
  assert.match(dialog("reopen", { status: "done", canReopen: true }), /Reason \(needed\)[\s\S]*disabled="">Reopen step/);
});

test("FIXES-18F1: a needed note is asked for in the server's words, and an answer without the fields asks for none", () => {
  const why = "The newest evidence pack for SYN-1 shows a difference of RM 12.00 <b>now</b>.";
  const dialog = (over: Record<string, unknown>, error = "") => renderToStaticMarkup(createElement(StepDialog, { mode: "sign", busy: false, error, onConfirm: noop, onCancel: noop,
    step: normaliseBoard(rawBoard([rawStep("a", { status: "ready", canSign: true, ...over })])).steps[0]! }));
  const needed = dialog({ noteRequired: true, noteReason: why });
  assert.ok(needed.includes("RM 12.00 &lt;b&gt;now&lt;/b&gt;."), "plain text, never HTML");
  assert.match(needed, /Note \(needed\)[\s\S]*disabled="">Sign this step/);
  assert.equal(dialog({ noteRequired: true, noteReason: why }, `${why} Write a note.`).split("RM 12.00").length, 2, "a refusal does not say it twice");
  for (const over of [{}, { noteRequired: undefined, noteReason: undefined }, { noteRequired: "yes" }]) {
    assert.match(dialog(over), /Note \(optional\)[\s\S]*btn primary">Sign this step/);
    assert.doesNotMatch(dialog(over), /cl-dialog-warn/);
  }
});

test("open steps are said at sign-off and do not block it; the check list folds under the board", () => {
  const state = normaliseClose({ period: rawBoard([]).period, ready: true, score: { passed: 1, total: 1, percent: 100, label: "1 of 1 checks pass" },
    checks: [{ key: "x", title: "Check X", status: "pass", blocking: true }], signOff: { allowed: true } });
  const base = { state, prefix: "company", isLocalAdmin: true, onRefresh: noop, onPeriod: noop, onSignOff: noop };
  const note = "1 close step is not done: Payroll.";
  const view = (over: object) => renderToStaticMarkup(createElement(CloseView, { ...base, ...over }));
  const withBoard = view({ board: createElement("i", null, "BOARD"), stepsNote: note });
  assert.match(withBoard, /1 close step is not done: Payroll\. You can still sign off\./);
  assert.match(withBoard, /<button type="button" class="btn primary">/);
  assert.match(withBoard, /BOARD[\s\S]*cl-hero[\s\S]*Missing documents[\s\S]*<details class="cl-all-checks"><summary>/);
  assert.match(view({ board: createElement("i"), checksOpen: true }), /<details class="cl-all-checks" open="">/);
  assert.match(view({}), /<details class="cl-all-checks" open="">/);
  assert.match(renderToStaticMarkup(createElement(SignOffDialog, { state, stepsNote: note, busy: false, error: "", onConfirm: noop, onCancel: noop })), /Payroll\. You can still sign off/);
});
