/**
 * FE-14: the answer of `GET /api/close/{period}/books-balance` (backend docs/specs/LED-02.md) and the rules that need
 * no browser. The backend does the sums; this only reads them, and never calls the books balanced from a check that is
 * missing, unknown or without both figures.
 */
import { list, money, record, shortDate, text } from "./close-contract";

export type BooksState = "balances" | "differs" | "cannot";

export interface BooksFigure { label: string; amount: string | null }
export interface BooksComparison { state: BooksState; reason: string; hint: string; figures: BooksFigure[] }
export interface BooksLine extends BooksComparison { label: string }
export interface BooksCheck extends BooksComparison {
  key: string; title: string; difference: string | null; note: string; lines: BooksLine[];
}
export interface BooksMonth { startsOn: string; endsOn: string }
export interface BooksLink { label: string; href: string; beside?: string }

export const STATE_WORD: Record<BooksState, string> = { balances: "Balances", differs: "Differs", cannot: "Cannot be checked yet" };

/** The five checks of LED-02, with the short name the closed line uses. */
const CHECKS: Record<string, { title: string; short: string }> = {
  "debits-equal-credits": { title: "Debits equal credits", short: "debits and credits" },
  "payables-control": { title: "Payables account equals the open supplier bills", short: "payables" },
  "receivables-control": { title: "Receivables account equals the open customer invoices", short: "receivables" },
  "bank-balance": { title: "Bank account in the ledger equals the statement", short: "bank" },
  "opening-continuity": { title: "The period opens where the last one closed", short: "opening balance" },
};

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** A figure as sent, or null. Never 0 for one that is missing. */
function amount(raw: unknown): string | null {
  const value = typeof raw === "number" && Number.isFinite(raw) ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  return DECIMAL.test(value) ? value : null;
}

/** "10.50", "10.5" and 10.5 are one amount; compared as text, so no figure is rounded on the way. */
const plain = (value: string) => (value.includes(".") ? value.replace(/\.?0+$/, "") : value).replace(/^-0$/, "0");

function comparison(raw: unknown): BooksComparison {
  const item = record(raw);
  const figures = [0, 1].map((side): BooksFigure => {
    const figure = record(list(item.figures)[side]);
    return { label: text(figure.label), amount: amount(figure.amount) };
  });
  const said = text(item.state);
  const [left, right] = figures.map((figure) => figure.amount);
  const agree = left !== null && right !== null && plain(left) === plain(right);
  const state: BooksState = said === "differs" ? "differs" : said === "balances" && agree ? "balances" : "cannot";
  const reason = state === "cannot" ? text(item.reason) || "The answer does not hold both figures for this check." : "";
  return {
    state, reason, hint: text(item.hint),
    figures: state === "cannot" ? figures.map((figure) => ({ ...figure, amount: null })) : figures,
  };
}

function check(key: string, raw: unknown): BooksCheck {
  const item = record(raw);
  const base = comparison(item);
  const lines = list(item.lines).map((entry): BooksLine => ({ ...comparison(entry), label: text(record(entry).label) }));
  // A check is no better than its lines: one that differs or cannot be checked keeps it from balancing.
  const worst: BooksState = lines.some((line) => line.state === "differs") ? "differs"
    : lines.some((line) => line.state === "cannot") ? "cannot" : "balances";
  const state = base.state === "balances" ? worst : base.state;
  const reason = base.reason || (state === "cannot" ? [...new Set(lines.map((line) => line.reason).filter(Boolean))].join(" ") : "");
  return {
    ...base, state, reason, key, title: text(item.title) || CHECKS[key]?.title || key,
    figures: state === "cannot" ? base.figures.map((figure) => ({ ...figure, amount: null })) : base.figures,
    difference: state === "differs" ? amount(item.difference) : null, note: text(item.note), lines,
  };
}

/** The checks in the backend's order; one of the five that is not in the answer is added as unchecked. Empty: no answer. */
export function normaliseBooks(raw: unknown): BooksCheck[] {
  const sent = list(record(raw).checks).map((entry) => check(text(record(entry).key), entry)).filter((item) => item.key);
  if (!sent.length) return [];
  const missing = Object.keys(CHECKS).filter((key) => !sent.some((item) => item.key === key));
  return [...sent, ...missing.map((key) => check(key, { reason: "This check was not in the answer." }))];
}

export interface BooksSummary { state: BooksState; title: string; detail: string }

/** The closed line: "differs" first, then "cannot be checked yet", and "balances" only when every check does. */
export function summariseBooks(checks: BooksCheck[], month: string): BooksSummary {
  const of = (state: BooksState) => checks.filter((item) => item.state === state);
  const differs = of("differs"), cannot = of("cannot"), agree = of("balances").length;
  const line = (...parts: string[]) => parts.filter(Boolean).join(" · ");
  const short = (item: BooksCheck) => CHECKS[item.key]?.short ?? item.title;
  if (differs.length) {
    const one = differs.length === 1 ? differs[0] : null;
    const title = one?.difference ? `Books differ by ${money(one.difference)}` : `Books differ: ${differs.length} of ${checks.length} checks`;
    const rest = cannot.length
      ? `${agree} ${agree === 1 ? "agrees" : "agree"}, ${cannot.length} cannot be checked yet`
      : agree ? `the other ${agree === 1 ? "check agrees" : `${agree} checks agree`}` : "";
    return { state: "differs", title, detail: line(month, one ? short(one) : "", rest) };
  }
  if (cannot.length || !checks.length) {
    const first = cannot[0];
    const more = cannot.length - 1;
    const why = first
      ? `${agree} of ${checks.length} agree. ${short(first).replace(/^./, (letter) => letter.toUpperCase())}: ${first.reason}`
        + (more > 0 ? ` And ${more} more ${more === 1 ? "reason" : "reasons"}.` : "")
      : "No checks came back.";
    return { state: "cannot", title: "Books cannot be checked yet", detail: line(month, why) };
  }
  return { state: "balances", title: "Books balance", detail: line(month, `all ${checks.length} checks agree`) };
}

/**
 * Where each check's entries are listed. The general ledger, the ageing reports and the reconciliation read the month
 * from the address. The trial balance does not, so the month's end is named beside its link instead.
 */
export function booksLinks(key: string, prefix: string, month: BooksMonth): BooksLink[] {
  const report = (view: string) => `/${prefix}/reports?view=${view}`;
  const ledger: BooksLink = { label: "General ledger", href: `${report("general-ledger")}&fromDate=${month.startsOn}&toDate=${month.endsOn}` };
  const reconciliation = `/${prefix}/reconciliation`;
  switch (key) {
    case "debits-equal-credits":
      return [{ label: "Trial balance", href: report("trial-balance"), beside: `opens on its own date; this check is at ${shortDate(month.endsOn)}` }];
    case "payables-control":
      return [ledger, { label: "Open bills", href: `${report("payables-ageing")}&asOf=${month.endsOn}` }];
    case "receivables-control":
      return [ledger, { label: "Open invoices", href: `${report("receivables-ageing")}&asOf=${month.endsOn}` }];
    case "bank-balance":
      return [{ label: "Reconciliation", href: `${reconciliation}?period=${month.endsOn.slice(0, 7)}` }];
    case "opening-continuity":
      return [{ label: "Reconciliation", href: reconciliation }];
    default:
      return [];
  }
}
