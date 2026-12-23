/**
 * FE-02: the rules behind the approvals, the daily batch, the stop switch, the settings and receipt posting. The
 * server decides everything; these tests hold the screens to its contracts (AG-04, AG-05, AG-17, AG-28, LED-01): what
 * is sent, once, and that done, refused, failed and unknown are told apart.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  approveAgentAction, closeReviewBatch, markBatchItem, normaliseBatchList, normalisePolicy, rejectAgentAction, resumeAutomation,
  savePolicySettings, sendStepUpCode, setLaneMode, setTwoPeopleAbove, stopAutomation, type AgentPolicy, type BatchView, type PolicyLane,
} from "../src/lib/api/agent-supervision.service";
import type { AgentAction } from "../src/lib/api/agents.service";
import { ApiError } from "../src/lib/api/client";
import { getSupportState, noteSupportRefusal } from "../src/lib/api/support.service";
import { getScannedPostPreview } from "../src/lib/api/erp.service";
import * as rules from "../src/features/common/agents/supervision-logic";
import { reasonText } from "../src/features/common/agents/agent-words";
import { paidFromAccounts } from "../src/features/common/records/posting-logic";
import { AgentServer, APPROVE, BATCH_ID, SUPPLIERS } from "./browser/fe02.fixtures";

type Sent = { method: string; url: string; body: unknown };
async function sent(run: () => Promise<unknown>, reply: () => Response | Promise<Response> = () => Response.json({})): Promise<Sent[]> {
  const previous = globalThis.fetch;
  const calls: Sent[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url: String(url).replace(/^https?:\/\/[^/]+/, ""), body: init?.body ? JSON.parse(String(init.body)) : null });
    return reply();
  }) as typeof fetch;
  try { await run().catch(() => undefined); } finally { globalThis.fetch = previous; }
  return calls;
}
const server = (role: "LOCAL_ADMIN" | "ACCOUNTANT" = "LOCAL_ADMIN") => new AgentServer(role, "person-1");
const read = <T,>(path: string, role?: "LOCAL_ADMIN" | "ACCOUNTANT") => server(role).answer("GET", path, new URLSearchParams(), null)!.json as T;
const actions = (role?: "LOCAL_ADMIN" | "ACCOUNTANT") => read<{ items: AgentAction[] }>("/api/agents/actions", role).items;
const clean = () => actions().find((action) => action.id === APPROVE.first)!;
const policy = () => normalisePolicy(read<AgentPolicy>("/api/agents/policy"));
const batch = () => read<BatchView>(`/api/agents/batches/${BATCH_ID}`);
const counted = (list: AgentAction[], batches: Parameters<typeof rules.agentAttention>[1]) => rules.agentAttention(list, batches).rows.map(({ tab, count }) => [tab, count]);
const lane = (name: string): PolicyLane => policy().lanes.find((item) => item.name === name)!;

test("each decision goes to its own route once, and a lost or failed write is never repeated by the client", async () => {
  assert.deepEqual(await sent(() => approveAgentAction("a/1")), [{ method: "POST", url: "/api/agents/actions/a%2F1/approve", body: {} }]);
  assert.deepEqual((await sent(() => rejectAgentAction("a1", "  Wrong supplier. ")))[0].body, { reason: "Wrong supplier." });
  for (const reply of [() => Promise.reject(new TypeError("dropped")), () => new Response("", { status: 503 })]) {
    assert.equal((await sent(() => approveAgentAction("a1"), reply)).length, 1);
    assert.equal((await sent(() => markBatchItem("b1", "a1", "fine"), reply)).length, 1);
    assert.equal((await sent(() => closeReviewBatch("b1"), reply)).length, 1);
    assert.equal((await sent(() => stopAutomation({ kind: "company" }, "x"), reply)).length, 1);
  }
});

test("done, refused, failed and unknown are four different answers", () => {
  const refused = (status: number, code?: string) => rules.failureOutcome(new ApiError("Server words.", status, code ? { code } : undefined));
  assert.equal(rules.failureOutcome(new TypeError("Failed to fetch")).kind, "unknown");
  assert.equal(refused(502).kind, "unknown");
  assert.equal(refused(504).kind, "unknown");
  assert.equal(refused(422, "AGENT_ACTION_FAILED").kind, "failed");
  assert.equal(refused(409, "AGENT_ACTION_PLAN_CHANGED").kind, "refused");
  assert.match(refused(409, "AGENT_ACTION_PLAN_CHANGED").message, /^Not approved\./);
  assert.equal(refused(403, "SOMETHING_NEW").message, "Server words.");
  const action = { ...clean(), events: [] };
  assert.deepEqual(rules.approvedOutcome({ action, status: "executed", alreadyExecuted: false }), { kind: "done", message: "Approved and posted." });
  assert.match(rules.approvedOutcome({ action, status: "executed", alreadyExecuted: true }).message, /Nothing ran a second time/);
  assert.equal(rules.approvedOutcome({ action, status: "approved", alreadyExecuted: false }).kind, "unknown", "approved without a result is not done");
  assert.equal(rules.recordedOutcome("pending", action), undefined, "still open: it may be tried again");
  assert.equal(rules.recordedOutcome("failed", action)?.kind, "failed");
  assert.match(rules.recordedOutcome("rejected", action)!.message, /Nothing was posted/);
});

test("only open live proposals are listed, clean bills apart, and a shadow record is never decided", () => {
  const { approve, needs } = rules.splitProposals(actions());
  assert.equal(approve.length, 3);
  assert.deepEqual(needs.map((action) => action.action), ["bank.confirm_match", "journal.reverse"]);
  const shadow = { ...clean(), mode: "shadow" } as AgentAction;
  assert.equal(rules.splitProposals([shadow, { ...clean(), status: "executed" } as AgentAction]).approve.length, 0);
  assert.equal(rules.canApprove(shadow), false);
  assert.ok(rules.splitProposals(actions("ACCOUNTANT")).approve.every((action) => !rules.canApprove(action)), "a local admin decides clean bills");
});

test("a proposal is approved only with its page and a balanced journal on the screen, at the revision that was checked", () => {
  const action = clean();
  const journal = rules.proposedJournal(action)!;
  assert.deepEqual([journal.debit, journal.credit, journal.balanced], ["4955.50", "4955.50", true]);
  const seen = { doc: { contentRevision: 3 }, extraction: {}, journal: null };
  assert.equal(rules.approvalBlock(action, seen), undefined);
  assert.match(rules.approvalBlock(action, { ...seen, extraction: null })!, /not on the screen/);
  assert.match(rules.approvalBlock(action, { ...seen, doc: { contentRevision: 4 } })!, /changed after this was proposed/);
  const lines = (action.proposal as { lines: object[] }).lines;
  assert.match(rules.approvalBlock({ ...action, proposal: { lines: lines.slice(1) } } as AgentAction, seen)!, /do not match/);
  assert.match(rules.approvalBlock({ ...action, proposal: {} } as AgentAction, seen)!, /journal is not on the screen/);
});

test("failed checks come first, and the reasons for asking a person are in words", () => {
  const action = actions().find((item) => item.action === "bank.confirm_match")!;
  assert.deepEqual(rules.proposalChecks(action).map((check) => check.passed), [false, false, true]);
  assert.deepEqual(rules.notAutomaticReasons(clean()), ["failed:supplier_at_level", "failed:lane_on:off"]);
  assert.match(reasonText("stop:batch_missing"), /12 noon the next day/);
});

test("a batch runs from item to item, wraps round and ends; the oldest open day comes first", () => {
  const view = batch();
  assert.equal(rules.itemsToCheck(view).length, 12);
  assert.equal(rules.leftToMark(view), 12);
  assert.equal(rules.nextToMark(view, view.picked[0].actionId), view.picked[1].actionId);
  assert.equal(rules.nextToMark(view, view.sample[6].actionId), view.picked[0].actionId);
  rules.itemsToCheck(view).forEach((entry) => { entry.verdict = "fine"; });
  assert.equal(rules.nextToMark(view, view.picked[0].actionId), undefined);
  const days = [{ date: "2026-12-14", status: "open" }, { date: "2026-12-11", status: "open" }, { date: "2026-12-10", status: "closed" }];
  assert.equal(rules.firstBatch(days)?.date, "2026-12-11");
  assert.equal(rules.firstBatch(days.slice(2))?.date, "2026-12-10");
  assert.deepEqual(rules.daysWithoutBatch(["2026-12-14", "2026-12-13"], days), ["2026-12-13"]);
});

test("the attention rows count only what this person can decide, and nothing waiting is no row", () => {
  const batches = normaliseBatchList(read("/api/agents/batches"));
  assert.deepEqual(counted(actions(), batches), [["approve", "3"], ["needs", "2"], ["batch", "1"]]);
  assert.deepEqual(counted(actions("ACCOUNTANT"), batches), [["needs", "1"], ["batch", "1"]]);
  assert.deepEqual(rules.agentAttention([], { ...batches, items: [] }), { rows: [], waiting: 0, loading: false, unknown: false });
});

test("a list that could not be read is a row of its own, not counted as work and never read as nothing", () => {
  const batches = normaliseBatchList(read("/api/agents/batches"));
  const noActions = rules.agentAttention(null, { ...batches, items: [] });
  assert.deepEqual([noActions.waiting, noActions.unknown, noActions.rows.map(({ count, title }) => [count, title])], [0, true, [["—", "agent proposals could not be loaded"]]]);
  const noBatches = rules.agentAttention(actions(), null);
  assert.deepEqual([noBatches.waiting, noBatches.unknown, noBatches.rows.at(-1)!.title], [2, true, "daily batches could not be loaded"]);
  const neither = rules.agentAttention(null, null);
  assert.deepEqual([neither.waiting, neither.unknown, neither.rows.map(({ tab }) => tab)], [0, true, ["needs", "batch"]]);
  assert.deepEqual([rules.ATTENTION_LOADING.loading, rules.ATTENTION_LOADING.rows], [true, []]);
});

test("a full list says at least, and does not hide that an older proposal may wait", () => {
  const batches = normaliseBatchList(read("/api/agents/batches"));
  const many = Array.from({ length: 200 }, () => clean());
  assert.deepEqual(counted(many, batches), [["approve", "200+"], ["batch", "1"]]);
  assert.deepEqual(counted(many.slice(1), batches)[0], ["approve", "199"]);
  const notMine = rules.agentAttention(many.map((action) => ({ ...action, canDecide: false })), { ...batches, items: [] });
  assert.deepEqual([notMine.waiting, notMine.unknown, notMine.rows[0].title], [0, true, "not every proposal was checked"]);
});

test("the invoice number is read from the name the server files a bill under", () => {
  assert.equal(rules.invoiceNumber("2026-11-15_ES_INV_ES-INV-26-1187.pdf"), "ES-INV-26-1187");
  assert.equal(rules.invoiceNumber("0000-00-00_NOCONTACT_BILL_NONUMBER.pdf"), null);
  assert.equal(rules.invoiceNumber("DL-7734.pdf"), "DL-7734");
  assert.equal(rules.invoiceNumber(" "), null);
});

test("a stop and a resume carry the reason to the right address", async () => {
  const [company] = await sent(() => stopAutomation({ kind: "company" }, " Odd postings. "));
  assert.deepEqual([company.url, company.body], ["/api/agents/policy/stop", { reason: "Odd postings." }]);
  assert.equal((await sent(() => resumeAutomation({ kind: "company" }, "ok")))[0].url, "/api/agents/policy/stop/lift");
  assert.equal((await sent(() => stopAutomation({ kind: "lane", name: "bill.prepare" }, "x")))[0].url, "/api/agents/policy/lanes/bill.prepare/pause");
});

test("a lane goes live only with the figures shown, and never reads as acting while something stops it", async () => {
  const bills = lane("bill.known_supplier");
  const [live] = await sent(() => setLaneMode(bills, "live", ""));
  assert.deepEqual([live.method, live.url], ["PUT", "/api/agents/policy/lanes/bill.known_supplier"]);
  assert.deepEqual((live.body as { confirm: unknown }).confirm, bills.figures);
  assert.equal((await sent(() => setLaneMode(bills, "off", "")).then((calls) => calls[0].body as { confirm?: unknown })).confirm ?? null, null);
  const on = { ...bills, mode: "live", on: true, why: null } as PolicyLane;
  const now = policy();
  assert.equal(rules.laneState(on, now), "Acting");
  assert.match(rules.laneState(on, { ...now, stops: { ...now.stops, company: true } }), /^Not acting/);
  assert.match(rules.laneState(on, { ...now, batch: { ...now.batch, missing: true } }), /^Not acting/);
  assert.match(rules.laneState({ ...on, on: false, why: "unconfirmed" } as PolicyLane, now), /need confirming again/);
  assert.equal(rules.laneState(bills, now), "Off: people do this work");
});

test("the settings form sends only what changed, warns about live lanes and asks why a receipt type is let through", async () => {
  const now = policy(), form = rules.settingsForm(now.settings);
  assert.deepEqual(rules.changedSettings(form, now.settings), {});
  assert.deepEqual(rules.changedSettings({ ...form, amountLimit: "1000" }, now.settings), {}, "1000 is 1000.00");
  const changes = rules.changedSettings({ ...form, amountLimit: "800.50", dailyCapItems: "10" }, now.settings);
  assert.deepEqual(changes, { amountLimit: "800.50", dailyCapItems: 10 });
  assert.deepEqual(Object.keys(rules.settingsErrors({ ...form, amountLimit: "1,000", sampleOneIn: "2.5" })).sort(), ["amountLimit", "sampleOneIn"]);
  assert.equal(rules.unconfirmsLanes(changes, now.lanes), false);
  assert.equal(rules.unconfirmsLanes(changes, [{ ...now.lanes[0], mode: "live" }]), true);
  assert.equal(rules.unconfirmsLanes({ messagesPerDay: 5 }, [{ ...now.lanes[0], mode: "live" }]), false);
  assert.equal(rules.needsNote({ excludedReceiptTypes: ["entertainment"] }, now.settings), true);
  assert.equal(rules.needsNote({ excludedReceiptTypes: [...now.settings.excludedReceiptTypes, "travel"] }, now.settings), false);
  assert.deepEqual((await sent(() => savePolicySettings(changes, "")))[0].body, { settings: changes, note: null });
  assert.deepEqual((await sent(() => setTwoPeopleAbove(null, "Not needed.")))[0].body, { amount: null, note: "Not needed." });
});

test("excluded contacts and the receipts' account: hidden without the keys, a changed list goes whole on the version read", async () => {
  const now = policy(), saved = rules.contactSettings(now)!;
  assert.deepEqual(saved, { policyId: "policy-7", suppliers: [SUPPLIERS.courier], customers: [], account: null });
  for (const key of ["excludedSupplierIds", "excludedCustomerIds", "receiptPaidFromAccountId"] as const) {
    const settings = { ...now.settings };
    delete settings[key];
    assert.equal(rules.contactSettings(normalisePolicy({ ...now, settings })), null, `no control without ${key}`);
  }
  assert.equal(rules.contactSettings({ ...now, policyId: undefined }), null, "a list cannot be saved without the version");
  assert.deepEqual(rules.contactChanges({ ...saved, suppliers: [...saved.suppliers] }, saved), {});
  const changes = rules.contactChanges({ ...saved, suppliers: [SUPPLIERS.paper, SUPPLIERS.courier], account: "a-1" }, saved);
  assert.deepEqual(changes, { excludedSupplierIds: [SUPPLIERS.paper, SUPPLIERS.courier], receiptPaidFromAccountId: "a-1" });
  assert.deepEqual(rules.contactChanges({ ...saved, suppliers: [] }, saved), { excludedSupplierIds: [] });
  assert.deepEqual(rules.contactMoves(["a", "b"], ["b", "c"]), { added: ["c"], removed: ["a"] });
  assert.deepEqual((await sent(() => savePolicySettings(changes, "", saved.policyId)))[0].body, { settings: changes, expectedPolicyId: "policy-7", note: null });
  assert.equal(rules.unconfirmsLanes(changes, [{ ...now.lanes[0], mode: "live" }]), false, "no lane has to be confirmed again");
});

test("a receipt is paid from an active asset or liability account that is not a control or tax account", async () => {
  const chart = read<Parameters<typeof paidFromAccounts>[0]>("/api/chart-of-accounts");
  const posting = read<Parameters<typeof paidFromAccounts>[1]>("/api/erp/posting-accounts");
  assert.deepEqual(paidFromAccounts(chart, posting).map(({ code }) => code), ["1000", "1100", "2300"]);
  assert.deepEqual(paidFromAccounts(chart.map((account) => ({ ...account, isActive: false })), posting), []);
  assert.equal((await sent(() => getScannedPostPreview("r1")))[0].url, "/api/erp/scanned/r1/post-preview");
  assert.equal((await sent(() => getScannedPostPreview("r1", "acc 1")))[0].url, "/api/erp/scanned/r1/post-preview?paidFromAccountId=acc+1");
});

const stepUp = (code: string, status = 403) => new ApiError("synthetic", status, { code });
test("RBAC-05: a change is repeated once, only after a code the server took", async () => {
  const run = async (answers: unknown[], given = true) => {
    let runs = 0, asked = 0;
    const result = await rules.withFreshCode(async () => { const next = answers[runs++]; if (next instanceof Error) throw next; return next; },
      async () => { asked += 1; return given; }).catch((error: unknown) => error);
    return { runs, asked, result };
  };
  const needed = stepUp("STEP_UP_REQUIRED");
  assert.deepEqual(await run(["ok"]), { runs: 1, asked: 0, result: "ok" });
  assert.deepEqual(await run([needed, "ok"]), { runs: 2, asked: 1, result: "ok" });
  assert.deepEqual(await run([needed, needed, "ok"]), { runs: 2, asked: 1, result: needed }, "never a third time");
  const cancelled = await run([needed, "ok"], false);
  assert.equal(cancelled.runs, 1);
  assert.deepEqual(rules.failureOutcome(cancelled.result), { kind: "refused", message: "Cancelled. No code was given, so nothing was changed." });
  for (const other of [stepUp("AGENT_POLICY_ROLE"), new ApiError("late", 503), new Error("dropped")]) {
    assert.deepEqual(await run([other, "ok"]), { runs: 1, asked: 0, result: other }, "any other failure is not repeated");
  }
  const lost = await run([needed, new Error("dropped")]);
  assert.equal(rules.failureOutcome(lost.result).kind, "unknown");
});

test("RBAC-05: each refusal of a code has its own words, and the code is only ever in one request body", async () => {
  const words = [stepUp("STEP_UP_CODE_INVALID"), stepUp("STEP_UP_NOT_ENROLLED"), stepUp("RATE_LIMITED", 429), new Error("dropped")].map(rules.codeProblem);
  assert.equal(new Set(words).size, 4);
  const calls = await sent(() => sendStepUpCode("123456"), () => Response.json({ detail: { code: "STEP_UP_CODE_INVALID", message: "No." } }, { status: 403 }));
  assert.deepEqual(calls, [{ method: "POST", url: "/api/auth/step-up", body: { code: "123456" } }], "a refused code is not sent twice");
  assert.doesNotMatch(readFileSync("src/features/common/agents/step-up.tsx", "utf8"), /console\.|localStorage|sessionStorage|one-time-code/);
});

test("the support session ignores the fresh-code refusals", () => {
  const before = getSupportState();
  for (const code of ["STEP_UP_REQUIRED", "STEP_UP_CODE_INVALID", "STEP_UP_NOT_ENROLLED"]) noteSupportRefusal(code);
  assert.equal(getSupportState(), before);
  noteSupportRefusal("SUPPORT_SESSION_REQUIRED");
  assert.equal(getSupportState().refusals, before.refusals + 1, "its own code still counts");
});

test("what the server cannot store has no control, and an accountant is offered no resume", () => {
  const settings = readFileSync("src/features/common/settings/automation-settings.tsx", "utf8");
  assert.doesNotMatch(settings.replace(/\/\*[\s\S]*?\*\//g, ""), /limit (for|per) (this|each|a) lane/i);
  assert.match(settings, /\{contacts && <ContactSettingsPanel/, "shown only when the server has the settings");
  assert.match(settings, /\{admin && <button.*onStop\(\{ target, resume: true \}\)/);
});
