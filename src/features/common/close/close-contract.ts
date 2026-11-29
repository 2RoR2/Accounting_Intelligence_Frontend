/**
 * Month-end close assistant: the response shapes (backend docs/api/close-assistant.md) and the rules that need no
 * browser, so the page can be rendered and tested directly.
 *
 * AccordAI checks the month and finds what is missing; the accountant decides and signs off. Nothing here posts,
 * pays or sends: the request list is copied by the person, and sign-off only closes the period for posting.
 */

export type CheckStatus = "pass" | "fail" | "off";
export type Severity = "high" | "medium" | "low";
export type MissingKind = "bank_payment" | "cash_withdrawal" | "recurring_bill" | "other";

export interface CloseLink { label: string; path: string }
export interface CloseEvidence { label: string; value: string; href?: string }
export interface ClosePeriod {
  code: string; label: string; startsOn: string; endsOn: string;
  status: "open" | "closed" | null; periodId: string | null; source: "accounting_period" | "calendar_month";
}
export interface CloseCheck {
  key: string; title: string; status: CheckStatus; blocking: boolean; detail: string; count: number;
  fix: CloseLink | null; evidence: CloseEvidence[];
}
export interface MissingDocument {
  id: string; kind: MissingKind; severity: Severity; date: string; amount: string; currency: string;
  payee: string; need: string; reason: string; evidence: CloseEvidence[]; fix: CloseLink | null; basis: string;
}
export interface RequestList { subject: string; body: string; lines: string[]; count: number; wording: string; note: string }
export interface SignOffEntry { action: "signed_off" | "closed" | "reopened"; by: string; at: string; score?: string; note?: string }
export interface CloseState {
  asOf: string; aiAssist: boolean; period: ClosePeriod; periods: ClosePeriod[];
  score: { passed: number; total: number; percent: number; label: string; blockingFailures: string[] };
  ready: boolean; checks: CloseCheck[];
  missing: { count: number; summary: string; items: MissingDocument[] };
  requestList: RequestList;
  signOff: { allowed: boolean; reason: string | null; history: SignOffEntry[] };
}

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0);
const record = (value: unknown): Record<string, unknown> =>
  (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function link(raw: unknown): CloseLink | null {
  const item = record(raw);
  return text(item.path) ? { label: text(item.label) || "Open", path: text(item.path) } : null;
}
function evidence(raw: unknown): CloseEvidence[] {
  return list(raw).map((entry) => {
    const item = record(entry);
    return { label: text(item.label), value: text(item.value), href: text(item.href) || undefined };
  }).filter((entry) => entry.label || entry.value);
}
function period(raw: unknown): ClosePeriod {
  const item = record(raw);
  const status = text(item.status);
  return {
    code: text(item.code), label: text(item.label) || text(item.code), startsOn: text(item.startsOn), endsOn: text(item.endsOn),
    status: status === "open" || status === "closed" ? status : null, periodId: text(item.periodId) || null,
    source: text(item.source) === "accounting_period" ? "accounting_period" : "calendar_month",
  };
}
const severity = (raw: unknown): Severity => (raw === "high" || raw === "low" ? raw : "medium");
const checkStatus = (raw: unknown): CheckStatus => (raw === "pass" || raw === "off" ? raw : "fail");
const missingKind = (raw: unknown): MissingKind =>
  (raw === "bank_payment" || raw === "cash_withdrawal" || raw === "recurring_bill" ? raw : "other");

export function normaliseClose(raw: unknown): CloseState {
  const body = record(raw);
  const score = record(body.score);
  const missing = record(body.missingDocuments);
  const request = record(body.requestList);
  const signOff = record(body.signOff);
  const checks = list(body.checks).map((entry): CloseCheck => {
    const item = record(entry);
    return { key: text(item.key), title: text(item.title), status: checkStatus(item.status), blocking: item.blocking === true,
      detail: text(item.detail), count: num(item.count), fix: link(item.fix), evidence: evidence(item.evidence) };
  }).filter((check) => check.key);
  const items = list(missing.items).map((entry): MissingDocument => {
    const item = record(entry);
    return { id: text(item.id), kind: missingKind(item.kind), severity: severity(item.severity), date: text(item.date),
      amount: text(item.amount), currency: text(item.currency) || "MYR", payee: text(item.payee), need: text(item.need),
      reason: text(item.reason), evidence: evidence(item.evidence), fix: link(item.fix), basis: text(item.basis) };
  }).filter((item) => item.id);
  const passed = num(score.passed), total = num(score.total);
  return {
    asOf: text(body.asOf), aiAssist: body.aiAssist === true, period: period(body.period), periods: list(body.periods).map(period),
    score: { passed, total, percent: total ? Math.round((100 * passed) / total) : 0,
      label: text(score.label) || `${passed} of ${total} checks pass`,
      blockingFailures: list(score.blockingFailures).map(text).filter(Boolean) },
    ready: body.ready === true, checks,
    missing: { count: num(missing.count) || items.length, summary: text(missing.summary), items },
    requestList: { subject: text(request.subject), body: text(request.body), lines: list(request.lines).map(text),
      count: num(request.count), wording: text(request.wording) || "template", note: text(request.note) },
    signOff: { allowed: signOff.allowed === true, reason: text(signOff.reason) || null,
      history: list(signOff.history).map((entry): SignOffEntry => {
        const item = record(entry);
        const action = text(item.action);
        return { action: action === "closed" || action === "reopened" ? action : "signed_off", by: text(item.by), at: text(item.at),
          score: text(item.score) || undefined, note: text(item.note) || undefined };
      }) },
  };
}

// ---------------------------------------------------------------- display rules

/** The ring's tone: green when nothing blocks, amber when only judgement checks fail, red when a blocking check fails. */
export function scoreTone(state: Pick<CloseState, "ready" | "checks">): "good" | "warn" | "bad" {
  if (!state.ready) return "bad";
  return state.checks.some((check) => check.status === "fail") ? "warn" : "good";
}

/** SVG stroke for a ring of radius r showing `percent` (0–100). */
export function ringDash(percent: number, radius: number): { circumference: number; dash: number } {
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  return { circumference, dash: (clamped / 100) * circumference };
}

export function headline(state: CloseState): string {
  if (state.period.status === "closed") return `${state.period.label} is closed`;
  if (state.ready) return `${state.period.label} is ready to sign off`;
  const blocking = state.score.blockingFailures.length;
  return `${blocking} ${blocking === 1 ? "check blocks" : "checks block"} the close`;
}

/** "RM 1,850.00" for ringgit, as the request list writes it. */
export function money(amount: string, currency = "MYR"): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  const formatted = Math.abs(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${value < 0 ? "-" : ""}${currency === "MYR" ? "RM" : currency} ${formatted}`;
}

export function shortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(match[2]) - 1];
  return `${Number(match[3])} ${month} ${match[1]}`;
}

export const KIND_TEXT: Record<MissingKind, string> = {
  bank_payment: "Payment with no document", cash_withdrawal: "Cash withdrawal, no receipts",
  recurring_bill: "Regular bill not received", other: "Missing document",
};

/** What Copy puts on the clipboard: the subject, a blank line, then the message. */
export const requestClipboardText = (request: RequestList) => (request.subject ? `${request.subject}\n\n${request.body}` : request.body);

/** The page under each area, with a period, e.g. close?period=2026-11. */
export const closeHref = (prefix: string, code?: string) => `/${prefix}/close${code ? `?period=${encodeURIComponent(code)}` : ""}`;

/** The sign-off button's state: who may press it and, if not, the backend's reason. */
export function signOffButton(state: CloseState, isLocalAdmin: boolean): { show: boolean; enabled: boolean; reason?: string } {
  if (state.period.status === "closed") return { show: false, enabled: false, reason: state.signOff.reason ?? undefined };
  if (!isLocalAdmin) return { show: true, enabled: false, reason: state.signOff.reason ?? "Only a local admin can sign off a month." };
  return { show: true, enabled: state.signOff.allowed, reason: state.signOff.allowed ? undefined : state.signOff.reason ?? undefined };
}
