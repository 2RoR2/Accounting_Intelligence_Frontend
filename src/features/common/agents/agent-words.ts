import type { AgentAction, AgentActor } from "@/lib/api/agents.service";
import { formatPercent } from "@/lib/format";

/**
 * FE-01: plain words for the agent console. Every reason shown comes from the policy engine's fixed codes
 * (backend `services/agents/policy.py`), translated here by rule: no model writes them (plan 5.12, ASI09).
 * An unknown code is shown as itself, with underscores as spaces, so nothing is hidden.
 */

const AGENTS: Record<string, string> = {
  bills: "Bills agent", bank: "Bank agent", controls: "Controls agent", intake: "Intake agent",
  close: "Close agent", collections: "Collections agent", analyst: "Analyst agent",
};
export const agentName = (key: string | null | undefined) =>
  (key && AGENTS[key]) || (key ? `${words(key)} agent` : "Agent");

/** Who proposed it: an agent by its name, a person by theirs. */
export function proposerName(actor: AgentActor | null | undefined): string {
  if (!actor) return "Unknown";
  if (actor.agentKey) return agentName(actor.agentKey);
  return actor.name || (actor.role ? words(actor.role) : "Unknown");
}

const LANES: Record<string, string> = {
  "bill.prepare": "Prepare clean bills",
  "bill.known_supplier": "Bills from a supplier at level",
  "bill.recurring": "Regular monthly bills",
  "bank.match.reference": "Bank match by reference",
  "bank.match.unique": "Bank match unique by amount, date and name",
  "bank.payment": "Payment journal for a confirmed match",
  "bank.charge": "Bank charges and interest",
  "receipt.small": "Small receipts",
  "request.document": "Ask for a missing document",
  "reminder.friendly": "First payment reminder",
  "close.step_proven": "Tick a close step proven by an evidence pack",
};
export const laneName = (lane: string | null | undefined) => (lane ? LANES[lane] ?? lane : "No lane");

const FACTS: Record<string, string> = {
  lane_on: "the lane is switched on",
  under_limit: "under the amount limit",
  period_open: "the period is open",
  supplier_known: "a known supplier",
  supplier_level: "the supplier is at level",
  supplier_at_level: "the supplier is at level",
  fields_verified: "every required field was found on the page",
  no_flags: "no fraud, duplicate or price flag",
  not_sampled: "not picked for an accuracy check",
  close_step_proven: "the check passes and a reviewed evidence pack matches the books",
  model_unchanged: "read by the reader the lane was confirmed with",
  ceiling: "within what this kind of action may do",
};
const factName = (fact: string) => FACTS[fact] ?? words(fact);

const FIXED: Record<string, string> = {
  "stop:company": "The company's stop switch is on, so nothing runs automatically",
  "stop:agent_paused": "This agent is paused",
  "stop:batch_missing": "A daily batch was still missing at 12 noon the next day, so people do this work",
  "stop:batch_overdue": "The daily batch review is overdue",
  "stop:policy_unavailable": "The autonomy settings could not be read, so a person decides",
  "ceiling:never_run": "An agent never does this: a person does it on their own screen",
  "ceiling:never_list": "A person always decides this kind of action",
  "ceiling:effect_class": "Above what this kind of action may do automatically",
  "ceiling:two_people": "Above the amount that needs two people",
  no_lane: "No lane covers this action, so a person decides",
};

/** One reason code in plain words, e.g. "failed:under_limit:over" → "Not met: under the amount limit (over)". */
export function reasonText(code: string): string {
  if (FIXED[code]) return FIXED[code];
  const [kind, name = "", ...rest] = code.split(":");
  const detail = rest.join(":");
  if (kind === "passed") return `Met: ${factName(name)}`;
  if (kind === "failed") return `Not met: ${factName(name)}${detail ? ` (${words(detail)})` : ""}`;
  if (kind === "lane") return `Nearest lane: ${laneName([name, ...rest].join(":"))}`;
  if (kind === "shadow") return `${laneName([name, ...rest].join(":"))} is in shadow: recorded, not run`;
  return words(code);
}

export const TIER_LABELS: Record<string, string> = {
  tier1: "Tier 1: automatic",
  tier2: "Tier 2: automatic, checked afterwards",
  tier3: "Tier 3: a person approves",
  never: "Never automatic",
};
export const tierLabel = (tier: string | null | undefined) => (tier ? TIER_LABELS[tier] ?? words(tier) : "—");

export const modeLabel = (mode: string) => (mode === "live" ? "Live" : mode === "shadow" ? "Shadow" : words(mode));

const STATUS: Record<string, string> = {
  pending: "Waiting for a person", approved: "Approved", rejected: "Rejected", executed: "Done", failed: "Failed",
};
/** A shadow record is never decided, so it never "waits": it is a record. */
export function statusText(action: Pick<AgentAction, "mode" | "status">): string {
  if (action.mode !== "live") return "Shadow record";
  return STATUS[action.status] ?? words(action.status);
}

const EVENTS: Record<string, string> = {
  proposed: "Proposed", approved: "Approved", rejected: "Rejected", executed: "Ran on the server", failed: "Failed",
  outcome_recorded: "Outcome recorded", superseded: "Replaced by a newer proposal",
  pack_built: "Evidence pack built", undone: "Undone by a person", reviewed: "Checked in the daily batch", flagged: "Flagged in the daily batch",
};
export const eventText = (type: string) => EVENTS[type] ?? words(type);

/** FE-06: actions the log records with no description of their own. */
const ACTIONS: Record<string, string> = {
  "evidence.build_pack": "Build an evidence pack",
  "close.open_board": "Set up the close steps of a month",
  "close.update_step": "Update a close step from its check",
  "close.sign_step": "Sign a close step",
  "close.reopen_step": "Reopen a close step",
  "close.complete_step": "Tick a close step",
};
export const actionText = (action: string) => ACTIONS[action] ?? words(action);

const NOT_COUNTED: Record<string, string> = {
  newer_proposal: "a newer proposal replaced it",
  superseded: "a newer proposal replaced it",
  not_a_person: "an agent decided, not a person",
  unknown: "no reason recorded",
};
export const notCountedText = (code: string) => NOT_COUNTED[code] ?? words(code);

/** What a recorded outcome says, when it says it: whether the person did what the agent proposed. */
export function outcomeText(detail: Record<string, unknown> | null | undefined): string | undefined {
  if (!detail) return undefined;
  if (detail.counted === false) return `Not counted${typeof detail.notCounted === "string" ? `: ${notCountedText(detail.notCounted)}` : ""}`;
  if (detail.agreed === true) return "A person did what the agent proposed";
  if (detail.agreed === false) return "A person decided differently";
  return undefined;
}

const LEVEL_REASONS: Record<string, string> = {
  "three_in_a_row:live": "Last 3 bills posted as proposed (live)",
  "three_in_a_row:replay": "Last 3 bills posted as proposed (replay)",
};
export const levelReasonText = (reason: string | null | undefined) =>
  reason ? LEVEL_REASONS[reason] ?? words(reason.replace(":", ": ")) : "—";

/** A rate from the report ("0.9612", or null with nothing decided) as a percentage with one decimal place. */
export function rateText(rate: string | null | undefined): string {
  return formatPercent(rate, { ratio: true, fixed: true, empty: "—" });
}

export function words(code: string): string {
  const text = code.replaceAll("_", " ").replaceAll(".", " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : code;
}

/**
 * The target tier map, plan section 5.8, shown read-only. It is the plan's agreed target, not this company's state:
 * which lanes are on is the Settings tab's job (FE-02).
 */
export interface TierMapRow { workflow: string; step: string; today: string; target: string; humanSteps: string }
export const TIER_MAP: readonly TierMapRow[] = [
  { workflow: "Supplier invoices", step: "Read, extract, validate, check for duplicates, suggest the account", today: "1", target: "1", humanSteps: "0, then 0" },
  { workflow: "Supplier invoices", step: "Link to a known supplier by exact remembered name", today: "1", target: "1", humanSteps: "0, then 0" },
  { workflow: "Supplier invoices", step: "Add a supplier; change supplier details", today: "Person", target: "Person, always", humanSteps: "" },
  { workflow: "Supplier invoices", step: "Clean document outside every tier 2 lane", today: "3", target: "3, with one approver: the agent submits, a local admin approves and posts in one step", humanSteps: "At least 3 by two people, then 1" },
  { workflow: "Supplier invoices", step: "Clean document from a supplier at level, or a regular bill near its usual amount", today: "3", target: "2", humanSteps: "At least 3, then 0 before the batch" },
  { workflow: "Supplier invoices", step: "Any other document: edited, unverified, flagged, new supplier, over the limit", today: "3", target: "3, as today", humanSteps: "At least 3, then at least 3" },
  { workflow: "Supplier invoices", step: "Reverse", today: "Person", target: "Person (local admin), always", humanSteps: "" },
  { workflow: "Supplier invoices", step: "Pay", today: "Out of scope", target: "Person, always", humanSteps: "" },
  { workflow: "Receipts", step: "Read and check", today: "1", target: "1", humanSteps: "0, then 0" },
  { workflow: "Receipts", step: "Post, at or under the small-items limit", today: "Cannot be posted from a scan today", target: "2", humanSteps: "Not possible today, then 0 before the batch" },
  { workflow: "Receipts", step: "Post, above the limit or matching a bank line", today: "Cannot be posted from a scan today", target: "3", humanSteps: "Then 1" },
  { workflow: "Bank reconciliation", step: "Import a statement", today: "Person", target: "Person", humanSteps: "1, then 1 per statement" },
  { workflow: "Bank reconciliation", step: "Find and score candidates", today: "1", target: "1", humanSteps: "0, then 0" },
  { workflow: "Bank reconciliation", step: "Confirm a match with an exact reference", today: "3", target: "1", humanSteps: "1, then 0" },
  { workflow: "Bank reconciliation", step: "Confirm a match that is unique by amount, date and name", today: "3", target: "1", humanSteps: "1, then 0" },
  { workflow: "Bank reconciliation", step: "Any other match: several candidates, partial, many-to-one", today: "3", target: "3, shown with its basis (rule, match, memory, similar)", humanSteps: "1, then 1" },
  { workflow: "Bank reconciliation", step: "Record the payment journal for a confirmed one-to-one match", today: "3, local admin only", target: "2", humanSteps: "1, then 0 before the batch" },
  { workflow: "Bank reconciliation", step: "Record a bank charge or interest line", today: "3", target: "2 under the small-items limit", humanSteps: "1, then 0 before the batch" },
  { workflow: "Bank reconciliation", step: "Complete the reconciliation period", today: "Person", target: "Person, always", humanSteps: "" },
  { workflow: "Month-end close", step: "Run the checks every day, list missing documents, chase inside the app, draft the checklist", today: "On request", target: "1", humanSteps: "" },
  { workflow: "Month-end close", step: "Email the company's own people about a missing document", today: "Copy-only list", target: "2", humanSteps: "1 per request, then 0" },
  { workflow: "Month-end close", step: "Draft accrual and recurring journals", today: "None", target: "1 as drafts; posting is 3, because these are estimates", humanSteps: "" },
  { workflow: "Month-end close", step: "Sign off and lock; reopen", today: "Person", target: "Person (local admin), always", humanSteps: "" },
  { workflow: "Collections", step: "Ageing, stages, reminder drafts, promise tracking", today: "On request", target: "1, drafts only", humanSteps: "" },
  { workflow: "Collections", step: "Send the first reminder", today: "A person copies the draft and sends it elsewhere", target: "2", humanSteps: "1, then 0 before the batch" },
  { workflow: "Collections", step: "Send a later reminder; handle a dispute", today: "Person", target: "Person, always", humanSteps: "" },
  { workflow: "Collections", step: "Write-off, credit note", today: "Person", target: "Person, always", humanSteps: "" },
  { workflow: "Anomaly and fraud", step: "Check every document, and the whole period nightly", today: "1 on request", target: "1", humanSteps: "" },
  { workflow: "Anomaly and fraud", step: "Flag an item, force tier 3, pause an agent", today: "None", target: "1", humanSteps: "" },
  { workflow: "Anomaly and fraud", step: "Dismiss a flag", today: "3", target: "3, with a reason, as today", humanSteps: "" },
  { workflow: "Ask", step: "Answer questions, including \"what did the agents do and why\"", today: "1", target: "1, read only", humanSteps: "" },
];
