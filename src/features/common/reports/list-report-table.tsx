import React from "react";
import { EmptyState, formatDate } from "@/components/common/ui";
import { formatMoney, type Amount } from "@/lib/format";
import type { ListCell, ListColumn, ListReport } from "@/lib/api/list-reports";

/** A figure in a statement or report: a negative is in brackets, "(RM 1,234.50)" (UI-07). */
const money = (value: Amount) => formatMoney(value, { style: "statement" });

/** One cell as text: money and dates formatted, an empty bucket left blank. Nothing is added up here. */
export function listCell(column: ListColumn, value: ListCell | undefined) {
  if (value === null || value === undefined || value === "") return "";
  if (column.kind === "money") return money(value);
  if (column.kind === "date") return formatDate(String(value));
  return String(value);
}

const alignClass = (column: ListColumn) => (column.kind === "money" || column.kind === "number" ? "rp-num" : undefined);
const tone = (column: ListColumn, value: ListCell | undefined) =>
  column.kind === "money" && Number(value) < 0 ? "rp-num rp-neg" : alignClass(column);

function TotalCells({ columns, totals, label }: { columns: ListColumn[]; totals: Record<string, string>; label: string }) {
  return <>
    {columns.map((column, index) => index === 0
      ? <th key={column.key} scope="row">{label}</th>
      : <td key={column.key} className={tone(column, totals[column.key])}>{column.kind === "money" ? listCell(column, totals[column.key]) : ""}</td>)}
  </>;
}

/** The shared list: columns from the server, grouped sections with subtotals, and the grand total. */
export function ListReportTable({ report }: { report: ListReport }) {
  const { columns, sections } = report;
  if (report.count === 0) {
    return <EmptyState message={report.contact
      ? `Nothing matches "${report.contact}" for these dates. Clear the name filter or change the dates.`
      : "Nothing to list for these dates. Change the dates to see more."} />;
  }
  const grouped = sections.some((section) => section.label);
  return <div className="table-scroll rp-table rp-list" role="region" aria-label={report.title} tabIndex={0}>
    <table>
      <thead><tr>{columns.map((column) => <th key={column.key} scope="col" className={alignClass(column)}>{column.label}</th>)}</tr></thead>
      {sections.map((section, index) => <tbody key={section.label ?? index}>
        {grouped && <tr className="rp-group-row"><th scope="rowgroup" colSpan={columns.length}>{section.label} <span className="rp-muted">({section.count})</span></th></tr>}
        {section.rows.map((row, rowIndex) => <tr key={String(row.id ?? rowIndex)}>
          {columns.map((column) => <td key={column.key} className={tone(column, row[column.key])}>{listCell(column, row[column.key])}</td>)}
        </tr>)}
        {grouped && <tr className="report-total rp-subtotal"><TotalCells columns={columns} totals={section.totals} label={`Total ${section.label}`} /></tr>}
      </tbody>)}
      <tfoot className="report-total"><tr><TotalCells columns={columns} totals={report.totals} label={`Total (${report.count})`} /></tr></tfoot>
    </table>
  </div>;
}
