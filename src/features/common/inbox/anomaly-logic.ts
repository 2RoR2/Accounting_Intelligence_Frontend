import type { InboxAction, InboxItem } from "./inbox-contract";
import type { CardModel } from "./inbox-cards";

/**
 * Senior review findings in the AI Inbox (backend services/anomalies, contract docs/api/senior-review.md): the
 * `review` object of a SENIOR_REVIEW item, read defensively, and the decision call. Pure, so it is tested directly.
 * Nothing is invented: a value the response does not carry is left out.
 */

export type Decision = "looks_fine" | "needs_follow_up";
export const DECISION_LABEL: Record<Decision, string> = { looks_fine: "Looks fine", needs_follow_up: "Needs follow-up" };

export interface ReviewDecision { decision: Decision; label: string; note?: string; by?: string; at?: string }
export interface ReviewRecord { label: string; number: string; party?: string; date?: string; amount?: number; currency: string; href?: string }
export interface Account { code: string; name: string }
export interface PairSide { number: string; date?: string; amount?: number; href?: string }
export interface JournalLine extends Account { debit: number; credit: number; flag?: "bank" | "suspense" }

export type Comparison =
  | { type: "amount"; currency: string; current: number; usual: number; ratio: string; outOf: number; basis: string; history: PairSide[] }
  | { type: "account"; outOf: number; current: Account; accounts: (Account & { count: number; current: boolean })[] }
  | { type: "round"; currency: string; amount: number; account?: Account; threshold?: number }
  | { type: "date"; ledgerDate: string; documentDate?: string; weekday?: string; weekend: boolean; holiday?: string; gapDays: number; gapLimit?: number }
  | { type: "balance"; side: "customer" | "supplier"; currency: string; balance: number; normal?: string }
  | { type: "pair"; currency: string; days: number; limit?: number; sameBill: boolean; first: PairSide; second: PairSide }
  | { type: "journal"; currency: string; lines: JournalLine[] }
  | { type: "none" };

export interface SeniorReview {
  findingId: string;
  check: string;
  checkName: string;
  period: string;
  record: ReviewRecord;
  comparison: Comparison;
  nextStep: string;
  decision?: ReviewDecision;
}

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** A backend amount ("4620.00") as a number, or undefined when it is not one. */
export function amountOf(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(text(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}
const num = (value: unknown, fallback = 0) => amountOf(value) ?? fallback;
const account = (value: unknown): Account => ({ code: text(record(value).code), name: text(record(value).name) });
const side = (value: unknown): PairSide => {
  const raw = record(value);
  return { number: text(raw.number), date: text(raw.date) || undefined, amount: amountOf(raw.amount), href: text(raw.href) || undefined };
};

/** "MYR 4,620.00". Negative amounts keep their sign. */
export function formatMoney(amount: number, currency = "MYR"): string {
  const abs = Math.abs(amount).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${amount < 0 ? "-" : ""}${currency} ${abs}`;
}

/** Bar widths in percent of the largest value (at least 2% so a small value still shows). */
export function barWidths(values: readonly number[]): number[] {
  const max = Math.max(0, ...values.map((value) => Math.abs(value)));
  return values.map((value) => (max > 0 ? Math.max(2, Math.round((Math.abs(value) / max) * 100)) : 0));
}

function comparisonOf(raw: Record<string, unknown>): Comparison {
  const currency = text(raw.currency) || "MYR";
  switch (text(raw.type)) {
    case "amount":
      return { type: "amount", currency, current: num(raw.this), usual: num(raw.usual), ratio: text(raw.ratio), outOf: num(raw.outOf),
        basis: text(raw.basis), history: list(raw.history).map(side) };
    case "account":
      return { type: "account", outOf: num(raw.outOf), current: account(raw.this),
        accounts: list(raw.accounts).map((entry) => ({ ...account(entry), count: num(record(entry).count), current: record(entry).current === true })) };
    case "round":
      return { type: "round", currency, amount: num(raw.amount), account: raw.account ? account(raw.account) : undefined, threshold: amountOf(raw.threshold) };
    case "date":
      return { type: "date", ledgerDate: text(raw.ledgerDate), documentDate: text(raw.documentDate) || undefined, weekday: text(raw.weekday) || undefined,
        weekend: raw.weekend === true, holiday: text(raw.holiday) || undefined, gapDays: num(raw.gapDays), gapLimit: amountOf(raw.gapLimit) };
    case "balance":
      return { type: "balance", side: text(raw.side) === "supplier" ? "supplier" : "customer", currency, balance: num(raw.balance), normal: text(raw.normal) || undefined };
    case "pair":
      return { type: "pair", currency, days: num(raw.days), limit: amountOf(raw.limit), sameBill: raw.sameBill === true, first: side(raw.first), second: side(raw.second) };
    case "journal":
      return { type: "journal", currency, lines: list(raw.lines).map((entry) => {
        const line = record(entry);
        const flag = text(line.flag);
        return { ...account(entry), debit: num(line.debit), credit: num(line.credit), flag: flag === "bank" || flag === "suspense" ? flag : undefined };
      }) };
    default:
      return { type: "none" };
  }
}

function decisionOf(raw: unknown): ReviewDecision | undefined {
  const value = record(raw);
  const decision = text(value.decision);
  if (decision !== "looks_fine" && decision !== "needs_follow_up") return undefined;
  return { decision, label: text(value.label) || DECISION_LABEL[decision], note: text(value.note) || undefined, by: text(value.by) || undefined,
    at: text(value.at) || undefined };
}

/** The `review` object of a senior review item, or undefined when it is missing. */
export function normaliseReview(raw: unknown): SeniorReview | undefined {
  const review = record(raw);
  const findingId = text(review.findingId);
  if (!findingId) return undefined;
  const rec = record(review.record);
  return {
    findingId, check: text(review.check), checkName: text(review.checkName) || "Senior review", period: text(review.period),
    record: { label: text(rec.label) || "Record", number: text(rec.number), party: text(rec.party) || undefined, date: text(rec.date) || undefined,
      amount: amountOf(rec.amount), currency: text(rec.currency) || "MYR", href: text(rec.href) || undefined },
    comparison: comparisonOf(record(review.comparison)), nextStep: text(review.nextStep), decision: decisionOf(review.decision),
  };
}

/** The finding's own title: the backend's title without the "Senior review · " prefix. */
export const findingTitle = (item: InboxItem) => item.title.replace(/^Senior review\s*·\s*/, "");

/** What buildCards needs for a senior review card; undefined falls back to the plain card. */
export function seniorReviewCard(item: InboxItem): (Partial<CardModel> & Pick<CardModel, "headline" | "visual">) | undefined {
  const review = normaliseReview(item.review);
  if (!review) return undefined;
  const amount = review.comparison.type === "balance" ? Math.abs(review.comparison.balance) : review.record.amount;
  return {
    headline: findingTitle(item), party: review.record.party,
    number: review.record.number && review.record.number !== review.record.party ? review.record.number : undefined,
    amount: amount !== undefined ? formatMoney(amount, review.record.currency) : undefined,
    visual: { type: "senior-review", review },
    // The card draws its own decision buttons (with a note), so the generic accept buttons are not repeated.
    accepts: [],
  };
}

/**
 * The decision call for one button, built from the action the backend listed (so the path is the server's, not
 * assembled here). The note is added to the body when there is one. Undefined when the backend listed no such action.
 */
export function decisionAction(item: InboxItem, decision: Decision, note: string): InboxAction | undefined {
  const listed = item.actions.find((action) => action.method === "POST" && record(action.body).decision === decision);
  if (!listed) return undefined;
  const trimmed = note.trim().slice(0, 500);
  return { ...listed, body: { ...record(listed.body), ...(trimmed ? { note: trimmed } : {}) } };
}
