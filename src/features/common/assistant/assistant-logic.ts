/** Pure rules behind the Ask AccordAI panel: link safety, answer parsing, fact formatting, keyboard. */
import { figureInContext, segmentFigures, type FigureRef } from "@/features/common/figures/figures";
import type {
  AnswerKind, AssistantAnswer, AssistantCitation, AssistantContext, AssistantFact, AssistantGeneral, AssistantHelp, AssistantMemory,
  AssistantSection, AssistantStatus, AssistantTopic, AssistantVisual, HistoryTurn, Turn, VisualItem,
} from "./types";
import { MAX_QUESTION_LENGTH } from "./types";

/**
 * A link is only used when it is an in-app path the server sent. Anything else (an absolute URL, a
 * protocol-relative `//host`, `javascript:`, a backslash trick, whitespace or control characters) is dropped, so a
 * confused or manipulated model can never send the user somewhere else.
 */
export function safeHref(href: unknown): string | null {
  if (typeof href !== "string") return null;
  const value = href.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.length > 512) return null;
  if (/[\\\s\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

const text = (value: unknown, max = 600): string => (typeof value === "string" ? value.slice(0, max) : "");

/** A response from the server is data: keep the fields we know, in the types we expect, and drop the rest. */
export function normaliseAnswer(raw: unknown): AssistantAnswer {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const facts: AssistantFact[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(data.facts) ? data.facts : []) {
    if (!item || typeof item !== "object") continue;
    const fact = item as Record<string, unknown>;
    const id = text(fact.id, 40);
    const label = text(fact.label, 120);
    const value = text(fact.value, 80);
    if (!id || !value || seen.has(id)) continue;
    seen.add(id);
    facts.push({ id, label: label || "Figure", value, unit: text(fact.unit, 24) || null, href: safeHref(fact.href) });
  }
  const citations = normaliseCitations(data.citations);
  const suggestions = (Array.isArray(data.suggestions) ? data.suggestions : [])
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim().slice(0, MAX_QUESTION_LENGTH))
    .slice(0, 4);
  const refused = data.refused === true;
  const kind: AnswerKind = refused ? "refused"
    : (ANSWER_KINDS as readonly string[]).includes(data.kind as string) ? data.kind as AnswerKind : "answer";
  return {
    answer: text(data.answer, 4000),
    facts,
    citations,
    refused,
    fallback: data.fallback === true,
    suggestions,
    auditId: text(data.auditId, 80) || null,
    toolsUsed: (Array.isArray(data.toolsUsed) ? data.toolsUsed : [])
      .filter((item): item is string => typeof item === "string" && /^[a-z0-9_]{1,40}$/i.test(item))
      .slice(0, 8),
    model: text(data.model, 80) || null,
    kind,
    capabilities: kind === "smalltalk" ? normaliseTopics(data.capabilities) : [],
    help: kind === "help" ? normaliseHelp(data.help) : null,
    closest: questions(data.closest, 3),
    visual: kind === "answer" ? normaliseVisual(data.visual, new Set(facts.map((fact) => fact.id))) : null,
    memory: normaliseMemory(data.memory),
    sections: kind === "answer" ? normaliseSections(data.sections, new Set(facts.map((fact) => fact.id))) : null,
    general: kind === "general" ? normaliseGeneral(data.general) : null,
  };
}

/** The label every general-guidance answer carries, whatever the server sent. */
export const GENERAL_LABEL = "General guidance, not from your books";

const ANSWER_KINDS = ["answer", "help", "general", "smalltalk", "unknown", "refused"] as const;

function normaliseCitations(value: unknown): AssistantCitation[] {
  const citations: AssistantCitation[] = [];
  const keys = new Set<string>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const citation = item as Record<string, unknown>;
    const label = text(citation.label, 160);
    if (!label) continue;
    const href = safeHref(citation.href);
    const key = `${label}|${href ?? ""}`;
    if (keys.has(key)) continue;
    keys.add(key);
    citations.push({ label, href });
  }
  return citations;
}

function normaliseGeneral(value: unknown): AssistantGeneral {
  const general = record(value);
  return { label: GENERAL_LABEL, source: text(general?.source, 80) || "General accounting knowledge" };
}

/** Sections of a multi-part answer. A section may only name facts the answer carries; others are dropped. */
function normaliseSections(value: unknown, known: Set<string>): AssistantSection[] | null {
  if (!Array.isArray(value)) return null;
  const sections = value.flatMap((entry): AssistantSection[] => {
    const section = record(entry);
    const body = text(section?.text, 4000);
    if (!section || !body) return [];
    const kind = (["answer", "general", "help"] as const).find((item) => item === section.kind) ?? "answer";
    const factIds = (Array.isArray(section.factIds) ? section.factIds : []).map((id) => text(id, 40)).filter((id) => known.has(id));
    return [{
      title: text(section.title, 200),
      kind,
      text: body,
      factIds,
      visual: kind === "answer" ? normaliseVisual(section.visual, new Set(factIds)) : null,
      label: kind === "general" ? GENERAL_LABEL : null,
      help: kind === "help" ? normaliseHelp(section.help) : null,
      citations: normaliseCitations(section.citations),
    }];
  }).slice(0, 3);
  return sections.length ? sections : null;
}

/** A section as an answer of its own (its facts and visual only), so it is drawn with the same pieces. */
export function sectionAnswer(answer: AssistantAnswer, section: AssistantSection): AssistantAnswer {
  const ids = new Set(section.factIds);
  return {
    ...answer,
    answer: section.text,
    facts: answer.facts.filter((fact) => ids.has(fact.id)),
    citations: section.citations,
    kind: section.kind === "answer" ? "answer" : section.kind,
    visual: section.visual,
    help: section.help,
    general: section.kind === "general" ? { label: GENERAL_LABEL, source: "General accounting knowledge" } : null,
    sections: null,
    suggestions: [],
    capabilities: [],
    closest: [],
  };
}
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

function questions(value: unknown, limit: number): string[] {
  return (Array.isArray(value) ? value : [])
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim().slice(0, MAX_QUESTION_LENGTH))
    .slice(0, limit);
}

function normaliseTopics(value: unknown): AssistantTopic[] {
  return (Array.isArray(value) ? value : []).flatMap((item): AssistantTopic[] => {
    const topic = record(item);
    const title = text(topic?.title, 60);
    const examples = questions(topic?.examples, 5);
    if (!topic || !title || !examples.length) return [];
    return [{ id: text(topic.id, 40) || title, title, description: text(topic.description, 160), examples }];
  }).slice(0, 8);
}

function normaliseHelp(value: unknown): AssistantHelp | null {
  const help = record(value);
  const title = text(help?.title, 120);
  if (!help || !title) return null;
  return { id: text(help.id, 60), title, source: text(help.source, 60) || "AccordAI guide", href: safeHref(help.href) };
}

/** A visual is kept only when every fact it names came back, so a drawn number is always a fact's own value. */
function normaliseVisual(value: unknown, known: Set<string>): AssistantVisual | null {
  const visual = record(value);
  if (!visual || !["ranking", "trend", "table", "figure", "ratio"].includes(visual.kind as string)) return null;
  const items = (Array.isArray(visual.items) ? visual.items : []).flatMap((entry): VisualItem[] => {
    const item = record(entry);
    const factId = text(item?.factId, 40);
    if (!item || !known.has(factId)) return [];
    const sub = text(item.sub, 120);
    return [{ factId, label: text(item.label, 120) || "Figure", ...(sub ? { sub } : {}) }];
  }).slice(0, 15);
  const months = questions(visual.months, 12).filter((month) => /^\d{4}-\d{2}$/.test(month));
  const series = (Array.isArray(visual.series) ? visual.series : []).flatMap((entry) => {
    const line = record(entry);
    const ids = (Array.isArray(line?.factIds) ? line.factIds : []).map((id) => text(id, 40));
    if (!line || !ids.length || ids.length !== months.length || !ids.every((id) => known.has(id))) return [];
    return [{ name: text(line.name, 60) || "Series", factIds: ids }];
  }).slice(0, 3);
  const total = text(visual.totalFactId, 40);
  const out: AssistantVisual = { kind: visual.kind as AssistantVisual["kind"], title: text(visual.title, 120), items };
  if (known.has(total)) out.totalFactId = total;
  const columns = questions(visual.columns, 4);
  if (columns.length) out.columns = columns;
  if (series.length) { out.months = months; out.series = series; }
  const formula = text(visual.formula, 160);
  if (out.kind === "ratio" && formula) out.formula = formula;
  if (out.kind === "trend" ? !series.length : !items.length) return null;
  return out;
}

function normaliseMemory(value: unknown): AssistantMemory | null {
  const memory = record(value);
  const tool = text(memory?.tool, 40);
  const args = record(memory?.args);
  if (!memory || !/^[a-z_]{1,40}$/.test(tool) || !args) return null;
  const clean: AssistantMemory["args"] = {};
  for (const [key, item] of Object.entries(args).slice(0, 10)) {
    if (!/^[a-z_]{1,40}$/.test(key)) continue;
    if (typeof item === "string") clean[key] = item.slice(0, 120);
    else if (typeof item === "number" || typeof item === "boolean" || item === null) clean[key] = item;
  }
  return { tool, args: clean };
}

/** Answers built from text read on scans keep that text in the browser: their summary is never sent back. */
const DOCUMENT_TEXT_TOOLS = new Set(["search_document_text", "explain_document"]);
export const HISTORY_TURNS = 3;

/** The last answered turns before `beforeId`, oldest first, as the backend's `history` (question, short answer, memory). */
export function historyFor(turns: readonly Turn[], beforeId?: string): HistoryTurn[] {
  const end = beforeId ? turns.findIndex((turn) => turn.id === beforeId) : turns.length;
  return turns.slice(0, end < 0 ? turns.length : end)
    .filter((turn): turn is Turn & { answer: AssistantAnswer } => turn.state === "done" && !!turn.answer)
    .slice(-HISTORY_TURNS)
    .map((turn) => {
      const quoted = turn.answer.toolsUsed.some((tool) => DOCUMENT_TEXT_TOOLS.has(tool));
      return {
        question: turn.question.slice(0, MAX_QUESTION_LENGTH),
        answer: quoted ? "" : turn.answer.answer.replace(/\s+/g, " ").trim().slice(0, 300),
        memory: turn.answer.memory,
      };
    });
}

/**
 * One word for where the assistant stands (read-only; the mascot and the Ask button use it): busy while a question
 * is out, then how the last one ended. A rule-based answer from the books is "offline"; "not yet" counts as refused.
 */
export function assistantStatus(state: { availability: string; turns: readonly Turn[] }): AssistantStatus {
  if (state.availability !== "on") return state.availability === "off" ? "unavailable" : "idle";
  if (state.turns.some((turn) => turn.state === "pending")) return "busy";
  const last = state.turns[state.turns.length - 1];
  if (!last) return "idle";
  if (last.state === "error") return "error";
  if (!last.answer) return "idle";
  if (last.answer.refused || last.answer.kind === "unknown") return "refused";
  return last.answer.fallback ? "offline" : "answered";
}

export type AnswerSegment = { type: "text"; text: string } | { type: "fact"; fact: AssistantFact };

const FACT_MARK = /\{\{\s*(f\d+)\s*\}\}/g;

/**
 * Splits an answer at its `{{f1}}` markers. A marker that names a returned fact becomes a chip; a marker that names
 * nothing is dropped (it is never shown raw). Facts that no marker uses are returned in `loose` for a "Figures" row.
 */
export function splitAnswer(answer: string, facts: AssistantFact[]): { segments: AnswerSegment[]; loose: AssistantFact[] } {
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const used = new Set<string>();
  const segments: AnswerSegment[] = [];
  let last = 0;
  for (const match of answer.matchAll(FACT_MARK)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ type: "text", text: answer.slice(last, index) });
    const fact = byId.get(match[1]);
    if (fact) {
      segments.push({ type: "fact", fact });
      used.add(fact.id);
    }
    last = index + match[0].length;
  }
  if (last < answer.length) segments.push({ type: "text", text: answer.slice(last) });
  return { segments, loose: facts.filter((fact) => !used.has(fact.id)) };
}

const CURRENCY_UNIT = /^(RM|MYR|SGD|USD|EUR|GBP|CNY|JPY|AUD|THB|IDR|\$|€|£)$/i;

/** "4210.00" becomes "4,210.00". String work only: the digits are the server's, nothing is calculated here. */
function groupThousands(value: string): string {
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(value.trim());
  if (!match) return value;
  return `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${match[3] ?? ""}`;
}

/**
 * How a fact reads. The backend sends the unit `MYR` with a plain two-decimal string ("4210.00") → "RM 4,210.00";
 * `count`, `date` and `text` are shown as sent. Any other unit goes before a currency and after anything else
 * ("6 bills", "12%"), and is never shown twice.
 */
export function formatFactValue(fact: Pick<AssistantFact, "value" | "unit">): string {
  const unit = fact.unit?.trim();
  // "ratio" is a result the server worked out ("60.0%", "2.00 : 1"): shown exactly as sent.
  if (!unit || /^(count|date|text|ratio)$/i.test(unit)) return fact.value;
  const lower = fact.value.toLowerCase();
  if (lower.startsWith(unit.toLowerCase()) || lower.endsWith(unit.toLowerCase())) return fact.value;
  if (unit === "%") return `${fact.value}%`;
  if (CURRENCY_UNIT.test(unit)) {
    // A negative amount reads "-RM 2,200.70", the way the server words it in the text.
    const grouped = groupThousands(fact.value);
    const sign = grouped.startsWith("-") ? "-" : "";
    return `${sign}${/^MYR$/i.test(unit) ? "RM" : unit.toUpperCase()} ${sign ? grouped.slice(1) : grouped}`;
  }
  return `${fact.value} ${unit}`;
}

/**
 * A rule-based answer lists its figures as "- label: value" lines, and the same figures come back as facts (with links).
 * A list line that is exactly one fact (its label and its formatted value both appear in it) is dropped from the text,
 * because the fact is shown below it; every other line stays. Nothing is hidden: a dropped line is always shown as the fact.
 */
export function dropListedFacts(answer: string, facts: AssistantFact[]): string {
  if (!facts.length || !answer.includes("\n- ")) return answer;
  const kept = answer.split("\n").filter((line) => {
    if (!line.startsWith("- ")) return true;
    return !facts.some((fact) => line.includes(fact.label) && line.includes(formatFactValue(fact)));
  });
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** What an Enter key does in the composer: Enter sends, Shift+Enter adds a line, composing text (IME) is left alone. */
export function composerKeyAction(event: { key: string; shiftKey: boolean; isComposing?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): "send" | "newline" | "none" {
  if (event.key !== "Enter" || event.isComposing) return "none";
  if (event.shiftKey || event.altKey) return "newline";
  return "send";
}

/** The page the user is on, as the backend names it: the segment after the role prefix (`/company/reports` → `reports`). */
export function pageFromPath(pathname: string): string {
  return pathname.split("/")[2] ?? "";
}

const CONTEXT_KEYS = ["page", "documentId", "recordId", "reportType", "period"] as const;

/** Only the documented context keys leave the browser (the backend answers any other key with 422). The label stays here. */
export function wireContext(context: AssistantContext & { label?: string }): AssistantContext {
  const out: AssistantContext = {};
  for (const key of CONTEXT_KEYS) {
    const value = context[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 120);
  }
  return out;
}

export const FALLBACK_SUGGESTIONS = [
  "What needs my attention this month?",
  "Which bills are due in the next 7 days?",
  "How much cash do we have?",
  "Who are our top suppliers this year?",
];

export const FALLBACK_NOTE = "Answered without the AI model";

/** The one line every refusal leads with; the server's own reason (where to do it instead) follows it. */
export const REFUSAL_LINE = "I can't post, pay, send or calculate tax. I can answer questions about your books.";

/* ---------- Figures in the answer: pills, tables, bars and a big number ---------- */

/** Units that are figures (pills, the big number). Dates and names stay words. */
export function isFigureFact(fact: Pick<AssistantFact, "unit">): boolean {
  const unit = fact.unit?.trim() ?? "";
  return /^(count|%|percent|ratio)$/i.test(unit) || CURRENCY_UNIT.test(unit);
}

/** A fact as a pill or table figure, printed exactly as the server prints it into the text, with a safe link only. */
export function assistantFigure(fact: AssistantFact): FigureRef {
  return { id: fact.id, label: fact.label, display: formatFactValue(fact), href: safeHref(fact.href) };
}

export type AnswerPiece = { type: "text"; text: string } | { type: "fact"; fact: AssistantFact; shown: string };

/**
 * The answer as text and figure pieces. `{{f1}}` markers become their fact; in text the server already filled, each
 * figure is found where its own value was printed. A negative amount right after "fell by" or "down" drops its
 * minus sign so it never reads twice ("fell by -RM 2,200.70"); the exact signed value stays in its label.
 */
export function answerPieces(text: string, facts: AssistantFact[]): AnswerPiece[] {
  const figures = facts.filter(isFigureFact);
  const byId = new Map(facts.map((fact) => [fact.id, fact]));
  const pieces: AnswerPiece[] = [];
  let before = "";
  const pushText = (value: string) => { if (value) { pieces.push({ type: "text", text: value }); before += value; } };
  for (const segment of splitAnswer(text, facts).segments) {
    if (segment.type === "fact") {
      pieces.push({ type: "fact", fact: segment.fact, shown: figureInContext(formatFactValue(segment.fact), before) });
      continue;
    }
    for (const part of segmentFigures(segment.text, figures.map(assistantFigure))) {
      const fact = part.type === "figure" ? byId.get(part.figure.id) : undefined;
      if (fact) pieces.push({ type: "fact", fact, shown: figureInContext(part.text, before) });
      else pushText(part.text);
    }
  }
  return pieces;
}

/** One open item from a due-soon or contact-balance answer, read from the server's fact label. */
export type RecordRow = { fact: AssistantFact; party: string; number: string | null; due: string; overdue: boolean };
export type RecordTable = { rows: RecordRow[]; totals: AssistantFact[]; counts: AssistantFact[] };

// services/assistant/tools.py: "<contact> <number>, due <date>", "Overdue: <contact> <number>, due <date>" and
// contact_balance's "<contact>: <number>, due <date>".
const RECORD_LABEL = /^(Overdue: )?(.+?):? (no number|\S+), due (\d{4}-\d{2}-\d{2})$/;
const TOTAL_LABEL = /^Total of (bills|invoices) (due in the next \d+ days?|overdue)$/i;
const COUNT_LABEL = /^(Bills|Invoices) (due in the next \d+ days?|overdue)$/i;

/** A list of records as table rows, with the server's own totals (never summed here). Null when there are no rows. */
export function recordTable(facts: AssistantFact[]): RecordTable | null {
  const rows = facts.flatMap((fact): RecordRow[] => {
    if (!CURRENCY_UNIT.test(fact.unit ?? "")) return [];
    const match = RECORD_LABEL.exec(fact.label.trim());
    if (!match) return [];
    return [{ fact, party: match[2], number: match[3] === "no number" ? null : match[3], due: match[4], overdue: Boolean(match[1]) }];
  });
  if (!rows.length) return null;
  return {
    rows,
    totals: facts.filter((fact) => TOTAL_LABEL.test(fact.label.trim()) && CURRENCY_UNIT.test(fact.unit ?? "")),
    counts: facts.filter((fact) => COUNT_LABEL.test(fact.label.trim()) && /^count$/i.test(fact.unit ?? "")),
  };
}

/** "Total of bills due in the next 7 days" → "Total due in the next 7 days". */
export const totalLabel = (label: string) => label.replace(/^Total of (bills|invoices) /i, "Total ");

export type Direction = "up" | "down" | "flat";
export type Tone = "good" | "bad" | "neutral";
export type ChangeBar = {
  fact: AssistantFact;
  /** What changed, as the server named it ("Income", "Utilities"). */
  metric: string;
  before: AssistantFact | null;
  after: AssistantFact | null;
  direction: Direction;
  tone: Tone;
  /** Bar length as a share of the largest change shown (0 to 1): positioning only. */
  width: number;
};
export type ChangeChart = { bars: ChangeBar[]; from: string; to: string };

// compare_periods: "Change in <metric>, <YYYY-MM> to <YYYY-MM>", with "<Metric>, <YYYY-MM>" for each month.
const CHANGE_LABEL = /^Change in (.+), (\d{4}-\d{2}) to (\d{4}-\d{2})$/;
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Rising income or profit is good; rising expenses (or an expense account) is bad. */
export function metricTone(metric: string, direction: Direction): Tone {
  if (direction === "flat") return "neutral";
  const upIsGood = /^(income|sales|revenue|net profit|net result|cash)/i.test(metric) ? true
    : /^(expenses?|expense account|costs?)/i.test(metric) ? false : null;
  if (upIsGood === null) return "neutral";
  return (direction === "up") === upIsGood ? "good" : "bad";
}

/** Period changes as bars. The values are the server's change facts; only the bar lengths are worked out here. */
export function changeChart(facts: AssistantFact[]): ChangeChart | null {
  const found = facts.flatMap((fact) => {
    const match = CURRENCY_UNIT.test(fact.unit ?? "") ? CHANGE_LABEL.exec(fact.label.trim()) : null;
    const amount = Number(fact.value);
    return match && Number.isFinite(amount) ? [{ fact, match, amount }] : [];
  });
  if (!found.length) return null;
  const largest = Math.max(...found.map((item) => Math.abs(item.amount)));
  const [, , from, to] = found[0].match;
  const month = (name: string, period: string) => facts.find((fact) => fact.label.trim().toLowerCase() === `${name}, ${period}`.toLowerCase()) ?? null;
  return {
    from, to,
    bars: found.map(({ fact, match, amount }) => {
      const [, name, a, b] = match;
      const direction: Direction = amount > 0 ? "up" : amount < 0 ? "down" : "flat";
      const account = /^expense account (?:\S+ )?(.+)$/i.exec(name);
      return {
        fact, metric: capital(account ? account[1] : name), before: month(name, a), after: month(name, b),
        direction, tone: metricTone(name, direction), width: largest > 0 ? Math.abs(amount) / largest : 0,
      };
    }),
  };
}

export type AnswerVisual =
  | { kind: "table"; table: RecordTable }
  | { kind: "bars"; chart: ChangeChart }
  | { kind: "figure"; fact: AssistantFact }
  | null;

/* ---------- The server's visual hint, resolved against the facts ---------- */

export type RankRow = { fact: AssistantFact; label: string; sub?: string; width: number };
export type TrendMonth = { month: string; values: { name: string; fact: AssistantFact; width: number }[] };
export type ResolvedVisual =
  | { kind: "ranking"; title: string; rows: RankRow[]; total: AssistantFact | null }
  | { kind: "table"; title: string; rows: RankRow[]; total: AssistantFact | null; columns: string[] }
  | { kind: "trend"; title: string; months: TrendMonth[]; names: string[] }
  | { kind: "figure"; title: string; fact: AssistantFact }
  | { kind: "ratio"; title: string; formula: string; inputs: { fact: AssistantFact; label: string }[]; result: AssistantFact | null };

const amountOf = (fact: AssistantFact) => {
  const value = Number(fact.value);
  return Number.isFinite(value) ? Math.abs(value) : 0;
};

/**
 * The server's `visual`, with each fact id replaced by its fact. Widths are bar lengths as a share of the largest
 * value shown (0 to 1): positioning only, never printed. Null when the hint is missing or names an unknown fact.
 */
export function resolveVisual(answer: Pick<AssistantAnswer, "facts" | "visual" | "kind">): ResolvedVisual | null {
  const visual = answer.visual;
  if (!visual || answer.kind !== "answer") return null;
  const byId = new Map(answer.facts.map((fact) => [fact.id, fact]));
  const total = visual.totalFactId ? byId.get(visual.totalFactId) ?? null : null;
  if (visual.kind === "trend") {
    const series = (visual.series ?? []).map((line) => ({ name: line.name, facts: line.factIds.map((id) => byId.get(id)) }));
    if (!series.length || series.some((line) => line.facts.some((fact) => !fact))) return null;
    const largest = Math.max(0, ...series.flatMap((line) => line.facts.map((fact) => amountOf(fact as AssistantFact))));
    const months = (visual.months ?? []).map((month, index) => ({
      month,
      values: series.map((line) => {
        const fact = line.facts[index] as AssistantFact;
        return { name: line.name, fact, width: largest > 0 ? amountOf(fact) / largest : 0 };
      }),
    }));
    return { kind: "trend", title: visual.title, months, names: series.map((line) => line.name) };
  }
  const rows = visual.items.flatMap((item) => {
    const fact = byId.get(item.factId);
    return fact ? [{ fact, label: item.label, sub: item.sub }] : [];
  });
  if (!rows.length) return null;
  if (visual.kind === "figure") return { kind: "figure", title: visual.title, fact: rows[0].fact };
  if (visual.kind === "ratio") {
    const inputs = rows.filter((row) => row.fact.id !== total?.id).map((row) => ({ fact: row.fact, label: row.label }));
    return { kind: "ratio", title: visual.title, formula: visual.formula ?? "", inputs, result: total };
  }
  const largest = Math.max(0, ...rows.map((row) => amountOf(row.fact)));
  const sized = rows.map((row) => ({ ...row, width: largest > 0 ? amountOf(row.fact) / largest : 0 }));
  if (visual.kind === "table") return { kind: "table", title: visual.title, rows: sized, total, columns: visual.columns ?? [] };
  return { kind: "ranking", title: visual.title, rows: sized, total };
}

/** How an answer is best drawn: records as a table, period changes as bars, a single figure as a big number. */
export function answerVisual(answer: Pick<AssistantAnswer, "facts" | "refused">): AnswerVisual {
  if (answer.refused) return null;
  const table = recordTable(answer.facts);
  if (table) return { kind: "table", table };
  const chart = changeChart(answer.facts);
  if (chart) return { kind: "bars", chart };
  const figures = answer.facts.filter(isFigureFact);
  return figures.length === 1 ? { kind: "figure", fact: figures[0] } : null;
}

/* ---------- Full-screen chat ---------- */

/** Ctrl+Shift+F (Cmd+Shift+F on a Mac) switches between the side panel and the full-screen chat. */
export function fullScreenKey(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }): boolean {
  return Boolean((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === "f");
}

/** The deep link to the full-screen chat: any page with `#ask` (for example `/workspace/today#ask`). */
export function isAskHash(hash: string): boolean {
  return /^#ask(?:-full)?$/i.test(hash.trim());
}

/** Questions to try in the full-screen rail. Each is answered from the books, the guide or general guidance. */
export const RAIL_TOPICS: { id: string; title: string; questions: string[] }[] = [
  { id: "health", title: "Ratios and health", questions: ["What is our current ratio?", "What is our gross margin this year?", "What are our debtor days?", "What is our working capital?"] },
  { id: "next", title: "What to do next", questions: ["What should I do next?", "Who should we chase first?", "Can we close the month?", "Why did profit drop this month?"] },
  { id: "explain", title: "Accounting explained", questions: ["What is working capital?", "How do I treat a prepayment?", "What documents should I keep for an audit?", "What is MyInvois?"] },
  { id: "multi", title: "Several at once", questions: ["How much did we sell this month and which bills are due next week?", "What is our working capital and what does it mean?"] },
];
