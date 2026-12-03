/**
 * Pure logic for the report catalog and the report pages: the catalog groups, the default period of each report, the
 * Ask panel context for "Explain this report", favourites, and chart geometry. No figure is computed here: the charts
 * only scale the server's amounts.
 */
import type { ListQuery, ListReportKey } from "@/lib/api/list-reports";
import type { PackQuery, PackReportKey } from "@/lib/api/report-pack";

export type CatalogGroupKey = "financial" | "ageing" | "sales" | "purchases" | "cash" | "tax" | "month-end";

/**
 * Where a catalog card opens: a report page (`view=<key>`), an existing tab (`tab=<key>`), another Reports view, or
 * another page of the same area (`page`, used for Insights).
 */
export type CatalogEntry = {
  key: string;
  title: string;
  description: string;
  group: CatalogGroupKey;
  /** The query string under Reports (without the leading "?"). */
  query: string;
  page?: string;
  isNew?: boolean;
  /** Shown only when the AI features are on (AI_ASSIST). */
  needsAi?: boolean;
};

/** Grouped as Bukku groups them (financial, ageing, sales, purchases), plus AccordAI's own groups. */
export const CATALOG_GROUPS: Array<{ key: CatalogGroupKey; title: string; description: string }> = [
  { key: "financial", title: "Financial reports", description: "Where the business stands, how it performed and where cash went." },
  { key: "ageing", title: "Ageing reports", description: "What customers owe and what is owed to suppliers, by age." },
  { key: "sales", title: "Sales reports", description: "Invoices, credit notes, receipts and orders by customer." },
  { key: "purchases", title: "Purchase reports", description: "Bills, credit notes, payments and spending by supplier." },
  { key: "cash", title: "Cash and bank", description: "The bank statement against the books." },
  { key: "tax", title: "Tax (recorded only)", description: "Tax as recorded on documents, never calculated." },
  { key: "month-end", title: "Month-end", description: "Close the month and share the pack." },
];

export const PACK_REPORTS: Record<PackReportKey, { title: string; group: CatalogGroupKey; description: string }> = {
  "trial-balance": { title: "Trial balance", group: "financial", description: "Every account's debit or credit balance, with debits checked against credits." },
  "comparative-profit-and-loss": { title: "Comparative profit and loss", group: "financial", description: "This period against the period before and the same period last year." },
  "sales-by-customer": { title: "Sales by customer", group: "sales", description: "Sales per customer with share of total and change on the period before." },
  "purchases-by-supplier": { title: "Purchases by supplier", group: "purchases", description: "Purchases and expenses per supplier, with change on the period before." },
  "expenses-by-month": { title: "Expenses by account (12 months)", group: "purchases", description: "A twelve-month grid of every expense account, tied to the profit and loss." },
  "cash-flow": { title: "Cash flow summary", group: "financial", description: "Receipts and payments through cash and bank, tied to the balance sheet." },
  "bank-reconciliation": { title: "Bank reconciliation", group: "cash", description: "Statement balance against book balance, with every unmatched item listed." },
};

export const PACK_KEYS = Object.keys(PACK_REPORTS) as PackReportKey[];

export function isPackReport(value: string | null): value is PackReportKey {
  return value !== null && Object.prototype.hasOwnProperty.call(PACK_REPORTS, value);
}

type ListMeta = { title: string; group: CatalogGroupKey; description: string; period: "range" | "asOf" };

/** List-style reports: `period` says whether they run for a date range or as of one date. */
export const LIST_REPORTS: Record<ListReportKey, ListMeta> = {
  "aged-receivables-summary": { title: "Aged receivables summary", group: "ageing", period: "asOf", description: "What each customer owes, split by how long it is overdue." },
  "aged-receivables-detail": { title: "Aged receivables detail", group: "ageing", period: "asOf", description: "Every open invoice under its customer, with days overdue." },
  "aged-payables-summary": { title: "Aged payables summary", group: "ageing", period: "asOf", description: "What is owed to each supplier, split by how long it is overdue." },
  "aged-payables-detail": { title: "Aged payables detail", group: "ageing", period: "asOf", description: "Every open bill under its supplier, with days overdue." },
  "invoice-summary": { title: "Invoice summary", group: "sales", period: "range", description: "Every invoice in the period with recorded tax, total and what is still open." },
  "sales-credit-note-summary": { title: "Sales credit note summary", group: "sales", period: "range", description: "Credit notes issued to customers in the period." },
  "sales-payment-summary": { title: "Sales payment summary", group: "sales", period: "range", description: "Receipts from customers and what each was applied to." },
  "sales-orders-by-customer": { title: "Sales orders by customer", group: "sales", period: "range", description: "Sales orders in the period, grouped by customer with subtotals." },
  "delivery-orders-by-customer": { title: "Delivery orders by customer", group: "sales", period: "range", description: "Delivery orders in the period, grouped by customer with subtotals." },
  "bill-summary": { title: "Bill summary", group: "purchases", period: "range", description: "Every supplier bill in the period, typed or scanned, with what is still open." },
  "purchase-credit-note-summary": { title: "Purchase credit note summary", group: "purchases", period: "range", description: "Credit notes received from suppliers in the period." },
  "purchase-payment-summary": { title: "Purchase payment summary", group: "purchases", period: "range", description: "Payments to suppliers and what each was applied to." },
};

export const LIST_KEYS = Object.keys(LIST_REPORTS) as ListReportKey[];

export function isListReport(value: string | null): value is ListReportKey {
  return value !== null && Object.prototype.hasOwnProperty.call(LIST_REPORTS, value);
}

const packEntry = (key: PackReportKey): CatalogEntry => ({ key, ...PACK_REPORTS[key], query: `view=${key}`, isNew: true });
const listEntry = (key: ListReportKey): CatalogEntry => {
  const { title, group, description } = LIST_REPORTS[key];
  return { key, title, group, description, query: `view=${key}`, isNew: true };
};
/**
 * The core reports that were the tabs of the old "Financial reports" page (audit 29 Nov, R2). Each is now its own
 * catalog page (`?view=<key>`) like the newer reports; the old `?tab=<key>` and bare `/reports` URLs redirect.
 */
export const CORE_REPORTS = {
  "profit-and-loss": { title: "Profit and loss", period: "range" },
  "balance-sheet": { title: "Balance sheet", period: "asOf" },
  "general-ledger": { title: "General ledger", period: "range" },
  "receivables-ageing": { title: "Receivables ageing", period: "asOf" },
  "payables-ageing": { title: "Payables ageing", period: "asOf" },
  "tax-summary": { title: "Tax summary (recorded)", period: "range" },
  "statement-of-account": { title: "Statement of account", period: "none" },
} as const;
export type CoreReportKey = keyof typeof CORE_REPORTS;

export function isCoreReport(value: string | null): value is CoreReportKey {
  return value !== null && Object.prototype.hasOwnProperty.call(CORE_REPORTS, value);
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Where an old Reports URL now goes, as the query string to replace it with, or null when it is already current.
 * `?tab=<core report>` → `?view=<core report>` (keeping valid dates), any other URL without `view` → the catalog.
 */
export function legacyReportsQuery(search: URLSearchParams | string): string | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  if (params.get("view")) return null;
  const tab = params.get("tab");
  if (!isCoreReport(tab)) return "view=catalog";
  const next = new URLSearchParams({ view: tab });
  for (const key of ["asOf", "fromDate", "toDate", "contactId"]) {
    const value = params.get(key);
    if (value && (key === "contactId" || ISO_DAY.test(value))) next.set(key, value);
  }
  return next.toString();
}

/** The dates a core report page opens with, from its URL (`asOf`, or `fromDate` and `toDate`); null to use its default. */
export function coreReportDates(report: CoreReportKey, search: URLSearchParams | string):
  { asOf: string } | { fromDate: string; toDate: string } | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const asOf = params.get("asOf"), fromDate = params.get("fromDate"), toDate = params.get("toDate");
  if (CORE_REPORTS[report].period === "asOf") return asOf && ISO_DAY.test(asOf) ? { asOf } : null;
  if (CORE_REPORTS[report].period === "range" && fromDate && toDate && ISO_DAY.test(fromDate) && ISO_DAY.test(toDate) && fromDate <= toDate) {
    return { fromDate, toDate };
  }
  return null;
}

const tabEntry = (key: CoreReportKey, title: string, group: CatalogGroupKey, description: string): CatalogEntry => (
  { key, title, group, description, query: `view=${key}` });

/** Every report the Reports area offers, grouped as accountants look for them. */
export const CATALOG: CatalogEntry[] = [
  { key: "business-summary", title: "Business summary", group: "financial", description: "One page for the owner: sales, profit, cash and what is owed.", query: "view=business-summary" },
  tabEntry("balance-sheet", "Balance sheet", "financial", "Assets, liabilities and equity on a date."),
  tabEntry("profit-and-loss", "Profit and loss", "financial", "Income and expenses for any dates."),
  packEntry("comparative-profit-and-loss"),
  packEntry("cash-flow"),
  packEntry("trial-balance"),
  tabEntry("general-ledger", "General ledger", "financial", "Every posted entry by account, with running balances."),
  tabEntry("receivables-ageing", "Receivables ageing", "ageing", "Every open invoice on a date, in age buckets, with its source."),
  tabEntry("payables-ageing", "Payables ageing", "ageing", "Every open bill on a date, in age buckets, with its source."),
  listEntry("aged-receivables-summary"),
  listEntry("aged-receivables-detail"),
  listEntry("aged-payables-summary"),
  listEntry("aged-payables-detail"),
  packEntry("sales-by-customer"),
  listEntry("invoice-summary"),
  listEntry("sales-credit-note-summary"),
  listEntry("sales-payment-summary"),
  listEntry("sales-orders-by-customer"),
  listEntry("delivery-orders-by-customer"),
  tabEntry("statement-of-account", "Statement of account", "sales", "One customer's or supplier's transactions and balance."),
  packEntry("purchases-by-supplier"),
  listEntry("bill-summary"),
  listEntry("purchase-credit-note-summary"),
  listEntry("purchase-payment-summary"),
  packEntry("expenses-by-month"),
  packEntry("bank-reconciliation"),
  tabEntry("tax-summary", "Tax summary (recorded)", "tax", "Output and input tax as recorded on posted documents."),
  { key: "month-pack", title: "Monthly Accounting Pack", group: "month-end", description: "Every statement for one period in one Excel workbook.", query: "view=month-pack" },
  { key: "insights", title: "Insights", group: "month-end", description: "Cash forecast, spend, trend and the month-end commentary.", query: "", page: "insights", needsAi: true },
];

/** The catalog for this user: Insights only when the AI features are on. */
export function catalogFor(aiOn: boolean, entries: CatalogEntry[] = CATALOG) {
  return entries.filter((entry) => aiOn || !entry.needsAi);
}

export function catalogGroups(entries: CatalogEntry[] = CATALOG) {
  return CATALOG_GROUPS.map((group) => ({ ...group, entries: entries.filter((entry) => entry.group === group.key) }))
    .filter((group) => group.entries.length > 0);
}

/** A card's link: `<area>/reports?view=…` for a report, `<area>/insights` for another page of the area. */
export function catalogHref(entry: CatalogEntry, reportsPath: string) {
  if (entry.page) return `${reportsPath.replace(/\/reports\/?$/, "")}/${entry.page}`;
  return `${reportsPath}?${entry.query}`;
}

/* ---------- favourites (kept in this browser) ---------- */

export const FAVOURITES_KEY = "accordai.report-favourites.v1";

/** Stored favourites, keeping only catalog keys; anything unreadable is no favourites. */
export function parseFavourites(raw: string | null): string[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    const known = new Set(CATALOG.map((entry) => entry.key));
    return Array.isArray(value) ? [...new Set(value.filter((key): key is string => typeof key === "string" && known.has(key)))] : [];
  } catch {
    return [];
  }
}

export function toggleFavourite(favourites: string[], key: string) {
  return favourites.includes(key) ? favourites.filter((item) => item !== key) : [...favourites, key];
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

/** A list report's default: today for ageing, this month to date otherwise. */
export function defaultListQuery(report: ListReportKey, today: string): ListQuery {
  return LIST_REPORTS[report].period === "asOf" ? { report, asOf: today } : { report, fromDate: `${today.slice(0, 7)}-01`, toDate: today };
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

const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** A query the backend will accept: valid dates, a range that does not run backwards. */
export function queryIsValid(query: PackQuery | ListQuery) {
  if ("asOf" in query) return DATE.test(query.asOf);
  if ("toMonth" in query) return /^\d{4}-(0[1-9]|1[0-2])$/.test(query.toMonth);
  return DATE.test(query.fromDate) && DATE.test(query.toDate) && query.fromDate <= query.toDate;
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
export function periodText(query: PackQuery | ListQuery) {
  if ("asOf" in query) return `as of ${query.asOf}`;
  if ("toMonth" in query) return `12 months to ${monthName(query.toMonth)}`;
  const month = query.fromDate.slice(0, 7);
  const whole = query.fromDate === `${month}-01` && query.toDate === monthEnd(month);
  return whole ? monthName(month) : `${query.fromDate} to ${query.toDate}`;
}

type AskReportType = "profit-and-loss" | "balance-sheet" | "ageing" | "business-summary";

/**
 * The Ask API accepts only these report types today (`POST /api/assistant/ask` answers 422 for any other), so each
 * new report pins the nearest one the assistant knows; the label still names the exact report. When the assistant
 * learns the new keys, send the report key instead.
 */
export const ASK_REPORT_TYPE: Record<PackReportKey | ListReportKey, AskReportType> = {
  "trial-balance": "balance-sheet",
  "comparative-profit-and-loss": "profit-and-loss",
  "expenses-by-month": "profit-and-loss",
  "sales-by-customer": "business-summary",
  "purchases-by-supplier": "business-summary",
  "cash-flow": "business-summary",
  "bank-reconciliation": "business-summary",
  "aged-receivables-summary": "ageing",
  "aged-receivables-detail": "ageing",
  "aged-payables-summary": "ageing",
  "aged-payables-detail": "ageing",
  "invoice-summary": "business-summary",
  "sales-credit-note-summary": "business-summary",
  "sales-payment-summary": "business-summary",
  "sales-orders-by-customer": "business-summary",
  "delivery-orders-by-customer": "business-summary",
  "bill-summary": "business-summary",
  "purchase-credit-note-summary": "business-summary",
  "purchase-payment-summary": "business-summary",
};

/**
 * The Ask panel context that pins a question to this report: `page` "reports", the nearest report type the assistant
 * accepts, and the month the report ends in as `period` (YYYY-MM, which the assistant's month tools read).
 */
export function askContext(query: PackQuery | ListQuery) {
  const end = "asOf" in query ? query.asOf : "toMonth" in query ? query.toMonth : query.toDate;
  const title = isPackReport(query.report) ? PACK_REPORTS[query.report].title : LIST_REPORTS[query.report].title;
  return {
    page: "reports",
    reportType: ASK_REPORT_TYPE[query.report],
    period: end.slice(0, 7),
    label: `${title}, ${periodText(query)}`,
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

/**
 * The period the Monthly Accounting Pack starts on: the latest one that has ended (the month being closed), else the
 * latest. Audit 2026-11-29: the page opened on "Select a period" with Download greyed out.
 */
export function defaultPackPeriod(periods: readonly { periodCode: string; endsOn: string }[], today: string): string {
  const latestFirst = [...periods].sort((a, b) => b.periodCode.localeCompare(a.periodCode));
  return (latestFirst.find((period) => period.endsOn < today) ?? latestFirst[0])?.periodCode ?? "";
}
