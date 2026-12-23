/**
 * FE-13: the figures stored in an evidence pack and the entries behind them
 * (GET /api/agents/evidence-packs/{id}/figures). Amounts stay the decimal strings the server sent; nothing is added up here.
 */
import { ApiError } from "@/lib/api/client";

export type EntryType = "statementLine" | "bookEntry";
export interface PackFigure {
  key: string; label: string; amount: string | null; start: { label: string; amount: string } | null;
  entryType: EntryType | null; entryCount: number; sumOf: { key: string; sign: number }[];
}
/** `id` is null when the pack cannot name the document; `note` says why, and nothing is linked. */
export interface EntryDocument { id: string | null; code: string; fileName: string | null; note: string | null }
export interface PackEntry {
  type: EntryType; id: string; date: string; description: string | null; reference: string | null; amount: string;
  why: string; exception: boolean; documents: EntryDocument[]; documentNote: string | null;
}
export interface PackFigures {
  figures: PackFigure[];
  entries: { figure: string; total: number; limit: number; offset: number; items: PackEntry[] } | null;
}

const record = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : {});
const list = (value: unknown) => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const optional = (value: unknown) => text(value) || null;
const num = (value: unknown) => (typeof value === "number" ? value : 0);
const entryType = (value: unknown): EntryType | null => (value === "statementLine" || value === "bookEntry" ? value : null);

function figure(raw: unknown): PackFigure {
  const item = record(raw), start = record(item.start);
  return { key: text(item.key), label: text(item.label), amount: optional(item.amount),
    start: item.start ? { label: text(start.label), amount: text(start.amount) } : null,
    entryType: entryType(item.entryType), entryCount: num(item.entryCount),
    sumOf: list(item.sumOf).map((part) => ({ key: text(record(part).key), sign: num(record(part).sign) })) };
}

function entry(raw: unknown): PackEntry {
  const item = record(raw);
  return { type: entryType(item.type) ?? "bookEntry", id: text(item.id), date: text(item.date), description: optional(item.description),
    reference: optional(item.reference), amount: text(item.amount), why: text(item.why), exception: item.exception === true,
    documents: list(item.documents).map((raw) => {
      const doc = record(raw);
      return { id: optional(doc.id), code: text(doc.code), fileName: optional(doc.fileName), note: optional(doc.note) };
    }),
    documentNote: optional(item.documentNote) };
}

export function normaliseFigures(raw: unknown): PackFigures {
  const item = record(raw), entries = record(item.entries);
  return { figures: list(item.figures).map(figure),
    entries: item.entries ? { figure: text(entries.figure), total: num(entries.total), limit: num(entries.limit) || 100,
      offset: num(entries.offset), items: list(entries.items).map(entry) } : null };
}

/** Something makes this figure that can be shown: its entries, or the balance it starts from. */
export const canOpen = (item: PackFigure) => item.entryType !== null && (item.entryCount > 0 || item.start !== null);

/** What a figure made of other figures says about itself; "" for one that is not. */
export function sumText(item: PackFigure, all: PackFigure[]): string {
  return item.sumOf.map((part, index) => {
    const label = all.find((other) => other.key === part.key)?.label ?? part.key;
    return index ? `${part.sign < 0 ? "minus" : "plus"} ${label}` : label;
  }).join(", ");
}

/** The words for a box that cannot show the figures. A plain 404 is a server that does not have the route yet. */
export function figuresFailure(failure: unknown): string {
  if (failure instanceof ApiError && failure.status === 404 && !failure.details?.code) return "This server cannot list a pack's figures yet.";
  return failure instanceof Error && failure.message ? failure.message : "The figures could not be read.";
}
