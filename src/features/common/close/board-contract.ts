/**
 * FE-06: the close board and its evidence packs: the response shapes (backend docs/specs/AG-34.md and EVD-01.md) and
 * the rules that need no browser.
 *
 * The backend decides every status and who may sign. Nothing here guesses: a field that is missing or not known reads
 * as "not done" and "may not sign". Signing a step never closes the month.
 */
import { evidence, link, list, num, period, record, shortDate, text, type CloseEvidence, type CloseLink, type ClosePeriod } from "./close-contract";
import type { BadgeTone } from "@/lib/glossary";

export type StepStatus = "open" | "ready" | "done" | "off";
export type WaitingFor = "signature" | "check" | "period_end" | "earlier_steps" | null;
export type ReviewStatus = "reviewed" | "pending";

/** A pack as a step names it: enough to show it and open it. */
export interface PackRef { id: string; template: string; version: number; bankAccountRef: string; reviewStatus: ReviewStatus; createdAt: string }
export interface EvidencePack extends PackRef {
  periodStart: string | null; periodEnd: string; reviewer: string | null; reviewedOn: string | null; agentKey: string | null;
  inputSha256: string; workbookSha256: string; pdfSha256: string;
}
export interface BoardStep {
  id: string | null; key: string; title: string; kind: "check" | "person"; position: number; blocking: boolean;
  status: StepStatus; owner: { role: string; name: string; agentKey: string | null };
  dueOn: string; overdue: boolean; waitingFor: WaitingFor; exception: boolean;
  check: { status: "pass" | "fail" | "off" | null; detail: string; count: number; fix: CloseLink | null; evidence: CloseEvidence[] } | null;
  packs: PackRef[];
  doneBy: { kind: "agent" | "person"; name: string | null; agentKey: string | null } | null;
  doneAt: string | null; doneOn: string | null;
  revision: number; reopenedCount: number; reopenReason: string | null; personOnly: boolean;
  canSign: boolean; canReopen: boolean;
  /** FIXES-18F1: signing needs a note, and why in the server's own words. */
  noteRequired: boolean; noteReason: string | null;
}
export interface BoardSource { key: string; title: string; step: string; read: boolean; count: number }
export interface BoardState {
  asOf: string; period: ClosePeriod; live: boolean; steps: BoardStep[];
  metrics: { ready: boolean; readyOn: string | null; stepsDone: number; stepsCounted: number };
  sources: BoardSource[];
}

const optional = (value: unknown) => text(value) || null;
const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | null => allowed.find((item) => item === value) ?? null;

function packRef(raw: unknown, reviewStatus: unknown): PackRef {
  const item = record(raw);
  return { id: text(item.id), template: text(item.template), version: num(item.version), bankAccountRef: text(item.bankAccountRef),
    reviewStatus: reviewStatus === "reviewed" ? "reviewed" : "pending", createdAt: text(item.createdAt) };
}

export function normalisePack(raw: unknown): EvidencePack {
  const item = record(raw), review = record(item.review);
  return { ...packRef(raw, review.status), periodStart: optional(item.periodStart), periodEnd: text(item.periodEnd),
    reviewer: optional(review.reviewer), reviewedOn: optional(review.reviewedOn), agentKey: optional(item.agentKey),
    inputSha256: text(item.inputSha256), workbookSha256: text(item.workbookSha256), pdfSha256: text(item.pdfSha256) };
}
export const normalisePacks = (raw: unknown): EvidencePack[] => list(record(raw).items).map(normalisePack).filter((pack) => pack.id);

function step(raw: unknown): BoardStep {
  const item = record(raw), owner = record(item.owner), check = record(item.check), by = record(item.doneBy);
  const role = text(owner.role);
  return {
    id: optional(item.id), key: text(item.key), title: text(item.title) || text(item.key), kind: item.kind === "check" ? "check" : "person",
    position: num(item.position), blocking: item.blocking === true,
    status: oneOf(item.status, ["ready", "done", "off"] as const) ?? "open",
    owner: { role, name: text(owner.name) || role, agentKey: optional(owner.agentKey) },
    dueOn: text(item.dueOn), overdue: item.overdue === true,
    waitingFor: oneOf(item.waitingFor, ["signature", "check", "period_end", "earlier_steps"] as const), exception: item.exception === true,
    check: item.check ? { status: oneOf(check.status, ["pass", "fail", "off"] as const), detail: text(check.detail), count: num(check.count),
      fix: link(check.fix), evidence: evidence(check.evidence) } : null,
    packs: list(item.packs).map((pack) => packRef(pack, record(pack).reviewStatus)).filter((pack) => pack.id),
    doneBy: item.doneBy ? { kind: by.kind === "agent" ? "agent" : "person", name: optional(by.name), agentKey: optional(by.agentKey) } : null,
    doneAt: optional(item.doneAt), doneOn: optional(item.doneOn), revision: num(item.revision), reopenedCount: num(item.reopenedCount),
    reopenReason: optional(item.reopenReason), personOnly: item.personOnly === true,
    canSign: item.canSign === true, canReopen: item.canReopen === true,
    noteRequired: item.noteRequired === true, noteReason: optional(item.noteReason),
  };
}

export function normaliseBoard(raw: unknown): BoardState {
  const body = record(raw), metrics = record(body.metrics);
  return {
    asOf: text(body.asOf), period: period(body.period), live: body.live === true,
    steps: list(body.steps).map(step).filter((item) => item.key),
    metrics: { ready: metrics.ready === true, readyOn: optional(metrics.readyOn), stepsDone: num(metrics.stepsDone), stepsCounted: num(metrics.stepsCounted) },
    sources: list(body.sources).map((entry) => {
      const item = record(entry);
      return { key: text(item.key), title: text(item.title), step: text(item.step), read: item.read === true, count: num(item.count) };
    }),
  };
}

// ---------------------------------------------------------------- display rules

/** Exceptions and the rest, each in the backend's order. */
export const splitSteps = (board: BoardState) =>
  ({ exceptions: board.steps.filter((item) => item.exception), others: board.steps.filter((item) => !item.exception) });

export function stepStatus(item: BoardStep): { label: string; tone: BadgeTone } {
  if (item.status === "done") return { label: "Done", tone: "green" };
  if (item.status === "off") return { label: "Off", tone: "neutral" };
  if (item.status === "ready") return { label: "Ready to sign", tone: "amber" };
  if (item.waitingFor === "check") return { label: "Check fails", tone: "red" };
  return { label: item.waitingFor === "period_end" ? "Month not ended" : item.waitingFor === "earlier_steps" ? "Waiting" : "Open", tone: "neutral" };
}

/** Steps that must be done before sign-off and are not. */
export const openSteps = (board: BoardState) => board.steps.filter((item) => item.blocking && item.status !== "done" && item.status !== "off");

export function boardSummary(board: BoardState): string {
  const { stepsDone, stepsCounted, ready } = board.metrics;
  const count = `${stepsDone} of ${stepsCounted} steps done.`;
  if (!board.live) return `${count} The month is closed, so its steps cannot change.`;
  if (ready) return `${count} ${stepsDone === stepsCounted ? "Every step is done" : "Every step that must be done is done"}. Ready for sign-off.`;
  return `${count} A local admin signs off the month at the end.`;
}

/** The evidence template that proves a step. EVD-01 has one, for the bank reconciliation; no other step has a pack. */
export const packTemplate = (item: Pick<BoardStep, "key">): "bank_reconciliation" | null =>
  (item.key === "reconciliation_done" ? "bank_reconciliation" : null);
const TEMPLATE_TEXT: Record<string, string> = { bank_reconciliation: "Bank reconciliation" };
export const templateText = (template: string) => TEMPLATE_TEXT[template] ?? template.replaceAll("_", " ");

/** The newest pack of each bank account for the step's task and the period's last day, whether or not it proves the step. */
export function packsForPeriod(packs: readonly EvidencePack[], template: string, endsOn: string): EvidencePack[] {
  const newest = new Map<string, EvidencePack>();
  for (const pack of packs) {
    if (pack.template !== template || pack.periodEnd !== endsOn) continue;
    const seen = newest.get(pack.bankAccountRef);
    if (!seen || pack.createdAt > seen.createdAt || (pack.createdAt === seen.createdAt && pack.version > seen.version)) newest.set(pack.bankAccountRef, pack);
  }
  return [...newest.values()].sort((a, b) => a.bankAccountRef.localeCompare(b.bankAccountRef));
}

/** The packs a step shows: those that prove it, then a newer one of the period that does not count yet. */
export function stepPacks(item: BoardStep, packs: readonly EvidencePack[], endsOn: string): PackRef[] {
  const template = packTemplate(item);
  if (!template) return [];
  const proof = item.packs;
  const newer = packsForPeriod(packs, template, endsOn).filter((pack) => !proof.some((used) =>
    used.id === pack.id || (used.bankAccountRef === pack.bankAccountRef && used.version >= pack.version)));
  return [...proof, ...newer];
}
export function packUse(item: BoardStep, pack: PackRef): { label: string; tone: BadgeTone } {
  if (pack.reviewStatus !== "reviewed") return { label: "Review pending", tone: "amber" };
  return item.packs.some((used) => used.id === pack.id) ? { label: "Reviewed", tone: "green" } : { label: "Reviewed, not used as proof", tone: "neutral" };
}
/** Two packs read the same books when their input hashes agree. */
export const sameBooks = (pack: EvidencePack, before: EvidencePack | undefined) => Boolean(before?.inputSha256) && pack.inputSha256 === before?.inputSha256;

/** A pack of the period may be built once the period has ended and while it is open. */
export const mayBuildPack = (board: BoardState, item: BoardStep) =>
  packTemplate(item) !== null && board.live && item.status !== "off" && board.asOf > board.period.endsOn;

/** What the sign-off box says when the checks pass and the board still has steps to do. */
export function openStepsNote(board: BoardState | undefined): string | null {
  if (!board?.live) return null;
  const waiting = openSteps(board);
  if (!waiting.length) return null;
  return `${waiting.length} close ${waiting.length === 1 ? "step is" : "steps are"} not done: ${waiting.map((item) => item.title).join("; ")}.`;
}

export const dueText = (item: Pick<BoardStep, "dueOn">) => shortDate(item.dueOn);
export const packFileName = (pack: Pick<EvidencePack, "template" | "periodEnd" | "version">, extension: "pdf" | "xlsx") =>
  `${pack.template.replaceAll("_", "-")}-evidence-${pack.periodEnd}-v${pack.version}.${extension}`;
