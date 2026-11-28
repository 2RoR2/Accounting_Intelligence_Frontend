import type { Evidence, InboxAction, InboxDraft, InboxItem, InboxKind, Severity } from "./inbox-contract";
import { actionIsRunnable, isLink } from "./inbox-contract";
import { seniorReviewCard, type SeniorReview } from "./anomaly-logic";

/**
 * Turns the backend's proposals (services/insights/inbox.py) into what the page draws: a plain title, the
 * supplier's own document number first, and the evidence as structured boxes, checklists and progress bars. The
 * backend's sentences are kept for the folded "Why?" details. Everything here is pure, and nothing is invented: a
 * value the response does not carry is left out rather than guessed.
 */

// ---------------------------------------------------------------- small text helpers

const SEP = " · ";
const parts = (value: string) => value.split(SEP).map((part) => part.trim());
const evidence = (item: InboxItem, label: string) => item.evidence.find((entry) => entry.label === label);
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11-21" → "21 Nov 2026". Anything else comes back unchanged. */
export function formatDate(value: string | undefined): string {
  const match = ISO_DATE.exec(value ?? "");
  if (!match) return value ?? "";
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${Number(match[3])} ${MONTHS[month - 1]} ${match[1]}` : match[0];
}

const parseIso = (value: string | undefined): Date | undefined => {
  const match = ISO_DATE.exec(value ?? "");
  return match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : undefined;
};

/** Whole days between two ISO dates, or undefined when either is missing. */
export function daysBetween(a: string | undefined, b: string | undefined): number | undefined {
  const first = parseIso(a), second = parseIso(b);
  return first && second ? Math.round(Math.abs(first.getTime() - second.getTime()) / 86_400_000) : undefined;
}

/** A document dated this many days or more before today is shown quieter than the rest. */
export const OLD_AFTER_DAYS = 60;
export function ageOf(date: string | undefined, today: Date): { old: boolean; label?: string } {
  const when = parseIso(date);
  if (!when) return { old: false };
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((todayUtc - when.getTime()) / 86_400_000);
  if (days < OLD_AFTER_DAYS) return { old: false };
  const months = Math.floor(days / 30);
  return { old: true, label: months >= 12 ? `${Math.floor(months / 12)}+ yr old` : `${months} mo old` };
}

const MONEY = /\b[A-Z]{3} -?[\d,]+\.\d{2}\b/;

/** The backend's document statuses in plain words. */
export function plainStatus(raw: string | undefined): string {
  const value = (raw ?? "").trim().toLowerCase().replace(/[_-]+/g, " ");
  if (!value) return "";
  if (["completed", "standardised", "standardized", "validated", "approved", "posted"].includes(value)) return "Already approved and saved";
  if (value === "in review" || value === "review") return "In review";
  if (["uploaded", "extracted", "processing", "pending", "queued", "new"].includes(value)) return "Waiting for review";
  if (value === "rejected") return "Rejected";
  if (value === "excluded" || value === "set aside") return "Set aside";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Exception rule codes (validation/documents/document_validation.py) as the check's plain name. */
const RULE_NAMES: Record<string, string> = {
  "EX-001": "Required values", "EX-002": "Value format", "EX-003": "Amounts add up", "EX-004": "Amounts add up",
  "EX-005": "Amounts add up", "EX-006": "Amounts add up", "EX-007": "Duplicate check", "EX-008": "Supplier and customer list",
  "EX-009": "Purchase order or reference", "EX-010": "Unusual amount",
};
export function ruleName(code: string): string {
  return RULE_NAMES[code.toUpperCase()] ?? "Validation check";
}

const RULE_CODE = /\(?\b(EX-\d{3})\b\)?/;
/** A backend sentence with its rule code taken out: "The supplier check (EX-008) could not…" → "The supplier check could not…". */
export function withoutRuleCode(text: string): string {
  return text.replace(/\s*\(EX-\d{3}\)/g, "").replace(/\s{2,}/g, " ").trim();
}

// ---------------------------------------------------------------- number differences

export interface Segment { text: string; changed: boolean }
const merge = (segments: Segment[]): Segment[] => segments.reduce<Segment[]>((out, segment) => {
  const last = out[out.length - 1];
  if (last && last.changed === segment.changed) last.text += segment.text;
  else out.push({ ...segment });
  return out;
}, []);

/**
 * Which characters differ between two document numbers ("HS-1001" vs "HS1001": the hyphen). Characters outside the
 * longest common subsequence are marked as changed. Numbers are short, so a plain O(n·m) table is fine.
 */
export function numberDiff(a: string, b: string): { a: Segment[]; b: Segment[] } {
  const x = [...a], y = [...b];
  const table = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i -= 1) {
    for (let j = y.length - 1; j >= 0; j -= 1) {
      table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const left: Segment[] = [], right: Segment[] = [];
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { left.push({ text: x[i], changed: false }); right.push({ text: y[j], changed: false }); i += 1; j += 1; }
    else if (table[i + 1][j] >= table[i][j + 1]) { left.push({ text: x[i], changed: true }); i += 1; }
    else { right.push({ text: y[j], changed: true }); j += 1; }
  }
  for (; i < x.length; i += 1) left.push({ text: x[i], changed: true });
  for (; j < y.length; j += 1) right.push({ text: y[j], changed: true });
  return { a: merge(left), b: merge(right) };
}

// ---------------------------------------------------------------- bank-match signals

/** Words that say nothing about who was paid (same idea as the backend's NAME_NOISE and BANK_NOISE). */
const NAME_NOISE = new Set(["sdn", "bhd", "berhad", "enterprise", "trading", "company", "the", "and", "plt", "services",
  "malaysia", "ltd", "limited", "resources", "industries", "holdings", "transfer", "payment", "giro", "ibg", "duitnow",
  "instant", "online", "fund", "funds", "from", "ref", "cheque", "chq", "deposit", "debit", "credit", "card", "pos",
  "fpx", "jompay", "charges", "inter", "bank", "acct", "account", "trf", "trsf", "interbank"]);
const words = (value: string) => new Set((value.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((word) => !NAME_NOISE.has(word)));

/** True when a meaningful word of the party's name is in the bank description. */
export function nameOnBankLine(party: string | undefined, description: string | undefined): boolean {
  if (!party || !description) return false;
  const seen = words(description);
  return [...words(party)].some((word) => seen.has(word));
}

export interface Signal { key: "amount" | "reference" | "name" | "history"; label: string; met: boolean }
export const STRONG_SIGNALS = 3;

/**
 * The backend's basis codes as a checklist, always four rows so "n of 4" means the same on every card:
 *  amount (always, the backend only proposes equal amounts), reference (Match), name or date (Similar), and earlier
 *  evidence (Rule: the matching rules proposed it, or Memory: these words were matched to this party before).
 * Similar means "a similar name or a date within 7 days"; when the name visibly matches it says so, otherwise it can
 * only have been the date.
 */
export function bankSignals(input: { basis: readonly string[]; number?: string; party?: string; description?: string; amount?: string }): Signal[] {
  const basis = new Set(input.basis.map((entry) => entry.toLowerCase()));
  const nameSeen = nameOnBankLine(input.party, input.description);
  const similar = basis.has("similar");
  const history = basis.has("rule") ? "Matching rules already proposed it" : basis.has("memory") ? "Matched to this party before" : "No earlier rule or match";
  return [
    { key: "amount", label: input.amount ? `Same amount (${input.amount})` : "Same amount and currency", met: true },
    { key: "reference", label: basis.has("match") ? `Reference ${input.number || "number"} is on the bank line` : "Reference not on the bank line", met: basis.has("match") },
    { key: "name", label: similar ? (nameSeen ? "Name on the bank line matches" : "Dated within 7 days of the bank line") : "Name and date not close", met: similar },
    { key: "history", label: history, met: basis.has("rule") || basis.has("memory") },
  ];
}
export const signalCount = (signals: readonly Signal[]) => signals.filter((signal) => signal.met).length;

// ---------------------------------------------------------------- close progress

export interface CloseStep { label: string; done: number; total: number; href?: string; action?: InboxAction }
const DONE_LABELS: Record<string, string> = {
  "documents still to review": "Documents reviewed", "document still to review": "Documents reviewed",
  "bank lines to match": "Bank lines matched", "bank line to match": "Bank lines matched",
  "approved records not posted": "Records posted", "approved record not posted": "Records posted",
  "reconciliation periods not completed": "Reconciliation completed", "reconciliation period not completed": "Reconciliation completed",
};
/** "7 of 22 left" → 15 of 22 done. Returns undefined for evidence that is not a step. */
export function parseStep(entry: Evidence): CloseStep | undefined {
  const match = /^(\d+) of (\d+) left$/.exec(entry.value.trim());
  if (!match) return undefined;
  const left = Number(match[1]), total = Number(match[2]);
  if (total <= 0 || left > total) return undefined;
  return { label: DONE_LABELS[entry.label.toLowerCase()] ?? entry.label, done: total - left, total, href: entry.href };
}
/** Whole-number percentage, never above 100; 0 when there is nothing to count. */
export function percent(done: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, Math.round((done / total) * 100))) : 0;
}
export function closeProgress(steps: readonly CloseStep[]): { done: number; total: number; percent: number } {
  const done = steps.reduce((sum, step) => sum + step.done, 0), total = steps.reduce((sum, step) => sum + step.total, 0);
  return { done, total, percent: percent(done, total) };
}
/** "2026-11" → "November 2026". */
export function periodName(code: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(code);
  const month = match ? Number(match[2]) : 0;
  return match && month >= 1 && month <= 12 ? `${MONTHS_LONG[month - 1]} ${match[1]}` : code;
}

// ---------------------------------------------------------------- card models

export interface Fact { label: string; value: string; href?: string }
export interface DocSide { title: string; number: string; amount?: string; date?: string; status?: string; code?: string; href?: string; tone: "ok" | "warn" }
export interface ExceptionRow { code: string; party: string; date?: string; href?: string; old: boolean; age?: string }

export type CardVisual =
  | { type: "bank-change"; before: { account: string; count?: number; latest?: string; href?: string }; printed: { account: string; date?: string } }
  | { type: "duplicate"; sides: [DocSide, DocSide]; diff: { a: Segment[]; b: Segment[] }; sameAmount: boolean; daysApart?: number }
  | { type: "bank-match"; line: { date?: string; amount?: string; description?: string; href?: string }; record: { code: string; party?: string; number?: string; outstanding?: string; href?: string }; signals: Signal[]; strong: boolean }
  | { type: "exceptions"; count?: number; rows: ExceptionRow[]; more?: Fact; rule?: string }
  | { type: "close"; period: string; steps: CloseStep[]; progress: { done: number; total: number; percent: number }; missing: Fact[] }
  | { type: "senior-review"; review: SeniorReview }
  | { type: "collections-promise" }
  | { type: "plain" };

export interface CardModel {
  id: string;
  /** The inbox items this card stands for (a fraud warning and its drafted email are one card). */
  items: InboxItem[];
  item: InboxItem;
  kind: InboxKind;
  severity: Severity;
  headline: string;
  /** Title line after the headline: supplier · supplier's own number · amount. */
  party?: string;
  number?: string;
  amount?: string;
  /** This app's internal code (INVOICE_100027): shown muted, after the supplier's number. */
  code?: string;
  visual: CardVisual;
  /** The backend's sentence, without rule codes. Folded behind "Why?". */
  why: string;
  /** Plainly reworded extras, folded with the why. */
  facts: Fact[];
  draft?: InboxDraft;
  /** Runnable accepts and in-app links, from the backend's list. */
  accepts: InboxAction[];
  links: InboxAction[];
}

const runnableAccepts = (item: InboxItem): InboxAction[] =>
  item.draft ? [] : item.actions.filter((action) => !isLink(action) && action.method !== "COPY" && action.method !== "MAILTO");
const linksOf = (item: InboxItem): InboxAction[] => item.actions.filter(isLink);

/** "Fraud Shield · Bank account changed · Seladah Utilities Sdn Bhd BL-0098" → flag title, party and number. */
export function parseFraudTitle(title: string, knownNumber?: string): { flag: string; party?: string; number?: string } {
  const segments = parts(title);
  if (segments[0]?.toLowerCase() !== "fraud shield" || segments.length < 3) return { flag: title };
  const rest = segments.slice(2).join(SEP);
  if (knownNumber && rest.endsWith(` ${knownNumber}`)) return { flag: segments[1], party: rest.slice(0, -knownNumber.length - 1), number: knownNumber };
  const cut = rest.lastIndexOf(" ");
  return cut > 0 ? { flag: segments[1], party: rest.slice(0, cut), number: rest.slice(cut + 1) } : { flag: segments[1], party: rest };
}

/** The document an item is about: its "documents/<id>" page, from a LINK action or an evidence link. */
export function documentKey(item: InboxItem): string | undefined {
  const fromLink = item.actions.find((action) => isLink(action) && action.path.startsWith("documents/"))?.path;
  return fromLink ?? item.evidence.find((entry) => entry.label === "Document" && entry.href?.startsWith("documents/"))?.href;
}

function base(item: InboxItem, extra: Partial<CardModel> & Pick<CardModel, "headline" | "visual">): CardModel {
  return { id: item.id, items: [item], item, kind: item.kind, severity: item.severity, why: withoutRuleCode(item.why), facts: [],
    accepts: runnableAccepts(item), links: linksOf(item), ...extra };
}

function bankChangeCard(item: InboxItem, draftItem?: InboxItem): CardModel {
  const docEvidence = draftItem && evidence(draftItem, "Document");
  const [code, number] = docEvidence ? parts(docEvidence.value) : [];
  const title = parseFraudTitle(item.title, number && number !== "no number" ? number : undefined);
  const printed = evidence(item, "Printed on this document");
  const usual = evidence(item, "On approved documents");
  const usualMatch = /^(\S+)\s*\((\d+) documents?, latest (\d{4}-\d{2}-\d{2})\)/.exec(usual?.value ?? "");
  const body = draftItem?.draft?.body ?? "";
  const docDate = /\bdated (\d{4}-\d{2}-\d{2})\b/.exec(body)?.[1];
  const readFrom = evidence(item, "Read from");
  const facts: Fact[] = [];
  if (readFrom?.value) facts.push({ label: "Where the account was read", value: readFrom.value === "Extracted field" ? "The bank account field read from the bill" : readFrom.value });
  if (draftItem && evidence(draftItem, "To")) facts.push({ label: "Email to", value: evidence(draftItem, "To")!.value });
  return base(item, {
    items: draftItem ? [item, draftItem] : [item],
    headline: title.flag, party: title.party, number: title.number, amount: MONEY.exec(body)?.[0], code: code || undefined,
    visual: { type: "bank-change",
      before: usualMatch ? { account: usualMatch[1], count: Number(usualMatch[2]), latest: usualMatch[3], href: usual?.href } : { account: usual?.value ?? "-", href: usual?.href },
      printed: { account: printed?.value ?? "-", date: docDate } },
    facts, draft: draftItem?.draft, links: [...linksOf(item)],
  });
}

function duplicateCard(item: InboxItem): CardModel {
  const mine = evidence(item, "This document");
  const status = evidence(item, "Status of the other document");
  const other = item.evidence.find((entry) => entry !== mine && entry !== status);
  const [myNumber = "", myAmount, myDate] = parts(mine?.value ?? "");
  const [theirNumber = "", theirAmount, theirDate] = parts(other?.value ?? "");
  const title = parseFraudTitle(item.title, myNumber && myNumber !== "no number" ? myNumber : undefined);
  const facts: Fact[] = [];
  if (status?.value) facts.push({ label: `Status of ${other?.label ?? "the other document"}`, value: plainStatus(status.value) });
  return base(item, {
    headline: title.flag, party: title.party, number: title.number ?? myNumber, amount: myAmount,
    visual: { type: "duplicate",
      sides: [
        { title: "This bill", number: myNumber, amount: myAmount, date: myDate, status: "Not approved yet", tone: "warn" },
        { title: "Already in your books", number: theirNumber, amount: theirAmount, date: theirDate, status: plainStatus(status?.value) || undefined, code: other?.label, href: other?.href, tone: "ok" },
      ],
      diff: numberDiff(myNumber, theirNumber), sameAmount: !!myAmount && myAmount === theirAmount, daysApart: daysBetween(myDate, theirDate) },
    facts,
  });
}

function bankMatchCard(item: InboxItem): CardModel {
  const line = evidence(item, "Bank line");
  const record = item.evidence.find((entry) => entry !== line && entry.label !== "Why");
  const [lineDate, lineAmount, ...description] = parts(line?.value ?? "");
  const [party, number, outstanding] = parts(record?.value ?? "");
  const signals = bankSignals({ basis: item.basis, number, party, description: description.join(SEP), amount: lineAmount });
  const strong = signalCount(signals) >= STRONG_SIGNALS && runnableAccepts(item).some(actionIsRunnable);
  return base(item, {
    headline: "Bank match", party: party && party !== "-" ? party : undefined, number, amount: lineAmount, code: record?.label,
    visual: { type: "bank-match",
      line: { date: lineDate, amount: lineAmount, description: description.join(SEP) || undefined, href: line?.href },
      record: { code: record?.label ?? "", party, number, outstanding: outstanding?.replace(/^outstanding\s+/i, ""), href: record?.href },
      signals, strong },
    // The backend's why repeats the checklist; only its closing reminder is worth keeping.
    why: "Confirming only matches the bank line. Posting the payment stays a separate step.",
  });
}

function exceptionsCard(item: InboxItem, today: Date): CardModel {
  const [countPart, ...problem] = item.title.split(": ");
  const hasCount = /^\d+ documents?$/.test(countPart) && problem.length > 0;
  const text = hasCount ? problem.join(": ") : item.title;
  const rule = RULE_CODE.exec(item.why)?.[1];
  const more = item.evidence.find((entry) => entry.label === "And more");
  const rows: ExceptionRow[] = item.evidence.filter((entry) => entry !== more).map((entry) => {
    const [party = "", date] = parts(entry.value);
    const age = ageOf(date, today);
    return { code: entry.label, party, date, href: entry.href, old: age.old, age: age.label };
  });
  const facts: Fact[] = rule ? [{ label: "Check that raised it", value: `${ruleName(rule)} (${rule})` }] : [];
  return base(item, {
    headline: text.charAt(0).toUpperCase() + text.slice(1),
    visual: { type: "exceptions", count: hasCount ? Number(countPart.split(" ")[0]) : undefined, rows, more, rule },
    facts,
  });
}

function closeCard(item: InboxItem): CardModel {
  const code = /^(\d{4}-\d{2}) close/.exec(item.title)?.[1] ?? "";
  const links = linksOf(item);
  const steps: CloseStep[] = [];
  const missing: Fact[] = [];
  for (const entry of item.evidence) {
    const step = parseStep(entry);
    if (step) steps.push({ ...step, action: links.find((action) => action.path === entry.href) });
    else missing.push({ label: entry.label, value: entry.value, href: entry.href });
  }
  const used = new Set(steps.map((step) => step.action).filter(Boolean));
  return base(item, {
    headline: code ? `${periodName(code)} close` : item.title,
    visual: { type: "close", period: code ? periodName(code) : "", steps, progress: closeProgress(steps), missing },
    links: links.filter((action) => !used.has(action)),
  });
}

function fraudCard(item: InboxItem, draftItem?: InboxItem): CardModel {
  const flag = parseFraudTitle(item.title).flag.toLowerCase();
  if (flag === "bank account changed") return bankChangeCard(item, draftItem);
  if (flag === "possible duplicate" && evidence(item, "This document")) return duplicateCard(item);
  const title = parseFraudTitle(item.title);
  return base(item, { headline: title.flag, party: title.party, number: title.number, visual: { type: "plain" },
    facts: item.evidence.map((entry) => ({ label: entry.label, value: entry.value, href: entry.href })) });
}

function plainCard(item: InboxItem): CardModel {
  return base(item, { headline: item.title, draft: item.draft, visual: { type: "plain" },
    facts: item.evidence.map((entry) => ({ label: entry.label, value: entry.value, href: entry.href })) });
}

/**
 * One card per proposal, except that a drafted supplier email joins the bank-change warning for the same document:
 * the warning shows the two accounts and offers "Copy email to supplier". A draft with no matching warning stays
 * its own card.
 */
export function buildCards(items: readonly InboxItem[], today: Date = new Date()): CardModel[] {
  const changes = new Map<string, InboxItem>();
  for (const item of items) {
    const key = documentKey(item);
    if (item.kind === "fraud" && key && parseFraudTitle(item.title).flag.toLowerCase() === "bank account changed" && !changes.has(key)) changes.set(key, item);
  }
  const drafts = new Map<string, InboxItem>();
  for (const item of items) {
    const key = documentKey(item);
    if (item.kind === "supplier-email" && item.draft && key && changes.has(key) && !drafts.has(key)) drafts.set(key, item);
  }
  const joined = new Set([...drafts.values()]);
  return items.filter((item) => !joined.has(item)).map((item) => {
    if (item.kind === "fraud") { const key = documentKey(item); return fraudCard(item, key && changes.get(key) === item ? drafts.get(key) : undefined); }
    if (item.kind === "bank-match") return bankMatchCard(item);
    if (item.kind === "exceptions") return exceptionsCard(item, today);
    if (item.kind === "close-blocker") return closeCard(item);
    if (item.kind === "senior-review") { const extra = seniorReviewCard(item); if (extra) return base(item, extra); }
    if (item.kind === "collections-promise") return base(item, { headline: "Broken promise to pay", party: item.promise?.customerName, visual: { type: "collections-promise" } });
    return plainCard(item);
  });
}

// ---------------------------------------------------------------- summary and filters

export type Filter = "all" | "high" | "fraud" | "exceptions" | "bank" | "close" | "review";
export const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: "all", label: "All" }, { key: "high", label: "High" }, { key: "fraud", label: "Fraud" },
  { key: "exceptions", label: "Exceptions" }, { key: "bank", label: "Bank" }, { key: "close", label: "Close" },
  { key: "review", label: "Senior review" },
];
export function matchesFilter(card: CardModel, filter: Filter): boolean {
  switch (filter) {
    case "all": return true;
    case "high": return card.severity === "high";
    case "fraud": return card.kind === "fraud" || card.kind === "supplier-email";
    case "exceptions": return card.kind === "exceptions";
    case "bank": return card.kind === "bank-match";
    case "close": return card.kind === "close-blocker";
    case "review": return card.kind === "senior-review";
    case "close": return card.kind === "close-blocker" || card.kind === "close";
  }
}

export const strongMatches = (cards: readonly CardModel[]) =>
  cards.filter((card) => card.visual.type === "bank-match" && card.visual.strong);

export interface Summary {
  needsYou: number;
  high: number;
  ready: number;
  close?: { period: string; percent: number; done: number; total: number; openSteps: number };
}
export function summarise(cards: readonly CardModel[]): Summary {
  const close = cards.find((card) => card.visual.type === "close");
  const visual = close?.visual.type === "close" ? close.visual : undefined;
  return {
    needsYou: cards.length,
    high: cards.filter((card) => card.severity === "high").length,
    ready: strongMatches(cards).length,
    close: visual && visual.steps.length > 0 ? { period: visual.period, ...visual.progress, openSteps: visual.steps.length } : undefined,
  };
}
