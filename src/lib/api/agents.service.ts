import { get } from "./client";

/**
 * FE-01: the agent console reads three backend routes, and only reads them.
 *
 * - `GET /api/agents/actions` and `GET /api/agents/actions/{id}` (AG-04): the company's proposals, newest first, and
 *   one proposal with its events.
 * - `GET /api/agents/shadow/report` (AG-12): agreement, would-be-automatic errors and coverage per lane, live and
 *   replay evidence apart.
 *
 * All three are open to a company's local admin and accountant; a Super Admin is refused (403
 * `SUPER_ADMIN_NOT_ALLOWED`). This file has no approve or reject call on purpose: a shadow record can never be
 * decided (the backend answers 409 `AGENT_ACTION_SHADOW`), and deciding live proposals is FE-02's screen.
 */

export type AgentActionStatus = "pending" | "approved" | "rejected" | "executed" | "failed";
export const AGENT_ACTION_STATUSES: readonly AgentActionStatus[] = ["pending", "approved", "rejected", "executed", "failed"];

export interface AgentActor {
  id: string | null;
  name: string | null;
  role: string | null;
  /** Set when an agent proposed it: "bills", "bank", "controls", "intake". */
  agentKey?: string | null;
}

export interface AgentAction {
  id: string;
  seq: number;
  /** `area.verb`, e.g. "bills.shadow_chain". */
  action: string;
  /** The action's own plain words, from the backend's registry. */
  description: string | null;
  undo: string | null;
  effectClass: string | null;
  /** "shadow": a record of what an agent would have done; nothing changed. "live": a real proposal. */
  mode: string;
  tier: string | null;
  lane: string | null;
  /** Fixed reason codes from the policy engine (never a model's words), e.g. "failed:under_limit:over". */
  reasons: string[];
  status: AgentActionStatus;
  proposedBy: AgentActor;
  subject: { type: string; id: string | null } | null;
  arguments: unknown;
  proposal: unknown;
  evidence: unknown;
  planHash: string | null;
  policyVersion: number | null;
  createdAt: string | null;
  canDecide: boolean;
}

export interface AgentActionEvent {
  id: string;
  seq: number;
  /** "proposed", "approved", "rejected", "executed", "failed", "outcome_recorded", ... */
  type: string;
  actor: AgentActor;
  reason: string | null;
  detail: Record<string, unknown> | null;
  createdAt: string | null;
}

export interface AgentActionDetail extends AgentAction {
  events: AgentActionEvent[];
}

/** The numbers AG-12 reports for an agent, a lane or a supplier, over counted outcomes only. */
export interface ShadowNumbers {
  decided: number;
  agreed: number;
  /** agreed / decided, 4 decimal places as a string; null with nothing decided. */
  agreementRate: string | null;
  wouldBeAutomatic: number;
  wouldBeAutomaticErrors: number;
  /** wouldBeAutomatic / decided; for a lane, its share of every decided proposal of the same agent. */
  coverage: string | null;
}
export interface ShadowAgentRow extends ShadowNumbers { agent: string }
export interface ShadowLaneRow extends ShadowNumbers {
  lane: string;
  agent: string;
  /** Live section only. Information for the person deciding: nothing reads it to switch a lane. */
  meetsThreshold?: boolean;
}
export interface ShadowSupplierRow extends ShadowNumbers { supplierId: string; supplierName: string | null }
export interface ShadowSection {
  evidence: "live" | "replay";
  /** True for live: only live evidence counts towards a lane's gate. */
  gating: boolean;
  agents: ShadowAgentRow[];
  lanes: ShadowLaneRow[];
  suppliers: ShadowSupplierRow[];
}
export interface SupplierLevel {
  supplierId: string;
  supplierName: string | null;
  level: number;
  reason: string | null;
  changedAt: string | null;
}
export interface ShadowReport {
  companyEvidence: "live" | "replay";
  threshold: { agreement: string; minDecided: number; minDecidedByLane: Record<string, number>; maxWouldBeAutomaticErrors: number };
  live: ShadowSection;
  replay: ShadowSection;
  /** Shadow proposals nobody has decided yet, per agent. */
  pending: Record<string, number>;
  /** Outcomes left out of the numbers, by reason code. */
  notCounted: Record<string, number>;
  levels: SupplierLevel[];
  notice: string;
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const counts = (value: unknown): Record<string, number> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, number>) : {};

function section(value: unknown, evidence: "live" | "replay"): ShadowSection {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<ShadowSection>;
  return {
    evidence,
    // Only live evidence ever gates a lane, whatever a section says about itself.
    gating: evidence === "live",
    agents: list(raw.agents),
    lanes: list(raw.lanes),
    suppliers: list(raw.suppliers),
  };
}

/** Missing parts become empty, so an older backend or an empty company shows an empty report, not a crash. */
export function normaliseShadowReport(value: unknown): ShadowReport {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<ShadowReport>;
  return {
    companyEvidence: raw.companyEvidence === "replay" ? "replay" : "live",
    threshold: {
      agreement: raw.threshold?.agreement ?? "0.95",
      minDecided: raw.threshold?.minDecided ?? 50,
      minDecidedByLane: counts(raw.threshold?.minDecidedByLane),
      maxWouldBeAutomaticErrors: raw.threshold?.maxWouldBeAutomaticErrors ?? 0,
    },
    live: section(raw.live, "live"),
    replay: section(raw.replay, "replay"),
    pending: counts(raw.pending),
    notCounted: counts(raw.notCounted),
    levels: list(raw.levels),
    notice: typeof raw.notice === "string" ? raw.notice : "",
  };
}

function normaliseAction<T extends AgentAction>(value: T): T {
  return {
    ...value,
    reasons: list<string>(value?.reasons),
    proposedBy: value?.proposedBy ?? { id: null, name: null, role: null },
  };
}

/** The most the backend gives in one answer. A list this long may have more behind it. */
export const AGENT_ACTIONS_LIMIT = 200;
/** The company's proposals, newest first (the backend allows at most 200). */
export async function getAgentActions({ status, limit = AGENT_ACTIONS_LIMIT }: { status?: AgentActionStatus | ""; limit?: number } = {}): Promise<AgentAction[]> {
  const query = new URLSearchParams({ limit: String(Math.min(Math.max(Math.trunc(limit), 1), AGENT_ACTIONS_LIMIT)) });
  if (status) query.set("status", status);
  const body = await get<{ items?: AgentAction[] }>(`/api/agents/actions?${query}`);
  return list<AgentAction>(body?.items).map(normaliseAction);
}

/** One proposal and its events (the runs: proposed, approved, executed, failed, outcome recorded). */
export async function getAgentAction(id: string): Promise<AgentActionDetail> {
  const body = await get<AgentActionDetail>(`/api/agents/actions/${encodeURIComponent(id)}`);
  return { ...normaliseAction(body), events: list<AgentActionEvent>(body?.events) };
}

export async function getShadowReport(): Promise<ShadowReport> {
  return normaliseShadowReport(await get<unknown>("/api/agents/shadow/report"));
}

/** A shadow record can never be approved or rejected (409 AGENT_ACTION_SHADOW): the screen shows it read-only. */
export const isShadowRecord = (action: Pick<AgentAction, "mode">) => action.mode !== "live";
