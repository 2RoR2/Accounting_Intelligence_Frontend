import { browserTimeZone, formatCount, formatTime } from "@/lib/format";
import type { User } from "@/types";
import { requireRole } from "../permissions";
import { ApiError, api, connectSupportSession, json } from "./client";

/**
 * FIX-01: the Super Admin's support session for one company.
 *
 * The backend refuses a Super Admin's read of company financial paths unless the request carries
 * `X-Support-Session` with an active session that admin opened (main.py, `_support_session_for_request`).
 * The session ID is kept in this module's memory only: never in browser storage, a cookie or a URL.
 * A reload loses it; the server ends it by itself at its expiry (30 minutes at most).
 */

export const SUPPORT_SESSION_REQUIRED = "SUPPORT_SESSION_REQUIRED";
export const SUPPORT_SESSION_INVALID = "SUPPORT_SESSION_INVALID";
export const SUPPORT_REASON_MIN = 3;
export const SUPPORT_REASON_MAX = 4000;
export const SUPPORT_DURATIONS = [15, 30] as const;
/** The client stops sending the header this long before the server's expiry. */
export const SUPPORT_EXPIRY_MARGIN_MS = 5000;

export type SupportSession = {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantCode: string;
  reason: string;
  /** Client clock (Date.now()) at which the header stops being sent. */
  endsAt: number;
};

/** Why the dialog was asked for. */
export type SupportDialogCause = "manual" | "refused" | "expired" | "invalid";
export type SupportDialogRequest = { tenantId: string | null; cause: SupportDialogCause };
export type SupportEndReason = "user" | "expired" | "invalid" | "signout" | "replaced";

export type SupportState = {
  session: SupportSession | null;
  /** The company whose screen is on view, or null for a platform screen. */
  screenTenantId: string | null;
  dialog: SupportDialogRequest | null;
  /** Counts refusals, so a screen can react to the ones that happen while it is shown. */
  refusals: number;
  lastEnded: { reason: SupportEndReason; tenantId: string } | null;
};

type SupportSessionResponse = {
  id: string;
  tenantId: string;
  tenantCode?: string;
  tenantName?: string;
  reason?: string;
  grantedAt?: string;
  expiresAt?: string;
};

let state: SupportState = { session: null, screenTenantId: null, dialog: null, refusals: 0, lastEnded: null };
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function update(next: Partial<SupportState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function subscribeSupportSession(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function getSupportState(): SupportState {
  return state;
}

/** The open session, or null once it has ended or reached its end time. */
export function getSupportSession(now = Date.now()): SupportSession | null {
  if (state.session && now >= state.session.endsAt) expire();
  return state.session;
}

function clearTimer() {
  if (expiryTimer !== undefined) clearTimeout(expiryTimer);
  expiryTimer = undefined;
}

function drop(reason: SupportEndReason) {
  const session = state.session;
  clearTimer();
  if (!session) return;
  update({ session: null, lastEnded: { reason, tenantId: session.tenantId } });
}

/** The end time passed. The header stops; the next refused screen of that company asks again. */
function expire() {
  drop("expired");
}

/**
 * Parses the backend's `str(datetime)` ("2026-12-18 10:00:00.123456+00:00") as well as ISO 8601.
 * Returns NaN when the text is not a timestamp.
 */
export function parseServerTime(value: string | undefined): number {
  if (!value) return Number.NaN;
  const iso = value.trim().replace(" ", "T").replace(/(\.\d{3})\d+/, "$1").replace(/([+-]\d{2})$/, "$1:00");
  return Date.parse(iso);
}

/** When the header must stop, on this browser's clock: the server's length, counted from now, less a margin. */
export function sessionEndsAt(response: Pick<SupportSessionResponse, "grantedAt" | "expiresAt">, durationMinutes: number, now = Date.now()): number {
  const length = parseServerTime(response.expiresAt) - parseServerTime(response.grantedAt);
  const ms = Number.isFinite(length) && length > 0 ? length : durationMinutes * 60_000;
  return now + Math.max(0, ms - SUPPORT_EXPIRY_MARGIN_MS);
}

export function validateSupportReason(reason: string): string | null {
  const length = reason.trim().length;
  if (length < SUPPORT_REASON_MIN) return `Give a reason of at least ${SUPPORT_REASON_MIN} characters.`;
  if (length > SUPPORT_REASON_MAX) return `Keep the reason under ${formatCount(SUPPORT_REASON_MAX)} characters.`;
  return null;
}

/** Opens a read-only support session for one company. An open session for another company is ended first. */
export async function startSupportSession(
  user: User,
  input: { tenantId: string; reason: string; durationMinutes: number },
  now: () => number = Date.now,
): Promise<SupportSession> {
  requireRole(user, ["SUPER_ADMIN"]);
  const problem = validateSupportReason(input.reason);
  if (problem) throw new Error(problem);
  if (!input.tenantId.trim()) throw new Error("Choose a company.");
  if (!SUPPORT_DURATIONS.includes(input.durationMinutes as (typeof SUPPORT_DURATIONS)[number])) {
    throw new Error(`Choose ${SUPPORT_DURATIONS.join(" or ")} minutes.`);
  }
  if (getSupportSession()) await endSupportSession(user, "replaced").catch(() => undefined);
  const response = await api<SupportSessionResponse>("/api/support-sessions", json("POST", {
    tenantId: input.tenantId,
    reason: input.reason.trim(),
    durationMinutes: input.durationMinutes,
  }));
  if (!response || typeof response.id !== "string" || !response.id.trim()) {
    throw new Error("The server did not confirm a support session. Try again.");
  }
  const session: SupportSession = {
    id: response.id,
    tenantId: response.tenantId || input.tenantId,
    tenantName: response.tenantName || "this company",
    tenantCode: response.tenantCode || "",
    reason: response.reason || input.reason.trim(),
    endsAt: sessionEndsAt(response, input.durationMinutes, now()),
  };
  clearTimer();
  expiryTimer = setTimeout(() => expire(), Math.max(0, session.endsAt - now()));
  update({ session, dialog: null, lastEnded: null });
  return session;
}

/**
 * Ends the open session. The header stops at once; the server is told afterwards. A 404 means the server had
 * already ended it. Any other failure is reported, and the server ends the session at its expiry.
 */
export async function endSupportSession(user: User, reason: SupportEndReason = "user"): Promise<void> {
  requireRole(user, ["SUPER_ADMIN"]);
  const session = state.session;
  if (!session) return;
  drop(reason);
  try {
    await api(`/api/support-sessions/${encodeURIComponent(session.id)}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return;
    const at = formatTime(session.endsAt + SUPPORT_EXPIRY_MARGIN_MS, { timeZone: browserTimeZone() });
    throw new Error(`The session ended on this screen, but the server did not confirm it. It ends on the server by itself at ${at}.`);
  }
}

const SESSION_PAGES = ["records", "processing", "performance", "reports", "audit"];
/** A page that shows one company's data as a whole, so it is read only inside a support session. */
export const isSupportSessionPage = (path: readonly string[]) => path[0] === "admin" && SESSION_PAGES.includes(path[1] ?? "");

/**
 * The company a Super Admin route shows, or null for a platform screen. `path` is the route as the Application
 * gets it: `["admin", "tenants", id]` is a company page, `["admin", "records", id]` a company's records, and
 * a page of SESSION_PAGES with no company in its address shows the session's company.
 */
export function supportScreenTenant(path: readonly string[], sessionTenantId: string | null): string | null {
  const [area, page, id] = path;
  if (area !== "admin") return null;
  if ((page === "tenants" || page === "records") && id) return id;
  return isSupportSessionPage(path) ? sessionTenantId : null;
}

/** Why a company screen needs a session now, for the dialog's first line. */
export function supportDialogCause(lastEnded: SupportState["lastEnded"]): SupportDialogCause {
  if (lastEnded?.reason === "expired") return "expired";
  if (lastEnded?.reason === "invalid") return "invalid";
  return "refused";
}

/** The company whose screen is on view (its company page or a record page), or null for a platform screen. */
export function setSupportScreen(tenantId: string | null) {
  if (state.screenTenantId !== tenantId) update({ screenTenantId: tenantId });
}

export function requestSupportSession(tenantId: string | null, cause: SupportDialogCause = "manual") {
  update({ dialog: { tenantId, cause } });
}
export function closeSupportDialog() {
  if (state.dialog) update({ dialog: null });
}

/** The ID to send, or null. Only while a session is open and the screen on view is that company's. */
export function supportSessionHeader(now = Date.now()): string | null {
  const session = getSupportSession(now);
  return session && state.screenTenantId === session.tenantId ? session.id : null;
}

/** A 403 from the backend with a support code. */
export function noteSupportRefusal(code: string) {
  if (code !== SUPPORT_SESSION_REQUIRED && code !== SUPPORT_SESSION_INVALID) return;
  if (code === SUPPORT_SESSION_INVALID) drop("invalid");
  update({ refusals: state.refusals + 1 });
}

export function isSupportRefusal(error: unknown): boolean {
  const code = error instanceof ApiError ? error.details?.code : undefined;
  return error instanceof ApiError && error.status === 403 && (code === SUPPORT_SESSION_REQUIRED || code === SUPPORT_SESSION_INVALID);
}

/** Forgets the session without a request: someone is signing in or out. */
export function forgetSupportSession() {
  drop("signout");
  if (state.dialog) update({ dialog: null });
}

connectSupportSession({
  header: () => supportSessionHeader(),
  refused: noteSupportRefusal,
  identityChanging: forgetSupportSession,
});
