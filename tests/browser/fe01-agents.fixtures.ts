/**
 * FE-01: synthetic answers for the agent routes (AG-04's proposals, AG-12's shadow report), in the shapes the backend
 * sends on `features`. No real company, supplier or person: names are invented and ids are made up.
 */
const BILLS_AGENT = { id: "aaaaaaaa-0000-4000-8000-0000000000a1", name: "Bills agent", role: "agent", agentKey: "bills" };
const BANK_AGENT = { id: "aaaaaaaa-0000-4000-8000-0000000000a2", name: "Bank agent", role: "agent", agentKey: "bank" };
const CONTROLS_AGENT = { id: "aaaaaaaa-0000-4000-8000-0000000000a3", name: "Controls agent", role: "agent", agentKey: "controls" };
const REVIEWER = { id: "aaaaaaaa-0000-4000-8000-0000000000b1", name: "Synthetic Reviewer", role: "local_admin" };

const base = {
  undo: null, effectClass: "status", arguments: { documentId: "33333333-3333-4333-8333-333333333301" },
  proposal: { journal: { debit: "Utilities", credit: "Payables", amount: "412.60" } }, evidence: { fieldsVerified: 9 },
  planHash: "synthetic-plan-hash", policyVersion: 3, canDecide: false,
};

export const SHADOW_BILL_ID = "aaaaaaaa-0000-4000-8000-000000000001";
export const ACTIONS = [
  {
    ...base, id: SHADOW_BILL_ID, seq: 15, action: "bills.shadow_chain", description: "Prepare a supplier bill for posting",
    mode: "shadow", tier: "tier3", lane: null, status: "pending", proposedBy: BILLS_AGENT,
    reasons: ["lane:bill.known_supplier", "failed:lane_on:shadow", "passed:under_limit", "passed:supplier_level", "shadow:bill.known_supplier"],
    subject: { type: "document", id: "33333333-3333-4333-8333-333333333301" }, createdAt: "2026-12-15T00:40:00Z",
  },
  {
    ...base, id: "aaaaaaaa-0000-4000-8000-000000000002", seq: 14, action: "bank.confirm_match", description: "Confirm a bank match",
    mode: "shadow", tier: "tier3", lane: null, status: "pending", proposedBy: BANK_AGENT,
    reasons: ["lane:bank.match.reference", "failed:lane_on:shadow", "passed:under_limit", "shadow:bank.match.reference"],
    subject: { type: "bank_transaction", id: "44444444-4444-4444-8444-444444444402" }, createdAt: "2026-12-14T09:10:00Z",
  },
  {
    ...base, id: "aaaaaaaa-0000-4000-8000-000000000003", seq: 13, action: "document.submit_for_review", description: "Send a document for review",
    mode: "live", tier: "tier3", lane: null, status: "executed", proposedBy: BILLS_AGENT, reasons: ["no_lane"],
    subject: { type: "document", id: "33333333-3333-4333-8333-333333333302" }, createdAt: "2026-12-13T03:00:00Z",
  },
  {
    ...base, id: "aaaaaaaa-0000-4000-8000-000000000004", seq: 12, action: "bank.confirm_match", description: "Confirm a bank match",
    mode: "live", tier: "tier3", lane: null, status: "pending", proposedBy: BANK_AGENT, reasons: ["stop:company"], canDecide: true,
    subject: { type: "bank_transaction", id: "44444444-4444-4444-8444-444444444404" }, createdAt: "2026-12-12T05:00:00Z",
  },
  {
    ...base, id: "aaaaaaaa-0000-4000-8000-000000000005", seq: 11, action: "document.post_bill", description: "Post a supplier bill",
    mode: "live", tier: "tier3", lane: null, status: "failed", proposedBy: BILLS_AGENT, reasons: ["ceiling:two_people"],
    subject: { type: "document", id: "33333333-3333-4333-8333-333333333305" }, createdAt: "2026-12-11T05:00:00Z",
  },
];

export function detail(id: string) {
  const action = ACTIONS.find((item) => item.id === id);
  if (!action) return undefined;
  const at = action.createdAt;
  const events = action.mode === "shadow"
    ? [
      { id: `${id}-e1`, seq: 1, type: "proposed", actor: action.proposedBy, reason: null, detail: null, createdAt: at },
      { id: `${id}-e2`, seq: 2, type: "outcome_recorded", actor: CONTROLS_AGENT, reason: null,
        detail: { counted: true, agreed: true, evidence: "live" }, createdAt: "2026-12-15T01:00:00Z" },
    ]
    : [
      { id: `${id}-e1`, seq: 1, type: "proposed", actor: action.proposedBy, reason: null, detail: null, createdAt: at },
      ...(action.status === "executed" || action.status === "failed" ? [
        { id: `${id}-e2`, seq: 2, type: "approved", actor: REVIEWER, reason: "Checked against the page image.", detail: null, createdAt: at },
        { id: `${id}-e3`, seq: 3, type: action.status, actor: REVIEWER, reason: null, detail: null, createdAt: at },
      ] : []),
    ];
  return { ...action, events };
}

const numbers = (decided: number, agreed: number, automatic: number, errors: number, whole = decided) => ({
  decided, agreed, agreementRate: decided ? (agreed / decided).toFixed(4) : null,
  wouldBeAutomatic: automatic, wouldBeAutomaticErrors: errors, coverage: whole ? (automatic / whole).toFixed(4) : null,
});

const PAPER = { supplierId: "55555555-5555-4555-8555-555555555501", supplierName: "Synthetic Paper Supplies Sdn Bhd" };
const POWER = { supplierId: "55555555-5555-4555-8555-555555555502", supplierName: "Contoh Utilities Sdn Bhd" };

export const REPORT = {
  companyEvidence: "live",
  threshold: { agreement: "0.95", minDecided: 50, minDecidedByLane: { "receipt.small": 100 }, maxWouldBeAutomaticErrors: 0 },
  live: {
    evidence: "live", gating: true,
    agents: [{ agent: "bills", ...numbers(52, 50, 30, 1) }, { agent: "bank", ...numbers(60, 60, 55, 0) }],
    lanes: [
      { lane: "bank.match.reference", agent: "bank", ...numbers(55, 55, 55, 0, 60), meetsThreshold: true },
      { lane: "bank.match.unique", agent: "bank", ...numbers(0, 0, 0, 0, 60), meetsThreshold: false },
      { lane: "bill.known_supplier", agent: "bills", ...numbers(20, 19, 20, 1, 52), meetsThreshold: false },
      { lane: "bill.prepare", agent: "bills", ...numbers(10, 10, 10, 0, 52), meetsThreshold: false },
      { lane: "bill.recurring", agent: "bills", ...numbers(0, 0, 0, 0, 52), meetsThreshold: false },
    ],
    suppliers: [{ ...POWER, ...numbers(9, 8, 9, 1) }, { ...PAPER, ...numbers(12, 12, 11, 0) }],
  },
  replay: {
    evidence: "replay", gating: false,
    agents: [{ agent: "bills", ...numbers(40, 39, 25, 1) }, { agent: "bank", ...numbers(22, 22, 22, 0) }],
    lanes: [
      { lane: "bank.match.reference", agent: "bank", ...numbers(22, 22, 22, 0) },
      { lane: "bank.match.unique", agent: "bank", ...numbers(0, 0, 0, 0, 22) },
      { lane: "bill.known_supplier", agent: "bills", ...numbers(15, 15, 15, 0, 40) },
      { lane: "bill.prepare", agent: "bills", ...numbers(10, 9, 10, 1, 40) },
      { lane: "bill.recurring", agent: "bills", ...numbers(0, 0, 0, 0, 40) },
    ],
    suppliers: [],
  },
  pending: { bills: 3, bank: 1 },
  notCounted: { not_a_person: 2, newer_proposal: 1 },
  levels: [{ ...PAPER, level: 1, reason: "three_in_a_row:live", changedAt: "2026-12-10T08:00:00Z" }],
  notice: "Replay evidence comes from seeded demo data with known answers; it is shown apart and never counts towards a lane's gate. Live evidence comes from this company's own people.",
};
