import React, { type ReactNode } from "react";
import { EmptyState, formatDate } from "@/components/common/ui";
import { formatMoney, type Amount } from "@/lib/format";
import type {
  BankReconciliation, ByContact, CashFlow, ComparativeProfitAndLoss, Compared, ExpensesByMonth, PackReport, TrialBalance,
} from "@/lib/api/report-pack";
import { barFractions, linePoints, monthName, percentText, shareText, shortMonthName } from "./report-pack-logic";

/** A figure in a statement or report: a negative is in brackets, "(RM 1,234.50)" (UI-07). */
const money = (value: Amount) => formatMoney(value, { style: "statement" });

/* ---------- shared pieces ---------- */

function Table({ label, head, children, className = "" }: { label: string; head: ReactNode; children: ReactNode; className?: string }) {
  return <div className={`table-scroll rp-table ${className}`.trim()} role="region" aria-label={label} tabIndex={0}>
    <table>
      <thead>{head}</thead>
      {children}
    </table>
  </div>;
}

const num = "rp-num";
const signed = (value: string) => `${num}${Number(value) < 0 ? " rp-neg" : ""}`;
const entries = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`;

/** Horizontal bars: each length is the row's amount against the largest one. */
export function BarList({ label, rows }: { label: string; rows: Array<{ key: string; name: string; amount: string; detail?: string }> }) {
  if (rows.length === 0) return null;
  const widths = barFractions(rows.map((row) => row.amount));
  return <figure className="rp-chart">
    <figcaption className="rp-chart-title">{label}</figcaption>
    <ol className="rp-bars">
      {rows.map((row, index) => <li key={row.key}>
        <div className="rp-bar-head"><span>{row.name}</span><strong className={Number(row.amount) < 0 ? "rp-neg" : undefined}>{money(row.amount)}</strong></div>
        <div className="rp-bar-track" role="img" aria-label={`${row.name}: ${money(row.amount)}${row.detail ? `, ${row.detail}` : ""}`}>
          <i className={Number(row.amount) < 0 ? "neg" : undefined} style={{ width: `${Math.max(1.5, widths[index] * 100)}%` }} />
        </div>
        {row.detail && <small>{row.detail}</small>}
      </li>)}
    </ol>
  </figure>;
}

/** A small line chart of month totals. */
export function MonthLine({ label, months, amounts }: { label: string; months: string[]; amounts: string[] }) {
  const width = 640;
  const height = 150;
  const points = linePoints(amounts, width, height, 10);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ");
  const summary = months.map((month, index) => `${monthName(month)} ${money(amounts[index])}`).join("; ");
  return <figure className="rp-chart">
    <figcaption className="rp-chart-title">{label}</figcaption>
    <svg className="rp-line" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${label}: ${summary}`}>
      <line className="rp-axis" x1={10} x2={width - 10} y1={height - 10} y2={height - 10} vectorEffect="non-scaling-stroke" />
      <path className="rp-line-path" d={path} fill="none" vectorEffect="non-scaling-stroke" />
      {points.map((point, index) => <circle key={months[index]} className="rp-dot" cx={point.x} cy={point.y} r={3.5}>
        <title>{`${monthName(months[index])}: ${money(amounts[index])}`}</title>
      </circle>)}
    </svg>
    <div className="rp-line-labels" aria-hidden="true">
      {months.map((month, index) => <span key={month} className={index % 2 === 1 ? "rp-odd" : undefined}>{shortMonthName(month)}</span>)}
    </div>
  </figure>;
}

/* ---------- trial balance ---------- */

function TrialBalanceTable({ report }: { report: TrialBalance }) {
  if (report.rows.length === 0) return <EmptyState message="No posted balances on this date. Choose a later date or post a journal first." />;
  return <Table label="Trial balance" head={<tr><th scope="col">Account</th><th scope="col">Type</th><th scope="col" className={num}>Debit</th><th scope="col" className={num}>Credit</th></tr>}>
    <tbody>
      {report.rows.map((row) => <tr key={row.accountId}>
        <td>{row.code} · {row.name}</td>
        <td className="rp-muted rp-cap">{row.accountType}</td>
        <td className={num}>{Number(row.debit) ? money(row.debit) : ""}</td>
        <td className={num}>{Number(row.credit) ? money(row.credit) : ""}</td>
      </tr>)}
    </tbody>
    <tfoot className="report-total"><tr><th scope="row" colSpan={2}>Total</th><td className={num}>{money(report.totals.debit)}</td><td className={num}>{money(report.totals.credit)}</td></tr></tfoot>
  </Table>;
}

/* ---------- sales by customer, purchases by supplier ---------- */

function ByContactReport({ report }: { report: ByContact }) {
  const noun = report.report === "sales-by-customer" ? "sales" : "purchases or expenses";
  if (report.rows.length === 0) return <EmptyState message={`No posted ${noun} for these dates or the period before.`} />;
  const previous = report.previous.label ?? `${formatDate(report.previous.fromDate)} – ${formatDate(report.previous.toDate)}`;
  const top = report.rows.filter((row) => Number(row.amount) !== 0).slice(0, 8);
  return <>
    <BarList label={`Top ${report.partyLabel.toLowerCase()}s`} rows={top.map((row) => ({
      key: row.name, name: row.name, amount: row.amount, detail: `${shareText(row.sharePercent)} of total · ${entries(row.count)}`,
    }))} />
    <Table label={report.title} head={<tr>
      <th scope="col">{report.partyLabel}</th><th scope="col" className={num}>Entries</th><th scope="col" className={num}>Amount</th>
      <th scope="col" className={num}>Share</th><th scope="col" className={num} title={previous}>Previous period</th>
      <th scope="col" className={num}>Change</th><th scope="col" className={num}>Change %</th>
    </tr>}>
      <tbody>
        {report.rows.map((row) => <tr key={row.name} className={row.named ? undefined : "rp-unnamed"}>
          <td>{row.name}</td><td className={num}>{row.count}</td><td className={num}>{money(row.amount)}</td>
          <td className={num}>{shareText(row.sharePercent)}</td><td className={num}>{money(row.previousAmount)}</td>
          <td className={signed(row.change)}>{money(row.change)}</td><td className={signed(row.change)}>{percentText(row.changePercent)}</td>
        </tr>)}
      </tbody>
      <tfoot className="report-total"><tr>
        <th scope="row">Total</th><td className={num}>{report.totals.count}</td><td className={num}>{money(report.totals.amount)}</td>
        <td className={num}>{Number(report.totals.amount) ? "100.0%" : "–"}</td><td className={num}>{money(report.totals.previousAmount)}</td>
        <td className={signed(report.totals.change)}>{money(report.totals.change)}</td><td className={signed(report.totals.change)}>{percentText(report.totals.changePercent)}</td>
      </tr></tfoot>
    </Table>
    <p className="rp-muted rp-foot">Previous period: {previous}.</p>
  </>;
}

/* ---------- expenses by account, 12 months ---------- */

function ExpensesGrid({ report }: { report: ExpensesByMonth }) {
  const chart = <MonthLine label="Total expenses by month" months={report.months} amounts={report.totals.months} />;
  if (report.rows.length === 0) return <>{chart}<EmptyState message="No posted expenses in these twelve months." /></>;
  return <>
    {chart}
    <Table className="rp-grid" label={report.title} head={<tr>
      <th scope="col" className="rp-sticky">Account</th>
      {report.months.map((month) => <th key={month} scope="col" className={num} title={monthName(month)}>{shortMonthName(month)}</th>)}
      <th scope="col" className={num}>Total</th>
    </tr>}>
      <tbody>
        {report.rows.map((row) => <tr key={row.accountId}>
          <td className="rp-sticky">{row.code} · {row.name}</td>
          {row.months.map((amount, index) => <td key={report.months[index]} className={num}>{Number(amount) ? money(amount) : "–"}</td>)}
          <td className={num}><strong>{money(row.total)}</strong></td>
        </tr>)}
      </tbody>
      <tfoot className="report-total"><tr>
        <th scope="row" className="rp-sticky">Total</th>
        {report.totals.months.map((amount, index) => <td key={report.months[index]} className={num}>{money(amount)}</td>)}
        <td className={num}>{money(report.totals.total)}</td>
      </tr></tfoot>
    </Table>
    <p className="rp-muted rp-foot">Monthly average {money(report.totals.average)}.</p>
  </>;
}

/* ---------- comparative profit and loss ---------- */

function ComparedCells({ value }: { value: Compared }) {
  return <>
    <td className={num}>{money(value.current)}</td><td className={num}>{money(value.previous)}</td>
    <td className={signed(value.changeVsPrevious)}>{money(value.changeVsPrevious)}</td>
    <td className={signed(value.changeVsPrevious)}>{percentText(value.changeVsPreviousPercent)}</td>
    <td className={num}>{money(value.lastYear)}</td>
    <td className={signed(value.changeVsLastYear)}>{percentText(value.changeVsLastYearPercent)}</td>
  </>;
}

function ComparativeTable({ report }: { report: ComparativeProfitAndLoss }) {
  const range = (dates: { fromDate: string; toDate: string; label?: string; periodLabel?: string }) =>
    dates.label ?? dates.periodLabel ?? `${formatDate(dates.fromDate)} – ${formatDate(dates.toDate)}`;
  const net = report.totals.netProfit;
  const chart = <BarList label="Net profit" rows={[
    { key: "current", name: `This period (${range(report)})`, amount: net.current },
    { key: "previous", name: `Previous period (${range(report.previous)})`, amount: net.previous },
    { key: "last-year", name: `Same period last year (${range(report.lastYear)})`, amount: net.lastYear },
  ]} />;
  if (report.sections.length === 0) return <>{chart}<EmptyState message="No posted income or expenses in any of the three periods." /></>;
  return <>
    {chart}
    <Table label={report.title} head={<tr>
      <th scope="col">Account</th><th scope="col" className={num}>This period</th><th scope="col" className={num} title={range(report.previous)}>Previous</th>
      <th scope="col" className={num}>Change</th><th scope="col" className={num}>%</th>
      <th scope="col" className={num} title={range(report.lastYear)}>Last year</th><th scope="col" className={num}>% vs last year</th>
    </tr>}>
      {report.sections.map((section) => <tbody key={`${section.kind}-${section.key}`}>
        <tr><th scope="rowgroup" colSpan={7}>{section.label}</th></tr>
        {section.accounts.map((account) => <tr key={account.accountId}>
          <td>{account.code} · {account.name}</td><ComparedCells value={account} />
        </tr>)}
        <tr className="report-total"><th scope="row">Total {section.label.toLowerCase()}</th><ComparedCells value={section.total} /></tr>
      </tbody>)}
      <tfoot className="report-total">
        <tr><th scope="row">Total income</th><ComparedCells value={report.totals.income} /></tr>
        <tr><th scope="row">Total expenses</th><ComparedCells value={report.totals.expenses} /></tr>
        <tr><th scope="row">Net profit</th><ComparedCells value={net} /></tr>
      </tfoot>
    </Table>
    <p className="rp-muted rp-foot">Previous period {range(report.previous)}; same period last year {range(report.lastYear)}.</p>
  </>;
}

/* ---------- cash flow ---------- */

function CashFlowTable({ report }: { report: CashFlow }) {
  return <>
    <BarList label="Net cash by kind" rows={report.rows.filter((row) => row.count > 0).map((row) => ({
      key: row.key, name: row.label, amount: row.net, detail: entries(row.count),
    }))} />
    <Table label={report.title} head={<tr><th scope="col">Line</th><th scope="col" className={num}>Money in</th><th scope="col" className={num}>Money out</th><th scope="col" className={num}>Net</th></tr>}>
      <tbody>
        <tr className="rp-balance"><th scope="row">Opening cash and bank balance</th><td /><td /><td className={signed(report.openingBalance)}>{money(report.openingBalance)}</td></tr>
        {report.rows.map((row) => <tr key={row.key}>
          <td><span>{row.label}</span><small className="rp-muted rp-block">{row.description} {entries(row.count)}.</small></td>
          <td className={num}>{money(row.moneyIn)}</td><td className={num}>{money(row.moneyOut)}</td><td className={signed(row.net)}>{money(row.net)}</td>
        </tr>)}
      </tbody>
      <tfoot className="report-total">
        <tr><th scope="row">Net movement</th><td className={num}>{money(report.totals.moneyIn)}</td><td className={num}>{money(report.totals.moneyOut)}</td><td className={signed(report.totals.net)}>{money(report.totals.net)}</td></tr>
        <tr><th scope="row">Closing cash and bank balance</th><td /><td /><td className={signed(report.closingBalance)}>{money(report.closingBalance)}</td></tr>
      </tfoot>
    </Table>
    <p className="rp-muted rp-foot">{report.accounts.length === 0 ? "No cash or bank account is set up yet."
      : `Accounts: ${report.accounts.map((account) => `${account.code} ${account.name}`).join(", ")}.`}</p>
  </>;
}

/* ---------- bank reconciliation ---------- */

const statusLabels: Record<string, string> = { imported: "Not matched", needs_review: "Needs review", proposed: "Match proposed", matched: "Matched", ignored: "Ignored" };

function BankReconciliationTables({ report }: { report: BankReconciliation }) {
  const s = report.summary;
  const differs = s.difference !== null && Number(s.difference) !== 0;
  return <>
    <Table label="Reconciliation summary" head={<tr><th scope="col">Bank statement</th><th scope="col" className={num}>Amount</th></tr>}>
      <tbody>
        <tr><td>Balance per bank statement</td><td className={num}>{s.statementBalance === null ? "Not entered" : money(s.statementBalance)}</td></tr>
        <tr><td>Add book entries not on the statement ({report.bookOnly.length})</td><td className={signed(s.bookOnlyTotal)}>{money(s.bookOnlyTotal)}</td></tr>
        <tr className="report-total"><th scope="row">Adjusted statement balance</th><td className={num}>{s.adjustedStatementBalance === null ? "–" : money(s.adjustedStatementBalance)}</td></tr>
      </tbody>
      <tbody>
        <tr><th scope="rowgroup" colSpan={2}>Books ({report.account.code} · {report.account.name})</th></tr>
        <tr><td>Balance per books</td><td className={num}>{money(s.bookBalance)}</td></tr>
        <tr><td>Add statement lines not in the books ({report.statementOnly.length})</td><td className={signed(s.statementOnlyTotal)}>{money(s.statementOnlyTotal)}</td></tr>
        <tr className="report-total"><th scope="row">Adjusted book balance</th><td className={num}>{money(s.adjustedBookBalance)}</td></tr>
      </tbody>
      <tfoot className="report-total"><tr><th scope="row">Difference</th><td className={differs ? `${num} rp-neg` : num}>{s.difference === null ? "–" : money(s.difference)}</td></tr></tfoot>
    </Table>
    <p className="rp-muted rp-foot">{s.clearedLines} of {s.statementLines} statement lines are in the books
      {s.clearedByDateAndAmount ? ` (${s.clearedByDateAndAmount} paired by date and amount)` : ""}. Reconciling items start from {formatDate(report.coverageFrom)}.</p>
    <h3 className="rp-subhead">On the statement, not in the books</h3>
    {report.statementOnly.length === 0 ? <p className="rp-muted rp-pad">None.</p> : <Table label="Statement lines not in the books" head={<tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Status</th><th scope="col" className={num}>Amount</th></tr>}>
      <tbody>{report.statementOnly.map((row) => <tr key={row.bankTransactionId}>
        <td>{formatDate(row.date)}</td><td>{row.description}{row.reference ? <small className="rp-muted rp-block">{row.reference}</small> : null}</td>
        <td>{statusLabels[row.status] ?? row.status}</td><td className={signed(row.amount)}>{money(row.amount)}</td>
      </tr>)}</tbody>
    </Table>}
    <h3 className="rp-subhead">In the books, not on the statement</h3>
    {report.bookOnly.length === 0 ? <p className="rp-muted rp-pad">None.</p> : <Table label="Book entries not on the statement" head={<tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col" className={num}>Amount</th></tr>}>
      <tbody>{report.bookOnly.map((row) => <tr key={row.journalId}>
        <td>{formatDate(row.date)}</td><td>{row.description}</td><td className={signed(row.amount)}>{money(row.amount)}</td>
      </tr>)}</tbody>
    </Table>}
  </>;
}

export function PackReportBody({ report }: { report: PackReport }) {
  switch (report.report) {
    case "trial-balance": return <TrialBalanceTable report={report} />;
    case "sales-by-customer":
    case "purchases-by-supplier": return <ByContactReport report={report} />;
    case "expenses-by-month": return <ExpensesGrid report={report} />;
    case "comparative-profit-and-loss": return <ComparativeTable report={report} />;
    case "cash-flow": return <CashFlowTable report={report} />;
    case "bank-reconciliation": return <BankReconciliationTables report={report} />;
  }
}
