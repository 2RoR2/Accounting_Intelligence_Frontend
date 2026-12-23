import { amountInCents, decimalAmount } from "@/features/common/erp/document-logic";
import { ApiError } from "@/lib/api/client";
import { AGENT_ACTIONS_LIMIT, isShadowRecord, type AgentAction, type AgentActionStatus } from "@/lib/api/agents.service";
import {
  AGENT_STOP_PREFIX, COMPANY_STOP_KEY,
  type AgentPolicy, type BatchEntry, type BatchList, type BatchView, type DecisionAnswer, type LaneFigures, type PolicyLane,
  type PolicySettings, type PolicyStop, type StopTarget,
} from "@/lib/api/agent-supervision.service";
import { formatDate, formatMoney } from "@/lib/format";
import { agentName, laneName, words } from "./agent-words";

/**
 * FE-02: the rules of the supervision screens, apart from their markup, so they can be tested. The server decides
 * everything; this file only reads its answers and puts them in plain words.
 */

// ------------------------------------------------------------------------------------------------ outcomes

export type OutcomeKind = "done" | "refused" | "failed" | "unknown";
export interface Outcome { kind: OutcomeKind; message: string }

/**
 * The server may or may not have acted: a timeout, a dropped connection or a gateway error. Nothing may be sent again
 * until the screen has read what the server recorded.
 */
export function isUnknownOutcome(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.status === undefined || error.status >= 500;
}
export const errorCode = (error: unknown) =>
  error instanceof ApiError && typeof error.details?.code === "string" ? error.details.code : undefined;

const UNKNOWN = "The answer did not arrive, so it is not known whether this went through. Check what the server recorded before you try again.";
const REFUSALS: Record<string, string> = {
  AGENT_ACTION_FAILED: "Approved, but it could not be carried out. Nothing was changed, and this proposal cannot be approved again.",
  AGENT_ACTION_ALREADY_DECIDED: "Someone has already decided this proposal.",
  AGENT_ACTION_PLAN_CHANGED: "Not approved. The document or its journal changed after this was proposed, so what you see is out of date.",
  AGENT_ACTION_OWN_PROPOSAL: "Not approved. You cannot decide your own proposal.",
  AGENT_POLICY_VERSION_CHANGED: "Not saved. Someone changed the settings after you opened them. They were read again: check them, then make your change and save.",
  AGENT_POLICY_CONTACT_UNKNOWN: "Not saved. One of the contacts you added is no longer on the company's list. The list was read again.",
  STEP_UP_REQUIRED: "Not saved. The server asked for another authenticator code. Nothing was changed. Save again to try once more.",
  AGENT_ACTION_SHADOW: "This is a record of what an agent would have done. It cannot be decided.",
};
export class FreshCodeCancelled extends Error {
  constructor() { super("Cancelled. No code was given, so nothing was changed."); }
}
/**
 * RBAC-05: runs a change; when the server refuses it for want of a fresh code, asks for one and runs it once more, only
 * after the server took the code. A second refusal is an ordinary one. Any other failure is never repeated.
 */
export async function withFreshCode<T>(work: () => Promise<T>, ask: () => Promise<boolean>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 403 || errorCode(error) !== "STEP_UP_REQUIRED") throw error;
  }
  if (!await ask()) throw new FreshCodeCancelled();
  return work();
}
/** Why the code itself was not taken. The change waits in every case. */
export function codeProblem(error: unknown): string {
  if (isUnknownOutcome(error)) return "The answer did not arrive. Nothing was changed. Try again with the next code.";
  if ((error as ApiError).status === 429) return "Too many tries. Nothing was changed. Wait a few minutes, then use a new code.";
  const code = errorCode(error);
  if (code === "STEP_UP_CODE_INVALID") return "That code is wrong or was already used. Wait for the next one.";
  if (code === "STEP_UP_NOT_ENROLLED") return "Your account has no authenticator app, so this change cannot be confirmed. Set one up, then try again.";
  return (error as Error).message;
}

/** What to say after a refused or lost request. The server's own words are the fallback. */
export function failureOutcome(error: unknown): Outcome {
  if (error instanceof FreshCodeCancelled) return { kind: "refused", message: error.message };
  if (isUnknownOutcome(error)) return { kind: "unknown", message: UNKNOWN };
  const code = errorCode(error);
  return {
    kind: code === "AGENT_ACTION_FAILED" ? "failed" : "refused",
    message: (code && REFUSALS[code]) || (error instanceof Error && error.message) || "The server refused this.",
  };
}

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
export function approvedOutcome(answer: Pick<DecisionAnswer, "action" | "status" | "alreadyExecuted">): Outcome {
  const done = isCleanBill(answer.action) ? "Approved and posted" : "Approved and done";
  if (answer.status !== "executed") return { kind: "unknown", message: UNKNOWN };
  return { kind: "done", message: answer.alreadyExecuted ? `${done} earlier. Nothing ran a second time.` : `${done}.` };
}
/** What the server recorded, read after a lost answer. "pending" means the request never took effect. */
export function recordedOutcome(status: AgentActionStatus, action: Pick<AgentAction, "action">): Outcome | undefined {
  if (status === "executed") return { kind: "done", message: isCleanBill(action) ? "The server recorded it: approved and posted." : "The server recorded it: approved and done." };
  if (status === "rejected") return { kind: "done", message: "The server recorded it: rejected. Nothing was posted." };
  if (status === "failed") return { kind: "failed", message: REFUSALS.AGENT_ACTION_FAILED };
  return undefined;
}

// ------------------------------------------------------------------------------------------------ proposals

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** AG-28: a clean bill the Bills agent sent for review and may only ask a local admin to approve and post. */
export const isCleanBill = (action: Pick<AgentAction, "action">) => action.action === "document.approve_and_post";

/** Live proposals still open, in the two lists of plan 5.12. A shadow record is never in either. */
export function splitProposals(actions: AgentAction[]) {
  const open = actions.filter((action) => !isShadowRecord(action) && (action.status === "pending" || action.status === "approved"));
  return { approve: open.filter(isCleanBill), needs: open.filter((action) => !isCleanBill(action)) };
}

/**
 * The invoice number for a list, from the name the server files a document under: date_contact_type_number (backend
 * services/naming.py). No list answer carries the number by itself. Any other name is shown as it is; no number, none.
 */
export function invoiceNumber(name: string | null | undefined): string | null {
  const plain = name?.trim().replace(/\.[a-z0-9]{1,6}$/i, "");
  const number = plain && (/^\d{4}-\d{2}-\d{2}_[^_]+_[^_]+_(.+)$/.exec(plain)?.[1] ?? plain);
  return number && number !== "NONUMBER" ? number : null;
}

export interface JournalLine { accountId: string; code: string; name: string | null; debit: string; credit: string }
export interface ProposedJournal { date: string | null; lines: JournalLine[]; debit: string; credit: string; balanced: boolean }

/** The journal an approval would write, from the stored plan: a bill's own lines, or a bank payment's `journal`. */
export function proposedJournal(action: Pick<AgentAction, "proposal">): ProposedJournal | undefined {
  const proposal = record(action.proposal);
  const source = Array.isArray(proposal.lines) ? proposal : record(proposal.journal);
  const lines = array(source.lines).map(record).map((line) => ({
    accountId: String(line.accountId ?? ""), code: String(line.code ?? ""), name: text(line.name) ?? null,
    debit: String(line.debit ?? ""), credit: String(line.credit ?? ""),
  }));
  if (!lines.length || !lines.every((line) => isAmount(line.debit) && isAmount(line.credit))) return undefined;
  return { date: text(source.journalDate) ?? text(proposal.journalDate) ?? null, lines, ...journalTotals(lines) };
}
const isAmount = (value: string) => /^\d+(\.\d+)?$/.test(value);
export function journalTotals(lines: Pick<JournalLine, "debit" | "credit">[]) {
  const sum = (side: "debit" | "credit") => lines.reduce((total, line) => total + amountInCents(line[side]), 0n);
  const debit = sum("debit"), credit = sum("credit");
  return { debit: decimalAmount(debit), credit: decimalAmount(credit), balanced: debit === credit };
}

export function proposalDocumentId(action: AgentAction): string | undefined {
  return text(record(record(action.evidence).document).id) ?? text(record(action.proposal).documentId)
    ?? (action.subject?.type === "document" ? action.subject.id ?? undefined : undefined);
}
/** The revision the agent checked. A document changed since then is not the one it proposed. */
export function proposalRevision(action: AgentAction): number | undefined {
  const revision = record(record(action.evidence).document).contentRevision;
  return typeof revision === "number" ? revision : undefined;
}
export interface VerifiedField { key: string; pages: number[]; value: string | null }
export const verifiedFields = (action: AgentAction): VerifiedField[] =>
  array(record(action.evidence).fields).map(record).filter((field) => text(field.key)).map((field) => ({
    key: String(field.key), pages: array(field.pages).filter((page): page is number => typeof page === "number"), value: text(field.value) ?? null,
  }));

/** A field as it reads on screen: a date in words, an amount in its own currency, anything else as printed. */
export function fieldText(key: string, value: string | null | undefined, currency?: string | null): string {
  if (!value) return "On the page";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  return currency && /^(sub)?total$|^tax$/.test(key) && isAmount(value) ? formatMoney(value, { currency }) : value;
}

const CHECKS: Record<string, string> = {
  supplier_known: "The supplier is known",
  supplier_at_level: "The supplier is at level",
  fields_verified: "Every required field was found on the page",
  no_flags: "No fraud, duplicate or price flag",
  period_open: "The accounting period is open",
  not_sampled: "Not picked for an accuracy check",
  model_unchanged: "Read by the reader the lane was confirmed with",
  under_limit: "Within the lane's limit and daily caps",
  lane_on: "The automatic lane is switched on",
};
export const checkText = (key: string) => CHECKS[key] ?? words(key);
export interface Check { key: string; passed: boolean; detail: string | null }
/** The checks the agent recorded, the ones not met first. */
export function proposalChecks(action: AgentAction): Check[] {
  const facts = record(record(action.evidence).facts);
  const checks = Object.entries(facts).map(([key, value]) => {
    const fact = record(value);
    const codes = array(fact.codes).filter((code): code is string => typeof code === "string");
    return { key, passed: fact.passed === true, detail: codes.length ? codes.map(words).join(", ") : null };
  });
  if (checks.length) return checks.sort((a, b) => Number(a.passed) - Number(b.passed));
  // Without a list of facts, the policy's own reasons say which checks passed and failed.
  return action.reasons.flatMap((code) => {
    const [kind, key, ...rest] = code.split(":");
    if (!key || (kind !== "passed" && kind !== "failed")) return [];
    return [{ key, passed: kind === "passed", detail: rest.length ? words(rest.join(":")) : null }];
  }).sort((a, b) => Number(a.passed) - Number(b.passed));
}
/** Why the agents did not finish it themselves, as reason codes for `reasonText`. */
export function notAutomaticReasons(action: AgentAction): string[] {
  const own = array(record(action.evidence).notPostedBecause).filter((code): code is string => typeof code === "string");
  return (own.length ? own : action.reasons).filter((code) => !code.startsWith("passed:") && !code.startsWith("lane:"));
}
/** What the person who flagged a posted item wrote, on the reversal the flag asked for. */
export const proposalNote = (action: AgentAction) => action.action === "journal.reverse" ? text(record(action.arguments).reason) : undefined;
export const proposalJournalId = (action: AgentAction) =>
  action.subject?.type === "journal" ? action.subject.id ?? undefined : undefined;

/** The bank line and the record a bank proposal joins, in plain pairs. */
export function bankFacts(action: AgentAction): Array<[string, string]> {
  const proposal = record(action.proposal), line = record(proposal.bankLine), to = record(proposal.record);
  const amount = (value: unknown, currency: unknown) => formatMoney(String(value), { currency: text(currency) });
  const pairs: Array<[string, string]> = [];
  if (line.amount != null) pairs.push(["Bank line", `${amount(line.amount, line.currency)} ${line.direction === "money_in" ? "in" : "out"}`]);
  if (text(line.postedDate)) pairs.push(["Bank date", formatDate(String(line.postedDate))]);
  if (to.total != null) pairs.push(["Record total", amount(to.total, to.currency)]);
  if (to.amountDue != null) pairs.push(["Still due", amount(to.amountDue, to.currency)]);
  if (proposal.postsJournal === false) pairs.push(["Journal", "None: this only confirms the match"]);
  return pairs;
}
/**
 * Why this proposal may not be approved from here, if it may not: a person approves only what is on the screen. The
 * server checks the plan again and has the last word.
 */
export function approvalBlock(action: AgentAction, evidence: { doc: { contentRevision?: number } | null; extraction: unknown; journal: unknown }): string | undefined {
  const journal = proposedJournal(action), revision = proposalRevision(action);
  if (proposalDocumentId(action) && !(evidence.doc && evidence.extraction)) return "The document is not on the screen, so this cannot be approved here.";
  if (revision !== undefined && evidence.doc?.contentRevision !== undefined && evidence.doc.contentRevision !== revision) {
    return "The document changed after this was proposed, so it cannot be approved. Reject it, or open the document.";
  }
  if (isCleanBill(action) && !journal) return "The journal is not on the screen, so this cannot be approved here.";
  if (journal && !journal.balanced) return "The debits and credits do not match, so this cannot be approved.";
  if (action.action === "journal.reverse" && !evidence.journal) return "The posted journal could not be loaded, so this cannot be approved here.";
  const plan = record(record(action.proposal).journal);
  if (plan.canPost === false) return text(plan.blockedReason) ?? "The server cannot post this journal now.";
  return undefined;
}

export const canApprove = (action: AgentAction) => action.canDecide && !isShadowRecord(action);
/** Why the buttons are missing, for a person who cannot decide this one. */
export const cannotDecideText = (action: AgentAction) => isCleanBill(action) || action.action === "journal.reverse"
  ? "A local admin decides this one. You can read it here."
  : "Your account cannot decide this one. You can read it here.";

// ------------------------------------------------------------------------------------------------ the daily batch

const PICKED: Record<string, string> = {
  full_review: "Its lane is on full review",
  lane_unknown: "Its lane is not known",
  first_of_party: "One of the first 5 for this supplier or payee",
  party_unknown: "The supplier or payee could not be read",
  top_fifth_of_limit: "In the top fifth of the lane's limit",
  new_account: "First time this account is used here",
  amount_far_from_usual: "Far from the usual amount",
  payment_after_new_match: "Payment after a new kind of match",
  message_sent: "A message was sent",
  email_while_new: "Came by email while the lane is new",
};
export const pickedText = (rule: string) => PICKED[rule] ?? words(rule);

export const itemsToCheck = (batch: BatchView): BatchEntry[] => [...batch.picked, ...batch.sample];
export const leftToMark = (batch: BatchView) => itemsToCheck(batch).filter((entry) => !entry.verdict).length;
/** The next unmarked item after this one, wrapping round, so a review runs without going back to the list. */
export function nextToMark(batch: BatchView, after: string): string | undefined {
  const all = itemsToCheck(batch);
  const start = all.findIndex((entry) => entry.actionId === after);
  return [...all.slice(start + 1), ...all.slice(0, Math.max(start, 0))].find((entry) => !entry.verdict)?.actionId;
}
/** The day to open first: the oldest open one, since that is what stops the lanes; else the newest. */
export function firstBatch<T extends { date: string; status: string }>(items: T[]): T | undefined {
  const byDate = [...items].sort((a, b) => a.date.localeCompare(b.date));
  return byDate.find((item) => item.status === "open") ?? byDate.at(-1);
}
/** Days with automatic work and no batch yet. The batch job makes them; a person may too. */
export const daysWithoutBatch = (days: string[], items: { date: string }[]) => days.filter((day) => !items.some((item) => item.date === day));

// ------------------------------------------------------------------------------------------------ what waits, elsewhere

/** A count of a list the server cut at its limit is "at least": "200+". */
export const countText = (count: number, full: boolean) => `${count}${full ? "+" : ""}`;

export interface AgentAttentionRow { tab: "needs" | "approve" | "batch"; count: string; title: string; detail: string }
/** `unknown`: a read failed or was cut short, so no rows does not mean that nothing waits. */
export interface AgentAttentionState { rows: AgentAttentionRow[]; waiting: number; loading: boolean; unknown: boolean }
export const ATTENTION_LOADING: AgentAttentionState = { rows: [], waiting: 0, loading: true, unknown: false };

/**
 * The rows for the dashboard and the AI Inbox: only what this person can decide, and no row at nothing. A list that
 * could not be read (null) is a row of its own, as a failed figure is on the dashboard, and is not counted as work.
 */
export function agentAttention(actions: AgentAction[] | null, batches: BatchList | null): AgentAttentionState {
  const { approve, needs } = splitProposals((actions ?? []).filter((action) => action.canDecide));
  const open = batches?.items.filter((item) => item.status === "open") ?? [];
  const full = (actions?.length ?? 0) >= AGENT_ACTIONS_LIMIT;
  const work = [
    { tab: "approve" as const, count: approve.length, title: approve.length === 1 ? "clean bill to approve" : "clean bills to approve", detail: "Checked by the Bills agent. You approve and post each one" },
    { tab: "needs" as const, count: needs.length, title: needs.length === 1 ? "agent proposal needs you" : "agent proposals need you", detail: "An agent could not decide these by itself" },
    { tab: "batch" as const, count: open.length, title: open.length === 1 ? "daily batch to review" : "daily batches to review",
      detail: batches?.overdue ? "Overdue: the lanes checked afterwards have stopped" : "What the agents did by themselves" },
  ];
  const rows: AgentAttentionRow[] = work.filter((row) => row.count > 0).map((row) => ({ ...row, count: countText(row.count, full && row.tab !== "batch") }));
  const waiting = rows.length;
  const missing = (tab: AgentAttentionRow["tab"], title: string, detail: string) => rows.push({ tab, count: "—", title, detail });
  if (!actions) missing("needs", "agent proposals could not be loaded", "There may be some for you to decide. Open the list to try again");
  // The server gives the newest 200. When none of those is for this person, an older one still may be.
  else if (full && !approve.length && !needs.length) missing("needs", "not every proposal was checked", "The list is full, so an older one may be for you to decide");
  if (!batches) missing("batch", "daily batches could not be loaded", "One may be waiting for your review. Open the list to try again");
  return { rows, waiting, loading: false, unknown: rows.length > waiting };
}

// ------------------------------------------------------------------------------------------------ lanes and stops

export const ownStop = (policy: AgentPolicy): PolicyStop | undefined => policy.stops.details.find((stop) => stop.key === COMPANY_STOP_KEY);
/** The pauses of single lanes and agents, without the company's stop switch. */
export const pauses = (policy: AgentPolicy) => policy.stops.details.filter((stop) => stop.key !== COMPANY_STOP_KEY);
export const stopTarget = (key: string): StopTarget => key === COMPANY_STOP_KEY ? { kind: "company" }
  : key.startsWith(AGENT_STOP_PREFIX) ? { kind: "agent", name: key.slice(AGENT_STOP_PREFIX.length) } : { kind: "lane", name: key };
export const stopTargetName = (target: StopTarget) =>
  target.kind === "company" ? "All automatic actions" : target.kind === "agent" ? agentName(target.name) : laneName(target.name);

const LANE_WHY: Record<string, string> = {
  paused: "Paused",
  off: "Off: people do this work",
  shadow: "Records what it would do, changes nothing",
  owner_left: "Not acting: the local admin who confirmed it is no longer active",
  unconfirmed: "Not acting: its figures changed and need confirming again",
};
/** What the lane does now, the stops included: a lane may be live in its settings and still not act. */
export function laneState(lane: PolicyLane, policy: AgentPolicy): string {
  if (lane.paused) return LANE_WHY.paused;
  if (lane.mode !== "off" && policy.stops.company) return "Not acting: all automatic actions are stopped";
  if (lane.on && lane.tier === "tier2" && policy.batch.missing) return "Not acting: a daily batch is missing";
  if (lane.on && lane.tier === "tier2" && policy.batch.overdue) return "Not acting: a daily batch is overdue";
  if (lane.on) return "Acting";
  return (lane.why && LANE_WHY[lane.why]) || "Not acting";
}
export const laneLimitText = (figures: LaneFigures) => (figures.limit === null ? "No amount" : `${formatMoney(figures.limit)} an item`);
export const laneSampleText = (lane: PolicyLane) => lane.tier === "tier2" ? `1 in ${lane.figures.sampleOneIn}` : "Not sampled";

/** The figures a local admin confirms, line by line, before a lane goes live. */
export function figureLines(lane: PolicyLane): Array<[string, string]> {
  const { figures } = lane;
  return [
    ["Limit for one item", figures.limit === null ? "This lane has no amount limit" : formatMoney(figures.limit)],
    ["Most items in a day", String(figures.dailyCapItems)],
    ["Most money in a day", formatMoney(figures.dailyCapValue)],
    ["Checked afterwards", `1 in ${figures.sampleOneIn}`],
    ["While the lane is new", `1 in ${figures.startSampleOneIn} for the first ${figures.startItems} items`],
  ];
}

// ------------------------------------------------------------------------------------------------ the settings form

export type SettingKey = Exclude<keyof PolicySettings, "excludedReceiptTypes" | "excludedSupplierIds" | "excludedCustomerIds" | "receiptPaidFromAccountId">;
export interface SettingField { key: SettingKey; label: string; hint: (policy: AgentPolicy) => string; money?: boolean }
export const SETTING_FIELDS: ReadonlyArray<{ title: string; fields: SettingField[] }> = [
  { title: "Limits, shared by every lane", fields: [
    { key: "amountLimit", label: "Most for one item (RM)", money: true, hint: (p) => `Up to ${formatMoney(p.platform.amountCeiling)}, the platform's ceiling` },
    { key: "smallItemsLimit", label: "Most for a small item (RM)", money: true, hint: (p) => `Up to ${formatMoney(p.platform.smallItemsCeiling)}, and not above the limit for one item` },
    { key: "dailyCapItems", label: "Most items in a day, per lane", hint: () => "1 to 50" },
    { key: "dailyCapValue", label: "Most money in a day (RM)", money: true, hint: () => `Up to ${formatMoney("20000")}` },
    { key: "messagesPerDay", label: "Most messages in a day", hint: () => "1 to 100" },
  ] },
  { title: "Checks afterwards", fields: [
    { key: "sampleOneIn", label: "Check 1 in", hint: (p) => `1 to ${p.platform.sampleFloorOneIn}. A smaller number checks more` },
    { key: "newLaneSampleOneIn", label: "New lane: check 1 in", hint: (p) => `1 to ${p.platform.sampleFloorOneIn}` },
    { key: "newLaneItems", label: "A lane is new for its first items", hint: () => "At least 50" },
    { key: "smallReceiptSampleOneIn", label: "Small receipts: check 1 in", hint: (p) => `1 to ${p.platform.sampleFloorOneIn}` },
    { key: "smallReceiptItems", label: "For the first small receipts", hint: () => "At least 100" },
    { key: "reviewLapseDays", label: "Working days to review a batch", hint: () => "1 to 5. After that the lanes stop" },
  ] },
];
const FIELDS = SETTING_FIELDS.flatMap((group) => group.fields);
export type SettingsForm = Record<SettingKey, string> & { excluded: string[] };
export const settingsForm = (settings: PolicySettings): SettingsForm => ({
  ...(Object.fromEntries(FIELDS.map(({ key }) => [key, String(settings[key])])) as Record<SettingKey, string>),
  excluded: settings.excludedReceiptTypes,
});
/** A form the server could read. The ranges are the server's to check: it answers with its own words. */
export function settingsErrors(form: SettingsForm): Partial<Record<SettingKey, string>> {
  return Object.fromEntries(FIELDS.flatMap(({ key, money }) => {
    const value = form[key].trim();
    const ok = money ? /^\d+(\.\d{1,2})?$/.test(value) : /^\d+$/.test(value);
    return ok ? [] : [[key, money ? "Enter an amount, such as 1000 or 1000.50." : "Enter a whole number."]];
  }));
}
/** Only what the person changed, so another admin's change to a different setting is not written over. */
export function changedSettings(form: SettingsForm, saved: PolicySettings): Partial<PolicySettings> {
  const changes: Record<string, unknown> = {};
  for (const { key, money } of FIELDS) {
    const value = form[key].trim(), before = String(saved[key]);
    if (money ? amountInCents(value) !== amountInCents(before) : Number(value) !== Number(before)) changes[key] = money ? value : Number(value);
  }
  if ([...form.excluded].sort().join() !== [...saved.excludedReceiptTypes].sort().join()) changes.excludedReceiptTypes = form.excluded;
  return changes as Partial<PolicySettings>;
}
/** The figures a lane is confirmed at. Changing one switches every live lane off until it is confirmed again. */
const CONFIRMED_KEYS: ReadonlySet<string> = new Set<keyof PolicySettings>([
  "amountLimit", "smallItemsLimit", "dailyCapItems", "dailyCapValue", "sampleOneIn", "newLaneSampleOneIn", "newLaneItems",
  "smallReceiptSampleOneIn", "smallReceiptItems",
]);
export const unconfirmsLanes = (changes: Partial<PolicySettings>, lanes: PolicyLane[]) =>
  Object.keys(changes).some((key) => CONFIRMED_KEYS.has(key)) && lanes.some((lane) => lane.mode === "live");

// ------------------------------------------------------------------------------ excluded contacts, the receipts' account

export interface ContactSettings { policyId: string; suppliers: string[]; customers: string[]; account: string | null }
/** The most contacts the server takes in each list. */
export const EXCLUDED_MAX = 200;
/** The stored settings, or null when this server does not have them: a control it cannot save is never shown. */
export function contactSettings({ policyId, settings }: Pick<AgentPolicy, "policyId" | "settings">): ContactSettings | null {
  const { excludedSupplierIds: suppliers, excludedCustomerIds: customers, receiptPaidFromAccountId: account } = settings;
  return policyId && Array.isArray(suppliers) && Array.isArray(customers) && account !== undefined ? { policyId, suppliers, customers, account } : null;
}
export function contactMoves(before: string[], now: string[]) {
  return { added: now.filter((id) => !before.includes(id)), removed: before.filter((id) => !now.includes(id)) };
}
const sameIds = (a: string[], b: string[]) => { const { added, removed } = contactMoves(a, b); return !added.length && !removed.length; };
/** Only what the person changed; a changed list goes whole, because the server replaces the stored one. */
export function contactChanges(form: ContactSettings, saved: ContactSettings): Partial<PolicySettings> {
  return {
    ...(sameIds(form.suppliers, saved.suppliers) ? {} : { excludedSupplierIds: form.suppliers }),
    ...(sameIds(form.customers, saved.customers) ? {} : { excludedCustomerIds: form.customers }),
    ...(form.account === saved.account ? {} : { receiptPaidFromAccountId: form.account }),
  };
}
export const sameContacts = (a: ContactSettings, b: ContactSettings) => Object.keys(contactChanges(a, b)).length === 0;

/** The receipt types never posted automatically. The server's five defaults; dropping one needs a note. */
export const DEFAULT_EXCLUDED: ReadonlyArray<[string, string]> = [
  ["entertainment", "Entertainment"],
  ["gifts_donations", "Gifts and donations"],
  ["fines_penalties", "Fines and penalties"],
  ["owner_director_account", "Paid from an owner's or director's account"],
  ["first_time_merchant", "A merchant seen for the first time"],
];
export const receiptTypes = (settings: PolicySettings): Array<[string, string]> => [
  ...DEFAULT_EXCLUDED,
  ...settings.excludedReceiptTypes.filter((type) => !DEFAULT_EXCLUDED.some(([key]) => key === type)).map((type): [string, string] => [type, words(type)]),
];
export const needsNote = (changes: Partial<PolicySettings>, saved: PolicySettings) => {
  const after = changes.excludedReceiptTypes;
  return !!after && DEFAULT_EXCLUDED.some(([key]) => saved.excludedReceiptTypes.includes(key) && !after.includes(key));
};
