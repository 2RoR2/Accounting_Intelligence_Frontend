/**
 * Where the dashboard's invoice and bill totals open. The totals come from the ageing report (typed and scanned items,
 * opening balances), so they open that report, and overdue invoices open Collections, which lists the same overdue
 * total by customer. Audit 2026-11-29: they opened Approved records, which lists scanned documents only, so
 * "Invoices RM 35,064.35 overdue" landed on an empty list.
 */
export function moneyKpiHref(base: string, kind: "invoice" | "bill", label: "Outstanding" | "Overdue"): string {
  if (kind === "invoice") return label === "Overdue" ? `${base}/collections` : `${base}/reports?view=aged-receivables-detail`;
  return `${base}/reports?view=aged-payables-detail`;
}
