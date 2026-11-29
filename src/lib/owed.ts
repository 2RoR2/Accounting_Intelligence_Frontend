/**
 * What customers owe the company and what the company owes (audit 29 Nov, #7): one definition on every page.
 *
 * The backend (`services/routes/reporting/owed.py`) returns the same block on `GET /api/home/summary` (`owed`), the
 * Business summary (`position.receivables` / `payables`) and Insights (`owed`). The primary figure is `total`: the
 * posted control-account balance, as on the balance sheet. Every page writes `basis` in small text under it, and
 * `note` when the open items differ. A page that shows another slice (overdue, due in the next 30 days) labels it.
 * Nothing here computes a figure.
 */

export type OwedSide = "receivables" | "payables";

export interface OwedFigure {
  /** The primary figure: posted balance of the control account at `asOf`. */
  total: string;
  /** Open invoices / bills from the ageing. */
  openItems: string;
  /** openItems − total: approved items not yet posted plus amounts on account not yet allocated. */
  unallocated: string;
  unposted?: string;
  onAccount?: string;
  overdue: string;
  overdueCount: number;
  openCount: number;
  asOf?: string;
  definition?: string;
  /** "Posted balance at 29 Nov 2026, as on the balance sheet: …" */
  basis?: string;
  /** Why the open items differ from the total, or null when they agree. */
  note?: string | null;
  /** "Open invoices past their due date at 29 Nov 2026 (ageing)." */
  overdueBasis?: string;
}

export interface OwedPosition { available: true; asOf: string; receivables: OwedFigure; payables: OwedFigure }

/** The names every page uses for the primary figures and their slices. */
export const OWED_LABELS: Record<OwedSide, { total: string; overdue: string; short: string }> = {
  receivables: { total: "Customers owe", overdue: "Overdue invoices", short: "Owed to the company" },
  payables: { total: "We owe suppliers", overdue: "Overdue bills", short: "Owed by the company" },
};

/** The small print under a primary figure: its basis, then the reconciliation to the open items when they differ. */
export function owedBasisLines(figure: { basis?: string | null; note?: string | null } | null | undefined): string[] {
  if (!figure) return [];
  return [figure.basis, figure.note].filter((line): line is string => typeof line === "string" && line.trim() !== "");
}

/** The small print under an overdue figure. */
export function overdueBasisLine(figure: { overdueBasis?: string | null } | null | undefined, side: OwedSide) {
  return figure?.overdueBasis || `Open ${side === "receivables" ? "invoices" : "bills"} past their due date (ageing).`;
}

/** True when the block is the shared figure (an older backend sends no `owed`). */
export function isOwedPosition(value: unknown): value is OwedPosition {
  const block = value as Partial<OwedPosition> | null | undefined;
  return !!block && block.available === true && typeof block.receivables?.total === "string" && typeof block.payables?.total === "string";
}
