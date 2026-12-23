/**
 * FE-02: a small stand-in for the agent routes (AG-04, AG-05, AG-17), LED-01's receipt posting and one journal per
 * item. It keeps what was decided, so a test can lose an answer and see what the "server" recorded. Every name, id and
 * amount is invented; the documents are the ones of ui-baseline.fixtures-documents.ts.
 */
type Json = Record<string, unknown>;
export type Call = { method: string; path: string; body: Json | null };
export type Reply = { status?: number; json?: unknown; abort?: boolean; after?: Promise<void> };

const docId = (n: number) => `33333333-3333-4333-8333-3333333333${String(n).padStart(2, "0")}`;
const actionId = (n: number) => `aaaaaaaa-0000-4000-8000-0000000002${String(n).padStart(2, "0")}`;
const journalId = (n: number) => `bbbbbbbb-0000-4000-8000-0000000003${String(n).padStart(2, "0")}`;
const contactId = (n: number) => `66666666-6666-4666-8666-6666666666${String(n).padStart(2, "0")}`;
const AGENT = { bills: { id: "aaaaaaaa-0000-4000-8000-0000000000a1", name: "Bills agent", role: "agent", agentKey: "bills" },
  bank: { id: "aaaaaaaa-0000-4000-8000-0000000000a2", name: "Bank agent", role: "agent", agentKey: "bank" },
  controls: { id: "aaaaaaaa-0000-4000-8000-0000000000a3", name: "Controls agent", role: "agent", agentKey: "controls" } };
const cents = (value: number) => value.toFixed(2);
const lines = (account: [string, string], net: number, tax: number) => [
  { accountId: "a-1", code: account[0], name: account[1], debit: cents(net), credit: "0.00" },
  ...(tax ? [{ accountId: "a-2", code: "1400", name: "SST input tax", debit: cents(tax), credit: "0.00" }] : []),
  { accountId: "a-3", code: "2100", name: "Trade payables", debit: "0.00", credit: cents(net + tax) },
];
export const APPROVE = { first: actionId(1), second: actionId(2), third: actionId(3) };
export const NEEDS = { match: actionId(4), reverse: actionId(5) };
export const BATCH_ID = "cccccccc-0000-4000-8000-000000000412";

const base = { undo: null, effectClass: "ledger", mode: "live", tier: "tier3", lane: null, status: "pending", planHash: "synthetic", policyVersion: 3 };
function cleanBill(n: number, doc: number, revision: number, account: [string, string], net: number, tax: number, createdAt: string): Json {
  const total = cents(net + tax);
  return {
    ...base, id: actionId(n), seq: 40 - n, action: "document.approve_and_post", description: "Approve a submitted supplier bill, save it to records and post the journal shown, in one step.",
    proposedBy: AGENT.bills, subject: { type: "document", id: docId(doc) }, createdAt, arguments: { documentId: docId(doc) },
    reasons: ["ceiling:never_list"], undo: "A local administrator reverses the journal.",
    proposal: { documentId: docId(doc), journalDate: "2026-12-15", lines: lines(account, net, tax) },
    evidence: {
      document: { id: docId(doc), contentRevision: revision, pageCount: 1 },
      fields: [{ key: "supplier", pages: [1], value: null }, { key: "invoice", pages: [1], value: null }, { key: "date", pages: [1], value: "2026-11-15" },
        { key: "total", pages: [1], value: total }],
      facts: { supplier_known: { passed: true, codes: [] }, fields_verified: { passed: true, codes: [] }, no_flags: { passed: true, codes: [] },
        period_open: { passed: true, codes: [] }, not_sampled: { passed: true, codes: [] } },
      submittedBecause: "clean", notPostedBecause: ["failed:supplier_at_level", "failed:lane_on:off"],
    },
  };
}
const ACTIONS = (): Json[] => [
  cleanBill(1, 1, 3, ["5100", "Office supplies"], 4505, 450.5, "2026-12-15T00:40:00Z"),
  cleanBill(2, 5, 2, ["5300", "Freight and delivery"], 940, 0, "2026-12-15T00:32:00Z"),
  cleanBill(3, 6, 2, ["5400", "Telephone and internet"], 189, 0, "2026-12-14T08:05:00Z"),
  { ...base, id: NEEDS.match, seq: 34, action: "bank.confirm_match", description: "Confirm a bank match", effectClass: "status", proposedBy: AGENT.bank,
    subject: { type: "bank_transaction", id: "44444444-4444-4444-8444-444444444404" }, createdAt: "2026-12-14T09:10:00Z", arguments: {},
    reasons: ["lane:bank.match.reference", "failed:lane_on:off", "passed:bank_reference_match", "failed:bank_no_rival:two_records"], evidence: {},
    proposal: { found: true, candidateStatus: "proposed", postsJournal: false,
      bankLine: { id: "b", postedDate: "2026-12-08", direction: "money_out", amount: "1320.00", currency: "MYR", status: "unmatched" },
      record: { id: "r", category: "accounts_payable", total: "1320.00", amountDue: "1320.00", currency: "MYR" } } },
  { ...base, id: NEEDS.reverse, seq: 33, action: "journal.reverse", description: "Reverse a posted journal", proposedBy: AGENT.controls,
    subject: { type: "journal", id: journalId(1) }, createdAt: "2026-12-14T10:00:00Z", reasons: ["ceiling:never_list"], evidence: {}, proposal: {},
    arguments: { journalId: journalId(1), flaggedActionId: actionId(60), reason: "Charged to the wrong account: this is a repair, not stock." } },
  // A record of what an agent would have done: never in the lists.
  { ...base, id: actionId(9), seq: 20, action: "bills.shadow_chain", description: "Prepare a supplier bill for posting", mode: "shadow", proposedBy: AGENT.bills,
    subject: { type: "document", id: docId(2) }, createdAt: "2026-12-13T03:00:00Z", reasons: ["lane:bill.known_supplier", "failed:lane_on:shadow"], evidence: {}, proposal: {}, arguments: {} },
];

const RULES = [["first_of_party"], ["top_fifth_of_limit"], ["new_account", "first_of_party"], ["amount_far_from_usual"], ["email_while_new"]];
const PARTS = [1, 2, 4, 5, 6, 8, 13]; // documents with a page, used in turn
function entry(index: number, part: "picked" | "sample" | "rest"): Json {
  return {
    actionId: actionId(60 + index), seq: 100 + index, action: "document.post_bill", lane: "bill.known_supplier", subject: { type: "document", id: docId(PARTS[index % 7]) },
    executedAt: "2026-12-14T06:20:00Z", journalId: journalId(index + 1), journalDate: "2026-12-14", amount: cents(120 + index * 17.35),
    documentId: docId(PARTS[index % 7]), sourceChannel: index === 4 ? "email" : "upload", part, rules: part === "picked" ? RULES[index] : [],
    verdict: null, reviewedBy: null, reviewedAt: null, reason: null, reversalActionId: null, ...(part === "sample" ? { oneIn: 10 } : {}),
  };
}

const LANE = { owner: null, ownerActive: false, confirmed: null, confirmedAt: null, on: false, why: "off", paused: false, mode: "off" };
const figures = (limit: string | null) => ({ limit, dailyCapItems: 20, dailyCapValue: "5000.00", sampleOneIn: 10, startSampleOneIn: 5, startItems: 50 });
export const SUPPLIERS = { paper: contactId(11), courier: contactId(12) };
export const CUSTOMERS = { cafe: contactId(2) };
const POLICY = (): Json => ({
  version: 7, policyId: "policy-7", platform: { version: 1, amountCeiling: "5000.00", smallItemsCeiling: "500.00", sampleFloorOneIn: 20 },
  settings: { amountLimit: "1000.00", smallItemsLimit: "100.00", sampleOneIn: 10, newLaneSampleOneIn: 5, newLaneItems: 50, smallReceiptSampleOneIn: 3,
    smallReceiptItems: 100, dailyCapItems: 20, dailyCapValue: "5000.00", messagesPerDay: 20, reviewLapseDays: 2,
    excludedReceiptTypes: ["entertainment", "gifts_donations", "fines_penalties", "owner_director_account", "first_time_merchant"],
    excludedSupplierIds: [SUPPLIERS.courier], excludedCustomerIds: [], receiptPaidFromAccountId: null },
  lanes: [
    { ...LANE, name: "bank.match.reference", action: "bank.confirm_match", tier: "tier1", limit: null, figures: figures(null), mode: "shadow", why: "shadow", description: "Confirm a bank match whose amount, currency and reference agree exactly. Posts no journal." },
    { ...LANE, name: "bank.match.unique", action: "bank.confirm_match", tier: "tier1", limit: null, figures: figures(null), description: "Confirm a bank match that is the only one for its amount. Posts no journal." },
    { ...LANE, name: "bank.payment", action: "bank.post_matched_payment", tier: "tier2", limit: "amount", figures: figures("1000.00"), description: "Post the payment journal for a bank line that pays one posted bill in full." },
    { ...LANE, name: "bill.known_supplier", action: "document.post_bill", tier: "tier2", limit: "amount", figures: figures("1000.00"), description: "Submit, approve and post a clean bill of a supplier whose last 3 bills people posted exactly as proposed." },
    { ...LANE, name: "bill.prepare", action: "document.submit_for_review", tier: "tier1", limit: null, figures: figures(null), description: "Submit a clean supplier bill for approval. Posts no journal." },
  ],
  stops: { company: false, platformHold: false, lanes: [], agents: [], details: [] },
  batch: { missing: false, overdue: false, unreviewedDays: ["2026-12-14"] }, twoPeopleAbove: "5000.00", usage: {},
});
const numbers = (decided: number, agreed: number) => ({ decided, agreed, agreementRate: decided ? (agreed / decided).toFixed(4) : null, wouldBeAutomatic: 0, wouldBeAutomaticErrors: 0, coverage: null });
const REPORT = {
  companyEvidence: "live", threshold: { agreement: "0.95", minDecided: 50, minDecidedByLane: {}, maxWouldBeAutomaticErrors: 0 }, pending: {}, notCounted: {}, levels: [], notice: "",
  live: { evidence: "live", gating: true, agents: [], suppliers: [], lanes: [
    { lane: "bank.match.reference", agent: "bank", ...numbers(64, 64), meetsThreshold: true }, { lane: "bill.known_supplier", agent: "bills", ...numbers(21, 20), meetsThreshold: false }] },
  replay: { evidence: "replay", gating: false, agents: [], suppliers: [], lanes: [] },
};
const CHART = [["1000", "Cash in hand", "asset"], ["1100", "Bank - current account", "asset"], ["1200", "Trade receivables", "asset"], ["2100", "Trade payables", "liability"],
  ["2300", "Director's account", "liability"], ["5000", "Purchases", "expense"]].map(([code, name, accountClass]) => ({ id: `chart-${code}`, code, name, accountClass, isActive: true }));
const PURPOSES = [["receivable", "1200"], ["payable", "2100"], ["expense", "5000"], ["bank", "1100"]].map(([purpose, code]) => ({ purpose, accountId: `chart-${code}`, code, name: "" }));

const refuse = (status: number, code: string, message: string): Reply => ({ status, json: { detail: { code, message, requestId: "synthetic" } } });

export class AgentServer {
  actions = ACTIONS();
  policy = POLICY();
  picked = RULES.map((_, index) => entry(index, "picked"));
  sample = Array.from({ length: 7 }, (_, index) => entry(index + 5, "sample"));
  rest = Array.from({ length: 29 }, (_, index) => entry(index + 12, "rest"));
  closed = false;
  runs = 0;
  receiptPosted = false;
  calls: Call[] = [];
  /** RBAC-05 (round 16) as agreed, not a backend that exists: off, a proof is needed, or it was given. */
  stepUp: "off" | "needed" | "given" = "off";
  constructor(private role: "LOCAL_ADMIN" | "ACCOUNTANT", private userId: string) {}

  writes = () => this.calls.filter((call) => call.method !== "GET");
  private admin = () => this.role === "LOCAL_ADMIN";
  private show = (action: Json) => ({ ...action, canDecide: action.mode === "live" && ["pending", "approved"].includes(String(action.status)) && (this.admin() || action.action === "bank.confirm_match") });
  private batch = () => {
    const checked = [...this.picked, ...this.sample];
    return { ...this.summary(), picked: this.picked, sample: this.sample, notSelected: { items: this.rest.length, value: "12640.15", list: this.rest },
      toMark: checked.filter((item) => !item.verdict).length };
  };
  private summary = () => ({ id: BATCH_ID, date: "2026-12-14", status: this.closed ? "closed" : "open", createdAt: "2026-12-14T16:10:00Z",
    closedAt: this.closed ? "2026-12-15T01:30:00Z" : null, closedBy: this.closed ? this.userId : null, overdue: false,
    counts: { posted: 41, risk: 5, random: 7, rest: 29, value: "15230.40" } });

  answer(method: string, path: string, query: URLSearchParams, body: Json | null): Reply | undefined {
    const watched = path.startsWith("/api/agents") || path === "/api/auth/step-up" || path.startsWith("/api/erp/scanned");
    if (watched) this.calls.push({ method, path, body });
    if (path === "/api/auth/step-up") {
      if (body?.code !== "123456") return refuse(403, "STEP_UP_CODE_INVALID", "The code is not valid.");
      this.stepUp = "given";
      return { json: { verifiedUntil: "2026-12-15T01:35:00Z" } };
    }
    const decide = /^\/api\/agents\/actions\/([^/]+)\/(approve|reject)$/.exec(path);
    if (decide) {
      const action = this.actions.find((item) => item.id === decide[1]);
      if (!action) return refuse(404, "AGENT_ACTION_NOT_FOUND", "No such proposal.");
      if (action.status === "executed") return { json: { action: this.show(action), status: "executed", result: {}, alreadyExecuted: true } };
      if (action.status !== "pending") return refuse(409, "AGENT_ACTION_ALREADY_DECIDED", "Already decided.");
      if (decide[2] === "approve") { action.status = "executed"; this.runs += 1; } else action.status = "rejected";
      return { json: { action: this.show(action), status: action.status, result: null, alreadyExecuted: false } };
    }
    if (path === "/api/agents/actions") {
      const status = query.get("status");
      return { json: { items: this.actions.filter((item) => !status || item.status === status).map(this.show) } };
    }
    if (path.startsWith("/api/agents/actions/")) {
      const action = this.actions.find((item) => item.id === path.split("/").pop());
      return action ? { json: { ...this.show(action), events: [] } } : refuse(404, "AGENT_ACTION_NOT_FOUND", "No such proposal.");
    }
    if (path === "/api/agents/shadow/report") return { json: REPORT };
    if (path === "/api/agents/batches") return { json: { items: [this.summary()], missing: false, overdue: false, unreviewedDays: this.closed ? [] : ["2026-12-14"] } };
    const item = /^\/api\/agents\/batches\/[^/]+\/items\/([^/]+)$/.exec(path);
    if (item) {
      const found = [...this.picked, ...this.sample].find((one) => one.actionId === item[1])!;
      if (found.verdict === body?.decision) return refuse(409, "AGENT_BATCH_ITEM_DECIDED", "This item is already marked.");
      Object.assign(found, { verdict: body?.decision, reason: body?.reason ?? null, reviewedBy: this.userId, reviewedAt: "2026-12-15T01:30:00Z",
        reversalActionId: body?.decision === "flagged" ? NEEDS.reverse : null });
      return { json: { item: found, batch: this.batch() } };
    }
    if (path === `/api/agents/batches/${BATCH_ID}/close`) { this.closed = true; return { json: this.batch() }; }
    if (path === `/api/agents/batches/${BATCH_ID}`) return { json: this.batch() };
    if (path.startsWith("/api/agents/policy")) return this.settings(method, path, body);
    if (path.startsWith("/api/ledger/journals/")) {
      const index = Number(path.slice(-2)) - 1;
      const amount = 120 + index * 17.35;
      return { json: { id: path.split("/").pop(), date: "2026-12-14", description: "Synthetic journal", status: "posted", sourceType: "scanned", periodCode: "2026-12",
        postedBy: "Bills agent", postedAt: "2026-12-14T06:20:00Z", reversesJournalId: null, reversedByJournalId: null,
        lines: lines(["5100", "Office supplies"], amount, 0).map((line, lineNumber) => ({ ...line, lineNumber, accountType: "expense", description: "" })) } };
    }
    if (path === "/api/chart-of-accounts") return { json: CHART };
    if (path === "/api/ledger/accounts") return { json: CHART.map(({ id, code, name, accountClass }) => ({ id, code, name, accountType: accountClass })) };
    if (path === "/api/erp/posting-accounts" && method === "GET") return { json: PURPOSES };
    if (/^\/api\/erp\/scanned\/[^/]+\/post-preview$/.test(path)) return { json: this.preview(query.get("paidFromAccountId")) };
    if (/^\/api\/erp\/scanned\/[^/]+\/post$/.test(path)) { this.receiptPosted = true; return { json: { id: "j", status: "posted", idempotent: false, recordId: "r" } }; }
    return undefined;
  }

  /** A saved version, as this person's request or another admin's makes one. */
  save(changes: Json) {
    const version = Number(this.policy.version) + 1;
    this.policy = { ...this.policy, version, policyId: `policy-${version}`, settings: { ...(this.policy.settings as Json), ...changes } };
  }

  private preview(named: string | null): Json {
    const paidFrom = named || ((this.policy.settings as Json).receiptPaidFromAccountId as string | null);
    const from = CHART.find((account) => account.id === paidFrom);
    return { recordId: "r", journalDate: "2026-11-18", planHash: `hash-${paidFrom}`, totalDebit: from ? "54.20" : "0.00", totalCredit: from ? "54.20" : "0.00", balanced: true,
      alreadyPosted: this.receiptPosted, previouslyReversed: false, ...(from ? {} : { problem: "Choose the account the receipt was paid from." }),
      lines: from ? [{ accountId: "x", code: "5000", name: "Purchases", description: "Pantry supplies", debit: "54.20", credit: "0.00" },
        { accountId: from.id, code: from.code, name: from.name, description: "Paid from", debit: "0.00", credit: "54.20" }] : [] };
  }

  private settings(method: string, path: string, body: Json | null): Reply {
    if (method === "GET") return { json: this.policy };
    const stops = this.policy.stops as { company: boolean; lanes: string[]; details: Json[] };
    const lanes = this.policy.lanes as Json[];
    const row = (key: string) => ({ key, reason: body?.reason, pausedBy: this.userId, pausedAt: "2026-12-15T01:30:00Z" });
    if (path.endsWith("/policy/stop")) { stops.company = true; stops.details.push(row("*")); return { json: { paused: true } }; }
    const pause = /\/lanes\/([^/]+)\/pause$/.exec(path);
    if (pause) { stops.lanes.push(pause[1]); stops.details.push(row(pause[1])); lanes.find((lane) => lane.name === pause[1])!.paused = true; return { json: { paused: true } }; }
    if (!this.admin()) return refuse(403, "AGENT_POLICY_ROLE", "Only a local administrator can do this.");
    if (path.endsWith("/stop/lift")) { stops.company = false; stops.details = stops.details.filter((stop) => stop.key !== "*"); return { json: { paused: false } }; }
    if (method === "PUT" && this.stepUp === "needed") return refuse(403, "STEP_UP_REQUIRED", "Confirm with your authenticator code.");
    if (path.endsWith("/policy/settings")) {
      const changes = body?.settings as Json, lists = "excludedSupplierIds" in changes || "excludedCustomerIds" in changes;
      if (lists && !body?.expectedPolicyId) return refuse(422, "AGENT_POLICY_VERSION_REQUIRED", "Send the policyId these lists were read with as expectedPolicyId.");
      if (body?.expectedPolicyId && body.expectedPolicyId !== this.policy.policyId) return refuse(409, "AGENT_POLICY_VERSION_CHANGED", "Someone changed the settings since you opened them. Read them again.");
      if (changes.receiptPaidFromAccountId === "chart-1000") return refuse(422, "AGENT_POLICY_ACCOUNT_INVALID", "The paid-from account is not active.");
      this.save(changes);
      return { json: this.policy };
    }
    const lane = lanes.find((item) => path.endsWith(`/lanes/${item.name}`));
    if (lane) { Object.assign(lane, { mode: body?.mode, why: body?.mode === "live" ? null : body?.mode, on: body?.mode === "live" }); return { json: this.policy }; }
    return refuse(404, "NOT_FOUND", "Not found.");
  }
}
