import React, { type ReactNode } from "react";
import { Badge, DataTable, EmptyState, formatDate } from "@/components/common/ui";
import { formatMoney, type Amount } from "@/lib/format";
import type { Ageing, AgeingBucket, FinancialReport, FinancialSection, GeneralLedger, TaxSummary } from "@/lib/api/reports.service";
import { statementRows, type StatementReport } from "./financial-report-rows";

/** A figure in a statement or report: a negative is in brackets, "(RM 1,234.50)" (UI-07). */
const money = (value: Amount) => formatMoney(value, { style: "statement" });

function ReportTable({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table>
      <thead><tr>{columns.map((column, index) => <th key={column} scope="col" className={index > 0 ? "num" : undefined}>{column}</th>)}</tr></thead>
      {children}
    </table>
  </div>;
}

function StatementTable({ label, report, sections, totals }: {
  label: string;
  report: StatementReport;
  sections: FinancialSection[];
  totals: Array<{ label: string; amount: string }>;
}) {
  if (sections.every((section) => !section.accounts.length) && totals.every(({ amount }) => Number(amount) === 0)) {
    return <EmptyState message="No posted balances for these dates. Change the dates or post a transaction first." />;
  }
  return <ReportTable label={label} columns={["Account", "Amount"]}>
    {sections.map((section) => {
      const { rows, subtotal } = statementRows(section, report);
      return <tbody key={section.key}>
        <tr><th scope="rowgroup" colSpan={2}>{section.label}</th></tr>
        {rows.map((row) => <tr key={row.key}><td>{row.label}</td><td className="num">{money(row.amount)}</td></tr>)}
        <tr className="report-total"><th scope="row">{subtotal.label}</th><td className="num">{money(subtotal.amount)}</td></tr>
      </tbody>;
    })}
    <tfoot className="report-total">
      {totals.map((total) => <tr key={total.label}><th scope="row">{total.label}</th><td className="num">{money(total.amount)}</td></tr>)}
    </tfoot>
  </ReportTable>;
}

const sourceLabels: Record<string, string> = {
  adjustment: "Adjustment",
  document: "Scanned document",
  erp_document: "Accounting document",
  manual: "Manual",
  reversal: "Reversal",
  settlement: "Settlement",
};

function GeneralLedgerTables({ accounts }: GeneralLedger) {
  if (!accounts.length) return <EmptyState message="No ledger activity or opening balances for these dates. Change the dates or post a journal first." />;
  return <div className="financial-ledger">
    {accounts.map((account) => <section key={account.accountId}>
      <div className="panel-body">
        <h3>{account.code} · {account.name}</h3>
        <p>Opening balance <strong>{money(account.openingBalance)}</strong></p>
      </div>
      {account.lines.length > 0 ? <DataTable
        rows={account.lines.map((line, index) => ({ ...line, index }))}
        rowKey={(line) => `${line.journalId}-${line.index}`}
        columns={[
          { label: "Date", render: (line) => formatDate(line.date) },
          { label: "Journal reference", render: (line) => line.journalId },
          { label: "Description", render: (line) => line.description },
          { label: "Source", render: (line) => sourceLabels[line.sourceType] ?? line.sourceType.replaceAll("_", " ") },
          { label: "Debit", render: (line) => money(line.debit) },
          { label: "Credit", render: (line) => money(line.credit) },
          { label: "Balance", render: (line) => money(line.balance) },
        ]}
      /> : <p className="panel-body">No journal lines for these dates.</p>}
      <p className="panel-body">Closing balance <strong>{money(account.closingBalance)}</strong></p>
    </section>)}
  </div>;
}

const bucketLabels: Record<AgeingBucket, string> = {
  current: "Current",
  "1-30": "1–30 days",
  "31-60": "31–60 days",
  "61-90": "61–90 days",
  "90+": "90+ days",
};

const ageingSourceLabels: Record<Ageing["rows"][number]["source"], string> = {
  typed: "Typed",
  scanned: "Scanned",
  opening: "Opening balance",
};

function AgeingTables({ buckets, rows, totals }: Ageing) {
  if (!rows.length) return <EmptyState message="No outstanding items on this date. Choose a different date to see earlier balances." />;
  return <>
    <ReportTable label="Ageing totals" columns={["", ...buckets.map((bucket) => bucketLabels[bucket]), "Total outstanding"]}>
      <tfoot><tr className="report-total">
        <th scope="row">Totals</th>
        {buckets.map((bucket) => <td key={bucket} className="num">{money(totals[bucket])}</td>)}
        <td className="num">{money(totals.total)}</td>
      </tr></tfoot>
    </ReportTable>
    <DataTable
      rows={rows.map((row, index) => ({ ...row, index }))}
      rowKey={(row) => String(row.index)}
      columns={[
        { label: "Contact", render: (row) => row.contactName },
        { label: "Source", render: (row) => ageingSourceLabels[row.source] },
        { label: "Document number", render: (row) => row.documentNumber },
        { label: "Document date", render: (row) => formatDate(row.documentDate) },
        { label: "Due date", render: (row) => formatDate(row.dueDate) },
        { label: "Outstanding", render: (row) => money(row.outstanding) },
        { label: "Ageing bucket", render: (row) => bucketLabels[row.bucket] },
      ]}
    />
  </>;
}

function TaxTable({ note, months, totals }: TaxSummary) {
  return <>
    <div className="panel-body"><p className="notice warning"><strong>{note}</strong></p></div>
    {months.length === 0 ? <EmptyState message="No recorded tax for these dates. Change the dates or post a document with recorded tax." /> :
    <ReportTable label="Tax summary" columns={["Month", "Output tax", "Input tax", "Net tax"]}>
      <tbody>{months.map((month) => <tr key={month.month}>
        <th scope="row">{month.month}</th>
        <td className="num">{money(month.outputTax)}</td>
        <td className="num">{money(month.inputTax)}</td>
        <td className="num">{money(month.net)}</td>
      </tr>)}</tbody>
      <tfoot><tr className="report-total">
        <th scope="row">Total</th>
        <td className="num">{money(totals.outputTax)}</td>
        <td className="num">{money(totals.inputTax)}</td>
        <td className="num">{money(totals.net)}</td>
      </tr></tfoot>
    </ReportTable>}
  </>;
}

export function FinancialReportTable(result: FinancialReport) {
  switch (result.report) {
    case "profit-and-loss": {
      const { sections, totalIncome, totalExpenses, netProfit } = result.data;
      return <StatementTable label="Profit and loss" report={result.report} sections={sections} totals={[
        { label: "Total income", amount: totalIncome },
        { label: "Total expenses", amount: totalExpenses },
        { label: "Net profit", amount: netProfit },
      ]} />;
    }
    case "balance-sheet": {
      const { sections, totalAssets, totalLiabilitiesAndEquity, balanced } = result.data;
      return <>
        <div className="panel-body">
          {balanced ? <Badge>Balanced</Badge> : <p className="notice danger">Does not balance</p>}
        </div>
        <StatementTable label="Balance sheet" report={result.report} sections={sections} totals={[
          { label: "Total assets", amount: totalAssets },
          { label: "Total liabilities and equity", amount: totalLiabilitiesAndEquity },
        ]} />
      </>;
    }
    case "general-ledger": return <GeneralLedgerTables {...result.data} />;
    case "receivables-ageing":
    case "payables-ageing": return <AgeingTables {...result.data} />;
    case "tax-summary": return <TaxTable {...result.data} />;
  }
}
