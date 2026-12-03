/**
 * Collections assistant: the response shapes (backend docs/api/collections.md) and the rules that need no browser.
 * Everything here is pure so it can be tested directly. Nothing in this feature sends email or messages: drafts are
 * copied, and "I sent it" only records what the person did.
 */

export type Stage = "friendly" | "firm" | "final";
export type Channel = "email" | "whatsapp";
export type Language = "en" | "ms";
export type Bucket = "current" | "1-30" | "31-60" | "61-90" | "90+";
export type PromiseStatus = "open" | "kept" | "broken";
export type NoteType = "promise" | "dispute" | "reminder" | "note" | "resolved";
export type NoteChannel = "email" | "whatsapp" | "phone" | "letter" | "other";

export const BUCKETS: readonly Bucket[] = ["current", "1-30", "31-60", "61-90", "90+"];
export const OVERDUE_BUCKETS: readonly Bucket[] = ["1-30", "31-60", "61-90", "90+"];
export const STAGE_LABEL: Record<Stage, string> = { friendly: "Friendly", firm: "Firm", final: "Final" };

export interface StageRange { key: Stage; label: string; fromDay: number; toDay: number | null }
export interface PromiseState {
  noteId: string; amount: string; promisedDate: string; madeOn: string; by: string; received: string;
  status: PromiseStatus; daysLate: number;
}
export interface Dispute { reason: string; since: string; by: string }
export interface CustomerRow {
  customerId: string; name: string; code: string | null; email: string | null; phone: string | null;
  balance: string; openItems: string; overdueGross: string; unappliedCredits: string; netOverdue: string; notDue: string;
  partPaid: string; score: number; buckets: Record<Bucket, string>; daysOverdue: number;
  oldest: { number: string; date: string; dueDate: string | null; daysOverdue: number; outstanding: string } | null;
  stage: Stage | null; stageLabel: string | null;
  lastPayment: { date: string; amount: string } | null;
  lastReminder: { date: string; channel: string | null; by: string; daysAgo: number } | null;
  daysSinceReminder: number | null;
  promise: PromiseState | null; dispute: Dispute | null;
}
export interface Summary {
  totalOverdue: string; customersOverdue: number; promisedThisWeek: string; promisesThisWeek: number;
  brokenPromises: number; disputed: number; byStage: Record<Stage, number>;
}
export interface Overview { asOf: string; stages: StageRange[]; summary: Summary; customers: CustomerRow[] }
export interface OpenInvoice {
  id: string | null; source: string; number: string; date: string; dueDate: string | null; total: string; paid: string;
  outstanding: string; daysOverdue: number; overdue: boolean; bucket: Bucket;
  /** Typed items only: "invoice" or "debit-note" (older backends leave it out). */
  documentType?: string | null;
}

/**
 * Where an open item opens (audit 2026-11-29: the drawer listed invoice numbers without links). A typed invoice or debit
 * note opens under Sales, a scanned invoice opens its approved record, an opening balance has no page.
 */
export function openInvoiceHref(base: string, invoice: Pick<OpenInvoice, "id" | "source" | "documentType">): string | null {
  if (!invoice.id) return null;
  const id = encodeURIComponent(invoice.id);
  if (invoice.source === "typed") return `${base}/sales/${id}?type=${encodeURIComponent(invoice.documentType || "invoice")}`;
  if (invoice.source === "scanned") return `${base}/records/${id}`;
  return null;
}
export interface Note {
  id: string; type: NoteType; amount: string | null; promisedDate: string | null; channel: string | null; text: string;
  by: string; role: string; at: string;
}
export interface CustomerDetail extends CustomerRow { asOf: string; invoices: OpenInvoice[]; notes: Note[] }
export interface ReminderDraft {
  customerId: string; customerName: string; asOf: string; stage: Stage; stageLabel: string; channel: Channel;
  language: Language; to: string | null; subject: string | null; body: string; wording: "template" | "model";
  fallbackReason: string | null; warnings: string[]; sendsNothing: true; notice: string;
  statement: { from: string; to: string; pdfPath: string } | null;
}

// ---------------------------------------------------------------- reading the responses defensively

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const maybe = (value: unknown) => (value == null || value === "" ? null : text(value));
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const amount = (value: unknown) => (value !== null && value !== "" && Number.isFinite(Number(value)) ? text(value) : "0.00");
const isStage = (value: unknown): value is Stage => value === "friendly" || value === "firm" || value === "final";

function promiseOf(raw: unknown): PromiseState | null {
  const p = record(raw);
  if (!p.noteId && !p.promisedDate) return null;
  const status = p.status === "kept" || p.status === "broken" ? p.status : "open";
  return { noteId: text(p.noteId), amount: amount(p.amount), promisedDate: text(p.promisedDate), madeOn: text(p.madeOn),
    by: text(p.by), received: amount(p.received), status, daysLate: num(p.daysLate) };
}

export function normaliseCustomer(raw: unknown): CustomerRow {
  const c = record(raw);
  const buckets = record(c.buckets);
  const oldest = record(c.oldest);
  const last = record(c.lastPayment);
  const reminder = record(c.lastReminder);
  const dispute = record(c.dispute);
  return {
    customerId: text(c.customerId), name: text(c.name), code: maybe(c.code), email: maybe(c.email), phone: maybe(c.phone),
    balance: amount(c.balance), openItems: amount(c.openItems), overdueGross: amount(c.overdueGross),
    unappliedCredits: amount(c.unappliedCredits), netOverdue: amount(c.netOverdue), notDue: amount(c.notDue),
    partPaid: amount(c.partPaid), score: num(c.score),
    buckets: Object.fromEntries(BUCKETS.map((b) => [b, amount(buckets[b])])) as Record<Bucket, string>,
    daysOverdue: num(c.daysOverdue),
    oldest: c.oldest ? { number: text(oldest.number), date: text(oldest.date), dueDate: maybe(oldest.dueDate),
      daysOverdue: num(oldest.daysOverdue), outstanding: amount(oldest.outstanding) } : null,
    stage: isStage(c.stage) ? c.stage : null, stageLabel: maybe(c.stageLabel),
    lastPayment: c.lastPayment ? { date: text(last.date), amount: amount(last.amount) } : null,
    lastReminder: c.lastReminder ? { date: text(reminder.date), channel: maybe(reminder.channel), by: text(reminder.by),
      daysAgo: num(reminder.daysAgo) } : null,
    daysSinceReminder: c.daysSinceReminder == null ? null : num(c.daysSinceReminder),
    promise: c.promise ? promiseOf(c.promise) : null,
    dispute: c.dispute ? { reason: text(dispute.reason), since: text(dispute.since), by: text(dispute.by) } : null,
  };
}

export function normaliseOverview(raw: unknown): Overview {
  const o = record(raw);
  const s = record(o.summary);
  const byStage = record(s.byStage);
  return {
    asOf: text(o.asOf),
    stages: (Array.isArray(o.stages) ? o.stages : []).map((entry) => {
      const st = record(entry);
      return { key: isStage(st.key) ? st.key : "friendly", label: text(st.label), fromDay: num(st.fromDay),
        toDay: st.toDay == null ? null : num(st.toDay) };
    }),
    summary: { totalOverdue: amount(s.totalOverdue), customersOverdue: num(s.customersOverdue),
      promisedThisWeek: amount(s.promisedThisWeek), promisesThisWeek: num(s.promisesThisWeek),
      brokenPromises: num(s.brokenPromises), disputed: num(s.disputed),
      byStage: { friendly: num(byStage.friendly), firm: num(byStage.firm), final: num(byStage.final) } },
    customers: (Array.isArray(o.customers) ? o.customers : []).map(normaliseCustomer).filter((c) => c.customerId),
  };
}

const NOTE_TYPES: readonly NoteType[] = ["promise", "dispute", "reminder", "note", "resolved"];
export function normaliseDetail(raw: unknown): CustomerDetail {
  const d = record(raw);
  return {
    ...normaliseCustomer(raw), asOf: text(d.asOf),
    invoices: (Array.isArray(d.invoices) ? d.invoices : []).map((entry) => {
      const i = record(entry);
      const bucket = (BUCKETS as readonly string[]).includes(text(i.bucket)) ? text(i.bucket) as Bucket : "current";
      return { id: maybe(i.id), source: text(i.source), documentType: maybe(i.documentType), number: text(i.number), date: text(i.date), dueDate: maybe(i.dueDate),
        total: amount(i.total), paid: amount(i.paid), outstanding: amount(i.outstanding), daysOverdue: num(i.daysOverdue),
        overdue: i.overdue === true, bucket };
    }),
    notes: (Array.isArray(d.notes) ? d.notes : []).map((entry): Note | null => {
      const n = record(entry);
      if (!(NOTE_TYPES as readonly string[]).includes(text(n.type))) return null;
      return { id: text(n.id), type: text(n.type) as NoteType, amount: maybe(n.amount), promisedDate: maybe(n.promisedDate),
        channel: maybe(n.channel), text: text(n.text), by: text(n.by), role: text(n.role), at: text(n.at) };
    }).filter((n): n is Note => n !== null),
  };
}

export function normaliseDraft(raw: unknown): ReminderDraft {
  const d = record(raw);
  const statement = record(d.statement);
  return {
    customerId: text(d.customerId), customerName: text(d.customerName), asOf: text(d.asOf),
    stage: isStage(d.stage) ? d.stage : "friendly", stageLabel: text(d.stageLabel),
    channel: d.channel === "whatsapp" ? "whatsapp" : "email", language: d.language === "ms" ? "ms" : "en",
    to: maybe(d.to), subject: maybe(d.subject), body: text(d.body), wording: d.wording === "model" ? "model" : "template",
    fallbackReason: maybe(d.fallbackReason), warnings: (Array.isArray(d.warnings) ? d.warnings : []).map(text).filter(Boolean),
    sendsNothing: true, notice: text(d.notice),
    // Only this app's own statement route is followed; anything else the response names is ignored.
    statement: /^\/api\/contacts\/[0-9a-f-]+\/statement\?/.test(text(statement.pdfPath))
      ? { from: text(statement.from), to: text(statement.to), pdfPath: text(statement.pdfPath) } : null,
  };
}

// ---------------------------------------------------------------- display helpers

/** "12345.6" → "RM 12,345.60". */
export function rm(value: string | number | null | undefined): string {
  const n = Number(value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  const sign = safe < 0 ? "-" : "";
  return `${sign}RM ${Math.abs(safe).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-21" → "21 Nov 2026"; anything else unchanged; empty → "—". */
export function day(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!match) return value || "—";
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${Number(match[3])} ${MONTHS[month - 1]} ${match[1]}` : (value ?? "—");
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "Never", "Today", "1 day ago", "12 days ago". */
export function ago(days: number | null | undefined): string {
  if (days == null) return "Never";
  if (days <= 0) return "Today";
  return `${plural(days, "day")} ago`;
}

export interface Segment { bucket: Bucket; percent: number; amount: string }
/**
 * The ageing bar: each overdue bucket's share of the customer's overdue amount (not-yet-due is left out). Shares are
 * whole percentages that add up to exactly 100 when anything is overdue (largest remainders get the leftover points).
 */
export function ageingSegments(buckets: Record<Bucket, string>): Segment[] {
  const values = OVERDUE_BUCKETS.map((bucket) => ({ bucket, value: Math.max(0, Number(buckets[bucket]) || 0) }))
    .filter((entry) => entry.value > 0);
  const total = values.reduce((sum, entry) => sum + entry.value, 0);
  if (total <= 0) return [];
  const shares = values.map((entry) => {
    const exact = (entry.value / total) * 100;
    return { ...entry, percent: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let left = 100 - shares.reduce((sum, entry) => sum + entry.percent, 0);
  for (const entry of [...shares].sort((a, b) => b.remainder - a.remainder)) {
    if (left <= 0) break;
    entry.percent += 1;
    left -= 1;
  }
  return shares.map((entry) => ({ bucket: entry.bucket, percent: entry.percent, amount: buckets[entry.bucket] }));
}

export const BUCKET_LABEL: Record<Bucket, string> = {
  current: "Not due", "1-30": "1–30 days", "31-60": "31–60 days", "61-90": "61–90 days", "90+": "Over 90 days",
};

export function channelName(channel: string | null | undefined): string {
  switch (channel) {
    case "email": return "email";
    case "whatsapp": return "WhatsApp";
    case "phone": return "phone";
    case "letter": return "letter";
    default: return "another way";
  }
}

/** One plain sentence for a note in the follow-up log. */
export function describeNote(note: Note): string {
  const said = note.text ? `: ${note.text}` : "";
  switch (note.type) {
    case "promise": return `Promised to pay ${rm(note.amount)} by ${day(note.promisedDate)}${note.text ? ` (${note.text})` : ""}`;
    case "dispute": return `Disputed${said}`;
    case "reminder": return `Reminder sent by ${channelName(note.channel)}${note.text ? ` (${note.text})` : ""}`;
    case "resolved": return `Resolved${said}`;
    case "note": return note.text;
  }
}

export const PROMISE_LABEL: Record<PromiseStatus, string> = { open: "Promised", kept: "Promise kept", broken: "Promise broken" };

/** What Copy puts on the clipboard: an email's subject line, a blank line, then the body; a WhatsApp message as is. */
export function draftClipboard(draft: Pick<ReminderDraft, "subject" | "body">): string {
  return draft.subject ? `Subject: ${draft.subject}\n\n${draft.body}` : draft.body;
}

export function wordingText(draft: Pick<ReminderDraft, "wording" | "fallbackReason">): string {
  if (draft.wording === "model") return "Worded by AI. Every figure and invoice number is filled in from your books.";
  switch (draft.fallbackReason) {
    case "provider_unavailable": return "Standard wording: the AI service did not answer, so the checked template is used.";
    case "invalid_answer": return "Standard wording: the AI's version did not pass the number check, so the template is used.";
    case "language_template_only": return "Standard Bahasa Melayu wording.";
    default: return "Standard wording.";
  }
}

// ---------------------------------------------------------------- the follow-up form

export interface NoteForm { type: Exclude<NoteType, "reminder">; amount: string; promisedDate: string; text: string }
export type NoteBody = { type: NoteType; amount?: string; promisedDate?: string; channel?: NoteChannel; stage?: Stage; text?: string };

/** The request body for the form, or the reason it cannot be saved yet (the server checks the same rules). */
export function noteBody(form: NoteForm, today: string): { body?: NoteBody; error?: string } {
  const note = form.text.trim();
  if (form.type === "promise") {
    const value = form.amount.replace(/,/g, "").replace(/^RM\s*/i, "").trim();
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) return { error: "Enter the promised amount, for example 1500.00." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.promisedDate)) return { error: "Choose the date the customer promised to pay." };
    if (today && form.promisedDate < today) return { error: "The promised date cannot be in the past." };
    return { body: { type: "promise", amount: value, promisedDate: form.promisedDate, text: note || undefined } };
  }
  if (form.type === "dispute" && note.length < 3) return { error: "Say what the customer disputes." };
  if (form.type === "note" && !note) return { error: "Write the note." };
  return { body: { type: form.type, text: note || undefined } };
}

/** "I sent it" after copying a draft: records the reminder; it sends nothing. */
export const reminderBody = (channel: Channel, stage: Stage): NoteBody => ({ type: "reminder", channel, stage });

// ---------------------------------------------------------------- batch statements

export type StatementsFormat = "zip" | "xlsx";
export const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export function statementsPath(period: string, format: StatementsFormat): string {
  return `/api/collections/statements?${new URLSearchParams({ period, format })}`;
}
export const statementsFileName = (period: string, format: StatementsFormat) => `statements-${period}.${format}`;

/** The month that holds an ISO date ("2026-11-29" → "2026-11"). */
export const monthOf = (iso: string) => iso.slice(0, 7);

// ---------------------------------------------------------------- AI Inbox: broken promise

export interface InboxPromise {
  customerId: string; customerName: string; amount: string; promisedDate: string; madeOn: string; received: string;
  netOverdue: string; daysLate: number; stage: Stage | null;
}

export function normaliseInboxPromise(raw: unknown): InboxPromise | undefined {
  const p = record(raw);
  if (!text(p.customerId)) return undefined;
  return { customerId: text(p.customerId), customerName: text(p.customerName), amount: amount(p.amount),
    promisedDate: text(p.promisedDate), madeOn: text(p.madeOn), received: amount(p.received),
    netOverdue: amount(p.netOverdue), daysLate: num(p.daysLate), stage: isStage(p.stage) ? p.stage : null };
}

/** Share of the promised amount received since the promise, 0 to 100. */
export function receivedPercent(promise: Pick<InboxPromise, "amount" | "received">): number {
  const promised = Number(promise.amount), received = Number(promise.received);
  if (!(promised > 0) || !(received > 0)) return 0;
  return Math.min(100, Math.round((received / promised) * 100));
}
