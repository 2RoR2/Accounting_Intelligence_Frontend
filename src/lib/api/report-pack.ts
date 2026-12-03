/**
 * The report pack contract (backend `GET /api/reports/financial/<report>`): trial balance, sales by customer,
 * purchases by supplier, expenses by month, comparative profit and loss, cash flow and bank reconciliation.
 * Every amount is a string formatted by the server from posted books; the browser never adds figures up.
 * Each report carries `checks`: two server figures that must agree (for example debits and credits).
 */
import { download, get } from "./client";

export type PackReportKey =
  | "trial-balance"
  | "sales-by-customer"
  | "purchases-by-supplier"
  | "expenses-by-month"
  | "comparative-profit-and-loss"
  | "cash-flow"
  | "bank-reconciliation";

export type PackFormat = "xlsx" | "pdf" | "csv";

export type ReportCheck = {
  key: string;
  label: string;
  passed: boolean;
  expected: string | null;
  actual: string | null;
  difference: string | null;
};

type Common = { title: string; currency: "MYR"; company: string; passed: boolean; checks: ReportCheck[]; note?: string };
type Range = { fromDate: string; toDate: string };
/** A compared period with the server's label ("October 2026, same days (1-29 Oct)"). */
type LabelledRange = Range & { label?: string };

export type TrialBalance = Common & {
  report: "trial-balance";
  asOf: string;
  rows: Array<{ accountId: string; code: string; name: string; accountType: string; debit: string; credit: string }>;
  totals: { debit: string; credit: string; grossDebit: string; grossCredit: string };
};

export type ByContactRow = {
  name: string;
  named: boolean;
  amount: string;
  count: number;
  sharePercent: number | null;
  previousAmount: string;
  change: string;
  changePercent: number | null;
};

export type ByContact = Common & Range & {
  report: "sales-by-customer" | "purchases-by-supplier";
  partyLabel: string;
  previous: LabelledRange;
  periodLabel?: string;
  rows: ByContactRow[];
  totals: { amount: string; count: number; previousAmount: string; change: string; changePercent: number | null; parties: number };
};

export type ExpensesByMonth = Common & Range & {
  report: "expenses-by-month";
  months: string[];
  rows: Array<{ accountId: string; code: string; name: string; section: string; months: string[]; total: string }>;
  totals: { months: string[]; total: string; average: string };
};

export type Compared = {
  current: string;
  previous: string;
  lastYear: string;
  changeVsPrevious: string;
  changeVsPreviousPercent: number | null;
  changeVsLastYear: string;
  changeVsLastYearPercent: number | null;
};

export type ComparativeProfitAndLoss = Common & Range & {
  report: "comparative-profit-and-loss";
  previous: LabelledRange;
  lastYear: LabelledRange;
  periodLabel?: string;
  sections: Array<{ key: string; label: string; kind: "income" | "expense"; total: Compared; accounts: Array<Compared & { accountId: string; code: string; name: string }> }>;
  totals: { income: Compared; expenses: Compared; netProfit: Compared };
};

export type CashFlowRow = { key: string; label: string; description: string; moneyIn: string; moneyOut: string; net: string; count: number; journalIds: string[] };

export type CashFlow = Common & Range & {
  report: "cash-flow";
  accounts: Array<{ accountId: string; code: string; name: string }>;
  openingBalance: string;
  rows: CashFlowRow[];
  totals: { moneyIn: string; moneyOut: string; net: string };
  closingBalance: string;
};

export type BankReconciliation = Common & {
  report: "bank-reconciliation";
  asOf: string;
  bankAccountRef: string;
  bankAccountName: string;
  account: { accountId: string; code: string; name: string };
  statementSource: { source: "period-closing" | "period-opening" | "entered"; periodId?: string; startsOn?: string; endsOn?: string } | null;
  coverageFrom: string;
  summary: {
    statementBalance: string | null;
    bookBalance: string;
    statementOnlyTotal: string;
    bookOnlyTotal: string;
    adjustedStatementBalance: string | null;
    adjustedBookBalance: string;
    difference: string | null;
    statementLines: number;
    clearedLines: number;
    clearedByDateAndAmount: number;
  };
  statementOnly: Array<{ bankTransactionId: string; date: string; description: string; reference: string | null; amount: string; status: string }>;
  bookOnly: Array<{ journalId: string; date: string; description: string; sourceType: string; amount: string }>;
};

export type BankAccountOption = {
  bankAccountRef: string;
  name: string;
  accountId: string | null;
  accountCode: string | null;
  firstLine: string | null;
  lastLine: string | null;
  lines: number;
};

export type PackReport = TrialBalance | ByContact | ExpensesByMonth | ComparativeProfitAndLoss | CashFlow | BankReconciliation;

/** What a report is run for: a date range, an as-of date, or the last month of a twelve-month grid. */
export type PackQuery =
  | { report: "sales-by-customer" | "purchases-by-supplier" | "comparative-profit-and-loss" | "cash-flow"; fromDate: string; toDate: string }
  | { report: "trial-balance"; asOf: string }
  | { report: "expenses-by-month"; toMonth: string }
  | { report: "bank-reconciliation"; asOf: string; bankAccountRef?: string; statementBalance?: string };

export function packReportPath(query: PackQuery, format?: PackFormat) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key !== "report" && typeof value === "string" && value.trim() !== "") params.set(key, value.trim());
  }
  if (format) params.set("format", format);
  return `/api/reports/financial/${query.report}?${params}`;
}

export function getPackReport<T extends PackReport = PackReport>(query: PackQuery) {
  return get<T>(packReportPath(query));
}

export function getBankAccounts() {
  return get<{ accounts: BankAccountOption[] }>("/api/reports/financial/bank-accounts");
}

export function packFileName(query: PackQuery, format: PackFormat) {
  const dates = "asOf" in query ? query.asOf : "toMonth" in query ? query.toMonth : `${query.fromDate}-to-${query.toDate}`;
  return `${query.report}-${dates}.${format}`;
}

export function downloadPackReport(query: PackQuery, format: PackFormat) {
  return download(packReportPath(query, format), packFileName(query, format));
}
