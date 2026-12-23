import { api, get, post } from "./client";
import type { AgentActionDetail } from "./agents.service";

/**
 * FE-02: the calls a person makes to supervise the agents. The read-only calls stay in `agents.service.ts` (FE-01).
 *
 * - AG-04: approve or reject one proposal. The server runs an approved action once; asking again returns the first
 *   result (`alreadyExecuted`).
 * - AG-17: the daily review batch.
 * - AG-05: the company's settings, lanes, stop switch and pauses. An accountant can only stop; the server refuses
 *   everything else to them (403 `AGENT_POLICY_ROLE`).
 *
 * None of these writes is repeated by the client on its own (they are not in `RETRY_SAFE_WRITES`). When an answer is
 * lost the screen reads the server again before it offers another try: see `isUnknownOutcome` in `supervision-logic.ts`.
 */

// ------------------------------------------------------------------------------------------------ proposals (AG-04)

export interface DecisionAnswer {
  action: AgentActionDetail;
  status: string;
  result: Record<string, unknown> | null;
  alreadyExecuted: boolean;
}
const actionPath = (id: string) => `/api/agents/actions/${encodeURIComponent(id)}`;
export const approveAgentAction = (id: string) => post<DecisionAnswer>(`${actionPath(id)}/approve`, {});
export const rejectAgentAction = (id: string, reason: string) => post<DecisionAnswer>(`${actionPath(id)}/reject`, { reason: reason.trim() });
/** The longest reason the decision and settings routes take. */
export const REASON_MAX = 2000;

// ------------------------------------------------------------------------------------------- the daily batch (AG-17)

export type BatchVerdict = "fine" | "flagged";
export interface BatchEntry {
  actionId: string;
  seq: number;
  action: string;
  lane: string | null;
  subject: { type: string; id: string | null } | null;
  executedAt: string | null;
  journalId: string | null;
  journalDate: string | null;
  amount: string | null;
  documentId: string | null;
  sourceChannel: string | null;
  part: "picked" | "sample" | "rest";
  /** Why a rule picked it, e.g. "first_of_party". */
  rules: string[];
  verdict: BatchVerdict | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reason: string | null;
  /** The proposal to reverse its journal that a flag made; a local admin decides it. */
  reversalActionId: string | null;
  /** On a sampled item: 1 in N of its lane was drawn. */
  oneIn?: number;
}
export interface BatchSummary {
  id: string;
  date: string;
  status: "open" | "closed";
  counts: { posted?: number; risk?: number; random?: number; rest?: number; value?: string | null; fine?: number; flagged?: number };
  createdAt: string | null;
  closedAt: string | null;
  closedBy: string | null;
  overdue: boolean;
}
export interface BatchView extends BatchSummary {
  picked: BatchEntry[];
  sample: BatchEntry[];
  notSelected: { items: number; value: string | null; list: BatchEntry[] };
  toMark: number;
}
export interface BatchList { items: BatchSummary[]; missing: boolean; overdue: boolean; unreviewedDays: string[] }

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const entries = (value: unknown) => list<BatchEntry>(value).map((entry) => ({ ...entry, rules: list<string>(entry.rules) }));

export function normaliseBatchList(value: unknown): BatchList {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<BatchList>;
  return {
    items: list<BatchSummary>(raw.items).map((item) => ({ ...item, counts: item.counts ?? {} })),
    missing: Boolean(raw.missing),
    overdue: Boolean(raw.overdue),
    unreviewedDays: list<string>(raw.unreviewedDays),
  };
}
export function normaliseBatch(value: BatchView): BatchView {
  return {
    ...value,
    counts: value.counts ?? {},
    picked: entries(value.picked),
    sample: entries(value.sample),
    notSelected: { items: value.notSelected?.items ?? 0, value: value.notSelected?.value ?? null, list: entries(value.notSelected?.list) },
  };
}

const batchPath = (id: string) => `/api/agents/batches/${encodeURIComponent(id)}`;
export const getReviewBatches = async () => normaliseBatchList(await get<unknown>("/api/agents/batches"));
export const getReviewBatch = async (id: string) => normaliseBatch(await get<BatchView>(batchPath(id)));
/** Makes the batch of every past day that has automatic items and none yet. Safe to repeat: a day gets one batch. */
export const prepareReviewBatches = () => post<{ prepared: BatchSummary[] }>("/api/agents/batches/prepare", {});
export const markBatchItem = async (batchId: string, actionId: string, decision: BatchVerdict, reason?: string) =>
  normaliseBatch((await post<{ item: BatchEntry; batch: BatchView }>(
    `${batchPath(batchId)}/items/${encodeURIComponent(actionId)}`, reason ? { decision, reason: reason.trim() } : { decision },
  )).batch);
export const closeReviewBatch = async (batchId: string) => normaliseBatch(await post<BatchView>(`${batchPath(batchId)}/close`, {}));
export const BATCH_REASON_MAX = 500;

// ------------------------------------------------------------------------------------ settings, lanes, stops (AG-05)

export type LaneMode = "off" | "shadow" | "live";
/** What a local admin confirms before a lane goes live. Sent back exactly as read, so a changed figure is refused. */
export interface LaneFigures {
  limit: string | null;
  dailyCapItems: number;
  dailyCapValue: string;
  sampleOneIn: number;
  startSampleOneIn: number;
  startItems: number;
}
export interface PolicyLane {
  name: string;
  action: string;
  tier: string;
  limit: "amount" | "small_items" | null;
  description: string;
  mode: LaneMode;
  owner: string | null;
  ownerActive: boolean;
  confirmed: LaneFigures | null;
  confirmedAt: string | null;
  figures: LaneFigures;
  /** Whether it acts now, and why not: "paused", "off", "shadow", "owner_left" or "unconfirmed". */
  on: boolean;
  why: string | null;
  paused: boolean;
}
export interface PolicySettings {
  amountLimit: string;
  smallItemsLimit: string;
  sampleOneIn: number;
  newLaneSampleOneIn: number;
  newLaneItems: number;
  smallReceiptSampleOneIn: number;
  smallReceiptItems: number;
  dailyCapItems: number;
  dailyCapValue: string;
  messagesPerDay: number;
  reviewLapseDays: number;
  excludedReceiptTypes: string[];
  /** AG-05's second part. A server without it leaves all three out, and then no screen offers them. */
  excludedSupplierIds?: string[];
  excludedCustomerIds?: string[];
  receiptPaidFromAccountId?: string | null;
}
export interface PolicyStop { key: string; reason: string | null; pausedBy: string | null; pausedAt: string | null }
export interface AgentPolicy {
  version: number;
  /** The version in force, sent back when a list is saved. */
  policyId?: string;
  settings: PolicySettings;
  platform: { version: number; amountCeiling: string; smallItemsCeiling: string; sampleFloorOneIn: number };
  lanes: PolicyLane[];
  stops: { company: boolean; platformHold: boolean; lanes: string[]; agents: string[]; details: PolicyStop[] };
  batch: { missing: boolean; overdue: boolean; unreviewedDays: string[] };
  twoPeopleAbove: string | null;
  usage: Record<string, { items: number; value: string | null }>;
}
/** The stop switch's own row in `stops.details`; `stops.company` is also true during a platform hold. */
export const COMPANY_STOP_KEY = "*";
export const AGENT_STOP_PREFIX = "agent.";

export function normalisePolicy(value: AgentPolicy): AgentPolicy {
  const stops: Partial<AgentPolicy["stops"]> = value.stops ?? {};
  return {
    ...value,
    lanes: list<PolicyLane>(value.lanes),
    settings: { ...value.settings, excludedReceiptTypes: list<string>(value.settings?.excludedReceiptTypes) },
    stops: {
      company: Boolean(stops.company), platformHold: Boolean(stops.platformHold),
      lanes: list(stops.lanes), agents: list(stops.agents), details: list(stops.details),
    },
    batch: { missing: Boolean(value.batch?.missing), overdue: Boolean(value.batch?.overdue), unreviewedDays: list(value.batch?.unreviewedDays) },
    usage: value.usage ?? {},
  };
}

const POLICY = "/api/agents/policy";
const put = <T>(path: string, body: unknown) => api<T>(path, { method: "PUT", body: JSON.stringify(body) });
const noteOf = (note: string) => note.trim() || null;
export const getAgentPolicy = async () => normalisePolicy(await get<AgentPolicy>(POLICY));
/** `expectedPolicyId`: the version the person saw. A list is sent whole, so the server refuses it on top of any other. */
export const savePolicySettings = (settings: Partial<PolicySettings>, note: string, expectedPolicyId?: string) =>
  put<unknown>(`${POLICY}/settings`, { settings, ...(expectedPolicyId ? { expectedPolicyId } : {}), note: noteOf(note) });
export const setLaneMode = (lane: PolicyLane, mode: LaneMode, note: string) =>
  put<unknown>(`${POLICY}/lanes/${encodeURIComponent(lane.name)}`, { mode, ...(mode === "live" ? { confirm: lane.figures } : {}), note: noteOf(note) });
export const setTwoPeopleAbove = (amount: string | null, note: string) => put<unknown>(`${POLICY}/two-people`, { amount, note: noteOf(note) });

/** RBAC-05 (round 16): proves a fresh authenticator code for this session. Sent once; it is never retried or stored. */
export const sendStepUpCode = (code: string) => post<{ verifiedUntil: string }>("/api/auth/step-up", { code });

export type StopTarget = { kind: "company" } | { kind: "lane"; name: string } | { kind: "agent"; name: string };
const stopPath = (target: StopTarget) => target.kind === "company" ? `${POLICY}/stop` : `${POLICY}/${target.kind}s/${encodeURIComponent(target.name)}`;
/** Sets the stop switch or a pause. Set already: the first reason stays and the answer says `alreadyPaused`. */
export const stopAutomation = (target: StopTarget, reason: string) =>
  post<{ paused: boolean; alreadyPaused?: boolean }>(target.kind === "company" ? stopPath(target) : `${stopPath(target)}/pause`, { reason: reason.trim() });
/** Local admin only. */
export const resumeAutomation = (target: StopTarget, reason: string) =>
  post<{ paused: boolean }>(target.kind === "company" ? `${stopPath(target)}/lift` : `${stopPath(target)}/resume`, { reason: reason.trim() });
