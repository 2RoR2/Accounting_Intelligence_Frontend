/**
 * Pure logic for the report catalog and the report pack pages: the catalog groups, the default period of each
 * report, the Ask panel context for "Explain this report", and chart geometry. No figure is computed here: the
 * charts only scale the server's amounts.
 */
import type { PackQuery, PackReportKey } from "@/lib/api/report-pack";

export type CatalogGroupKey = "statements" | "sales" | "purchases" | "cash" | "tax" | "month-end";

/** Where a catalog card opens: a report pack page (`view=<key>`), an existing tab, or another Reports view. */
export type CatalogEntry = {
  key: string;
  title: string;
  description: string;
  group: CatalogGroupKey;
  /** The query string under Reports (without the leading "?"). */
  query: string;
  isNew?: boolean;
};

export const CATALOG_GROUPS: Array<{ key: CatalogGroupKey; title: string; description: string }> = [
  { key: "statements", title: "Financial statements", description: "Where the business stands and how it performed." },
  { key: "sales", title: "Sales", description: "Who buys, how much and what is still owed." },
  { key: "purchases", title: "Purchases", description: "Who the business pays and where the money goes." },
  { key: "cash", title: "Cash and bank", description: "Money in, money out and the bank statement." },
  { key: "tax", title: "Tax recorded", description: "Recorded tax only, never calculated." },
  { key: "month-end", title: "Month-end", description: "Close the month and share the pack." },
];

export const PACK_REPORTS: Record<PackReportKey, { title: string; group: CatalogGroupKey; description: string }> = {
  "trial-balance": { title: "Trial balance", group: "statements", description: "Every account's debit or credit balance, with debits checked against credits." },
  "comparative-profit-and-loss": { title: "Comparative profit and loss", group: "statements", description: "This period against the period before and the same period last year." },
  "sales-by-customer": { title: "Sales by customer", group: "sales", description: "Sales per customer with share of total and change on the period before." },
  "purchases-by-supplier": { title: "Purchases by supplier", group: "purchases", description: "Purchases and expenses per supplier, with change on the period before." },
  "expenses-by-month": { title: "Expenses by account (12 months)", group: "purchases", description: "A twelve-month grid of every expense account, tied to the profit and loss." },
  "cash-flow": { title: "Cash flow summary", group: "cash", description: "Receipts and payments through cash and bank, tied to the balance sheet." },
  "bank-reconciliation": { title: "Bank reconciliation", group: "cash", description: "Statement balance against book balance, with every unmatched item listed." },
};

export const PACK_KEYS = Object.keys(PACK_REPORTS) as PackReportKey[];

export function isPackReport(value: string | null): value is PackReportKey {
  return value !== null && Object.prototype.hasOwnProperty.call(PACK_REPORTS, value);
}

const packEntry = (key: PackReportKey): CatalogEntry => ({ key, ...PACK_REPORTS[key], query: `view=${key}`, isNew: true });
const tabEntry = (key: string, title: string, group: CatalogGroupKey, description: string): CatalogEntry => (
  { key, title, group, description, query: `tab=${key}` });

/** Every report the Reports area offers, grouped as accountants look for them. */
export const CATALOG: CatalogEntry[] = [
  { key: "business-summary", title: "Business summary", group: "statements", description: "One page for the owner: sales, profit, cash and what is owed.", query: "view=business-summary" },
  tabEntry("profit-and-loss", "Profit and loss", "statements", "Income and expenses for any dates."),
  tabEntry("balance-sheet", "Balance sheet", "statements", "Assets, liabilities and equity on a date."),
  packEntry("comparative-profit-and-loss"),
  packEntry("trial-balance"),
  tabEntry("general-ledger", "General ledger", "statements", "Every posted entry by account, with running balances."),
  packEntry("sales-by-customer"),
  tabEntry("receivables-ageing", "Receivables ageing", "sales", "Open invoices by how long they are overdue."),
  tabEntry("statement-of-account", "Statement of account", "sales", "One customer's or supplier's transactions and balance."),
  packEntry("purchases-by-supplier"),
  packEntry("expenses-by-month"),
  tabEntry("payables-ageing", "Payables ageing", "purchases", "Open bills by how long they are overdue."),
  packEntry("cash-flow"),
  packEntry("bank-reconciliation"),
  tabEntry("tax-summary", "Tax summary (recorded)", "tax", "Output and input tax as recorded on posted documents."),
  { key: "month-pack", title: "Monthly Accounting Pack", group: "month-end", description: "Every statement for one period in one Excel workbook.", query: "view=month-pack" },
];

export function catalogGroups(entries: CatalogEntry[] = CATALOG) {
  return CATALOG_GROUPS.map((group) => ({ ...group, entries: entries.filter((entry) => entry.group === group.key) }))
    .filter((group) => group.entries.length > 0);
}

/* ---------- periods ---------- */

export function monthEnd(month: string) {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

/** The default query: this month to date for ranges, today for as-of reports, this month for the twelve-month grid. */
export function defaultPackQuery(report: PackReportKey, today: string): PackQuery {
  const month = today.slice(0, 7);
  switch (report) {
    case "trial-balance":
    case "bank-reconciliation": return { report, asOf: today };
    case "expenses-by-month": return { report, toMonth: month };
    default: return { report, fromDate: `${month}-01`, toDate: today };
  }
}

export function previousMonth(month: string) {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, number - 2, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** A whole calendar month as a range (the month shortcut); the current month stops at today. */
export function monthRange(month: string, today: string) {
  const end = monthEnd(month);
  return { fromDate: `${month}-01`, toDate: end > today && today.startsWith(month) ? today : end };
}

/** A query the backend will accept: valid dates, a range that does not run backwards. */
export function queryIsValid(query: PackQuery) {
  const date = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  if ("asOf" in query) return date.test(query.asOf);
  if ("toMonth" in query) return /^\d{4}-(0[1-9]|1[0-2])$/.test(query.toMonth);
  return date.test(query.fromDate) && date.test(query.toDate) && query.fromDate <= query.toDate;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthName(month: string) {
  const [year, number] = month.split("-").map(Number);
  return `${MONTHS[number - 1]} ${year}`;
}

export function shortMonthName(month: string) {
  const [year, number] = month.split("-").map(Number);
  return `${MONTHS[number - 1].slice(0, 3)} ${String(year).slice(2)}`;
}

/** The human period of a query, as the panel and the Ask context show it. */
export function periodText(query: PackQuery) {
  if ("asOf" in query) return `as of ${query.asOf}`;
  if ("toMonth" in query) return `12 months to ${monthName(query.toMonth)}`;
  const month = query.fromDate.slice(0, 7);
  const whole = query.fromDate === `${month}-01` && query.toDate === monthEnd(month);
  return whole ? monthName(month) : `${query.fromDate} to ${query.toDate}`;
}

/**
 * The Ask API accepts only these report types today (`POST /api/assistant/ask` answers 422 for any other), so each
 * new report pins the nearest one the assistant knows; the label still names the exact report. When the assistant
 * learns the new keys, send `query.report` instead.
 */
export const ASK_REPORT_TYPE: Record<PackReportKey, "profit-and-loss" | "balance-sheet" | "ageing" | "business-summary"> = {
  "trial-balance": "balance-sheet",
  "comparative-profit-and-loss": "profit-and-loss",
  "expenses-by-month": "profit-and-loss",
  "sales-by-customer": "business-summary",
  "purchases-by-supplier": "business-summary",
  "cash-flow": "business-summary",
  "bank-reconciliation": "business-summary",
};

/**
 * The Ask panel context that pins a question to this report: `page` "reports", the nearest report type the assistant
 * accepts, and the month the report ends in as `period` (YYYY-MM, which the assistant's month tools read).
 */
export function askContext(query: PackQuery) {
  const end = "asOf" in query ? query.asOf : "toMonth" in query ? query.toMonth : query.toDate;
  return {
    page: "reports",
    reportType: ASK_REPORT_TYPE[query.report],
    period: end.slice(0, 7),
    label: `${PACK_REPORTS[query.report].title}, ${periodText(query)}`,
  };
}

/* ---------- charts ---------- */

/** Bar lengths as fractions of the largest absolute amount (0..1); a zero largest gives all zeros. */
export function barFractions(amounts: string[]) {
  const values = amounts.map((amount) => Math.abs(Number(amount)) || 0);
  const largest = Math.max(0, ...values);
  return values.map((value) => (largest === 0 ? 0 : value / largest));
}

/** Points of a line chart in a width x height box (top-left origin), scaled to include zero. */
export function linePoints(amounts: string[], width: number, height: number, pad = 4) {
  const values = amounts.map((amount) => Number(amount) || 0);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values.map((value, index) => ({
    x: Math.round((pad + step * index) * 10) / 10,
    y: Math.round((pad + (height - pad * 2) * (1 - (value - min) / span)) * 10) / 10,
  }));
}

export function percentText(value: number | null) {
  return value === null ? "–" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export function shareText(value: number | null) {
  return value === null ? "–" : `${value.toFixed(1)}%`;
}

/** The labels of the checks that did not pass. */
export function failedChecks(checks: Array<{ passed: boolean; label: string }>) {
  return checks.filter((check) => !check.passed).map((check) => check.label);
}
