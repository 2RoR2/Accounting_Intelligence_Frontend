/**
 * List-style reports (backend `GET /api/reports/lists/<report>`): ageing summary and detail, invoice, bill and credit
 * note summaries, payment summaries, and orders by customer. One shape for all: `columns`, `sections` (rows plus their
 * own totals; a flat list has one unlabelled section) and grand `totals`, all added up by the server. `basis` says
 * which records are counted (posted, approved or recorded only).
 */
import { download, get } from "./client";
import type { PackFormat, ReportCheck } from "./report-pack";

export type ListReportKey =
  | "aged-receivables-summary" | "aged-receivables-detail" | "aged-payables-summary" | "aged-payables-detail"
  | "invoice-summary" | "sales-credit-note-summary" | "sales-payment-summary"
  | "sales-orders-by-customer" | "delivery-orders-by-customer"
  | "bill-summary" | "purchase-credit-note-summary" | "purchase-payment-summary";

export type ListColumn = { key: string; label: string; kind: "text" | "date" | "money" | "number" };
export type ListCell = string | number | null;
export type ListRow = Record<string, ListCell>;
export type ListSection = { label: string | null; count: number; rows: ListRow[]; totals: Record<string, string> };

export type ListReport = {
  report: ListReportKey;
  title: string;
  group: "ageing" | "sales" | "purchases";
  currency: "MYR";
  company: string;
  fromDate?: string;
  toDate?: string;
  asOf?: string;
  contact: string | null;
  partyLabel: string | null;
  columns: ListColumn[];
  sections: ListSection[];
  totals: Record<string, string>;
  count: number;
  basis: string;
  checks: ReportCheck[];
  passed: boolean;
};

export type ListQuery =
  | { report: ListReportKey; asOf: string; contact?: string }
  | { report: ListReportKey; fromDate: string; toDate: string; contact?: string };

export function listReportPath(query: ListQuery, format?: PackFormat) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key !== "report" && typeof value === "string" && value.trim() !== "") params.set(key, value.trim());
  }
  if (format) params.set("format", format);
  return `/api/reports/lists/${query.report}?${params}`;
}

export function getListReport(query: ListQuery) {
  return get<ListReport>(listReportPath(query));
}

export function listFileName(query: ListQuery, format: PackFormat) {
  const dates = "asOf" in query ? query.asOf : `${query.fromDate}-to-${query.toDate}`;
  return `${query.report}-${dates}.${format}`;
}

export function downloadListReport(query: ListQuery, format: PackFormat) {
  return download(listReportPath(query, format), listFileName(query, format));
}
