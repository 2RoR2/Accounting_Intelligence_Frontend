import { get, post } from "./client";

/**
 * FE-11: the platform stop (backend RBAC-03, `services/routes/agents/platform_hold.py`). Super Admin only; the backend
 * refuses every other role. A hold is a layer over a company's agent settings: placing and lifting one change none of
 * them. This file has no call that switches a lane on or changes a company's limit, on purpose.
 */
export interface PlatformHold {
  id: string;
  scope: "company" | "all";
  tenantId: string | null;
  companyName: string | null;
  reason: string;
  placedBy: string | null;
  placedByName?: string | null;
  placedAt: string;
  inForce: boolean;
  liftedBy: string | null;
  liftedByName?: string | null;
  liftedAt: string | null;
  liftReason: string | null;
}

/** How many of a company's lanes are in each mode the company chose. Counts only: no amount, supplier or document. */
export interface LaneCounts { off: number; shadow: number; live: number }
/** One item per active company. `held`: a platform hold on it or on every company, not the company's own stop switch. */
export interface CompanyLanes { tenantId: string; companyName: string; held: boolean; lanes: LaneCounts }

/** The backend's limits: the longest reason, and the most holds one list returns (newest first). */
export const HOLD_REASON_MAX = 2000;
export const HOLD_LIST_LIMIT = 200;

const HOLDS = "/api/agents/policy/platform/holds";

export const getPlatformHolds = async () => (await get<{ items: PlatformHold[] }>(HOLDS)).items;
export const getCompanyLanes = async () => (await get<{ items: CompanyLanes[] }>("/api/agents/policy/platform/lanes")).items;

export const stopCompany = (tenantId: string, reason: string) =>
  post<PlatformHold>(HOLDS, { scope: "company", tenantId, reason: reason.trim() });
export const stopAllCompanies = (reason: string) => post<PlatformHold>(HOLDS, { scope: "all", reason: reason.trim() });
export const liftHold = (holdId: string, reason: string) =>
  post<PlatformHold>(`${HOLDS}/lift`, { holdId, reason: reason.trim() });
