"use client";

import React from "react";
import { useState, type ReactNode } from "react";
import { HandCoins, Landmark, TrendingUp, WalletCards } from "lucide-react";
import {
  ChartFrame, ChartKey, ChartReadout, DonutPlot, RankedBars, SeriesPlot, type ChartRow, type ChartSeries, type ReadoutItem,
} from "@/components/common/charts";
import { formatDate, money } from "@/components/common/ui";
import { OWED_LABELS, owedBasisLines } from "@/lib/owed";
import type { Horizon, InsightAnomaly, InsightsForecast, InsightsOverview, Money, SpendRow, SpendSection, TrendPoint } from "./insights-api";
import {
  compactMoney, forecastColumns, forecastIsEmpty, forecastSummary, forecastTable, horizonFor, niceScale, percent, periodLabel, plural,
  shortMonth, spendIsEmpty, spendRows, spendSummary, spendTable, trendColumns, trendIsEmpty, trendSummary, trendTable,
} from "./insights-data";

/**
 * The four charts of the insights page, on the shared chart parts (UI-17). A plot is placed with Number(); every
 * figure a person reads is the API's own text through `money`, so nothing here rounds or adds up.
 */

const redIfNegative = (value: number): ReadoutItem["tone"] => (value < 0 ? "danger" : undefined);

/* ---------- Key figures ---------- */

function Kpi({ label, value, hint, icon, tone }: { label: string; value: Money | null; hint: string; icon: ReactNode; tone?: "good" | "bad" }) {
  return <div className="ins-kpi">
    <div className="ins-kpi-top"><span>{label}</span><i aria-hidden="true">{icon}</i></div>
    <strong className={tone ? `ins-${tone}` : undefined}>{value === null ? "Not available" : money(value)}</strong>
    <small>{hint}</small>
  </div>;
}

/** "due by 29 Dec 2026" for the 30-day slices, so they are not read as the total owed. */
function dueBy(date: string | null | undefined) {
  return date ? `due by ${formatDate(date)}` : "due in the next 30 days";
}

export function KpiRow({ overview }: { overview: InsightsOverview }) {
  const { forecast, owed } = overview;
  const thirty = horizonFor(forecast, 30);
  const projected = thirty?.projectedBalance ?? null;
  return <>
  {owed && <section className="ins-kpis ins-kpis-owed" aria-label="What is owed">
    <Kpi label={OWED_LABELS.receivables.total} value={owed.receivables.total} icon={<HandCoins size={18} />}
      hint={owedBasisLines(owed.receivables).join(" ")} />
    <Kpi label={OWED_LABELS.payables.total} value={owed.payables.total} icon={<WalletCards size={18} />}
      hint={owedBasisLines(owed.payables).join(" ")} />
  </section>}
  <section className="ins-kpis" aria-label="Key figures">
    <Kpi label="Cash now" value={forecast.openingBalance} icon={<Landmark size={18} />}
      hint={forecast.asOf ? `Bank and cash accounts, ${formatDate(forecast.asOf)}` : "Bank and cash accounts"} />
    <Kpi label="Projected cash, 30 days" value={projected} icon={<TrendingUp size={18} />}
      tone={projected !== null && Number(projected) < 0 ? "bad" : undefined} hint="From recorded due dates" />
    <Kpi label="Bills due in the next 30 days" value={thirty?.payablesDue ?? null} icon={<WalletCards size={18} />}
      hint={`A slice, not the total owed: open bills ${dueBy(thirty?.date)}, including past due.`} />
    <Kpi label="Invoices due in the next 30 days" value={thirty?.receivablesDue ?? null} icon={<HandCoins size={18} />}
      hint={`A slice, not the total owed: open invoices ${dueBy(thirty?.date)}, including past due.`} />
  </section>
  </>;
}

/* ---------- Cash forecast ---------- */

const FORECAST_SERIES: ChartSeries[] = [
  { key: "receivables", label: "Receivables due", kind: "bar", slot: 1 },
  { key: "payables", label: "Payables due", kind: "bar", slot: 2, mark: "hatch" },
  { key: "balance", label: "Projected cash", kind: "line", slot: 3 },
];

export function ForecastChart({ forecast, days }: { forecast: InsightsForecast; days: Horizon }) {
  const [pick, setPick] = useState<number | null>(null);
  const columns = forecastColumns(forecast, days);
  const empty = columns.length === 0 ? "No cash forecast is available for this period."
    : forecastIsEmpty(forecast, days) ? `No open invoices or bills have a recorded due date in the next ${days} days.` : false;
  if (empty) return <ChartFrame title="Cash forecast" showTitle={false} summary="" empty={empty} />;

  const drawn = (value: string | null) => (value === null ? null : Number(value));
  const data = columns.map((column) => ({
    label: column.label,
    receivables: drawn(column.receivables),
    payables: column.payables === null ? null : -Number(column.payables), // below the line
    balance: drawn(column.balance),
  }));
  const scale = niceScale(data.flatMap((row) => [row.receivables ?? 0, row.payables ?? 0, row.balance ?? 0]));
  const lastWithBalance = columns.reduce((found, column, index) => (column.balance !== null ? index : found), 0);
  const active = Math.min(pick ?? lastWithBalance, columns.length - 1);
  const current = columns[active];
  const items: ReadoutItem[] = [
    ...(current.receivables !== null ? [{ label: "Receivables due", value: `${money(current.receivables)}${plural(current.receivableCount, "invoice")}` }] : []),
    ...(current.payables !== null ? [{ label: "Payables due", value: `${money(current.payables)}${plural(current.payableCount, "bill")}` }] : []),
    current.balance !== null
      ? { label: current.key === "opening" ? "Cash now" : "Projected cash", value: money(current.balance), tone: redIfNegative(Number(current.balance)) }
      : { label: "Projected cash", value: "Counted in the 30-day figure" },
  ];

  return <ChartFrame title="Cash forecast" showTitle={false} summary={forecastSummary(forecast, days)} table={forecastTable(columns, days)}>
    <SeriesPlot data={data} series={FORECAST_SERIES} xKey="label" domain={[scale.min, scale.max]} ticks={scale.ticks} formatTick={compactMoney}
      active={active} onActive={setPick} label="Cash forecast chart. The left and right arrow keys read each period." />
    <ChartKey series={FORECAST_SERIES} />
    <ChartReadout label={current.title} items={items} />
  </ChartFrame>;
}

/** The due-date buckets as a table, for readers who want the numbers behind the bars. */
export function BucketTable({ forecast }: { forecast: InsightsForecast }) {
  if (forecast.buckets.length === 0) return null;
  return <div className="ins-table-wrap">
    <table className="ins-table">
      <caption>Open items by recorded due date</caption>
      <thead><tr><th scope="col">Due</th><th scope="col" className="num">Receivables</th><th scope="col" className="num">Payables</th></tr></thead>
      <tbody>
        {forecast.buckets.map((bucket) => <tr key={bucket.key}>
          <th scope="row">{bucket.label}</th>
          <td className="num">{bucket.receivables === null ? "Not available" : money(bucket.receivables)}{plural(bucket.receivableCount, "item")}</td>
          <td className="num">{bucket.payables === null ? "Not available" : money(bucket.payables)}{plural(bucket.payableCount, "item")}</td>
        </tr>)}
        <tr className="ins-table-extra">
          <th scope="row">No due date</th>
          <td className="num">{forecast.noDueDate.receivables === null ? "Not available" : money(forecast.noDueDate.receivables)}{plural(forecast.noDueDate.receivableCount, "item")}</td>
          <td className="num">{forecast.noDueDate.payables === null ? "Not available" : money(forecast.noDueDate.payables)}{plural(forecast.noDueDate.payableCount, "item")}</td>
        </tr>
      </tbody>
    </table>
  </div>;
}

/* ---------- Spend by supplier ---------- */

const SUPPLIER_ROWS = 6;
const entries = (row: SpendRow) => (row.entries === null ? null : `${row.entries} ${row.entries === 1 ? "entry" : "entries"}`);

export function SupplierBars({ section, period }: { section: SpendSection; period: string }) {
  const [showAll, setShowAll] = useState(false);
  const title = `Spend by supplier, ${periodLabel(period)}`;
  if (spendIsEmpty(section)) return <ChartFrame title={title} showTitle={false} summary="" empty={`No supplier spend is recorded for ${periodLabel(period)}.`} />;
  const all = spendRows(section);
  const rows: ChartRow[] = (showAll ? all : all.slice(0, SUPPLIER_ROWS)).map((row) => ({
    key: row.key, label: row.name, value: Number(row.amount), valueText: money(row.amount), muted: row.isOther,
    note: [percent(row.share) ? `${percent(row.share)} of spend` : null, entries(row)].filter(Boolean).join(" · "),
  }));
  return <ChartFrame title={title} showTitle={false} summary={spendSummary(all, "supplier")} table={spendTable(all, title, "Supplier")}>
    <RankedBars rows={rows} label={title} />
    {all.length > SUPPLIER_ROWS && <button type="button" className="ins-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
      {showAll ? "Show fewer suppliers" : `Show all ${all.length} suppliers`}
    </button>}
  </ChartFrame>;
}

/* ---------- Spend by category ---------- */

export function CategoryDonut({ section, period }: { section: SpendSection; period: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const title = `Spend by category, ${periodLabel(period)}`;
  if (spendIsEmpty(section)) return <ChartFrame title={title} showTitle={false} summary="" empty={`No expenses are recorded for ${periodLabel(period)}.`} />;
  const all = spendRows(section);
  const rows: ChartRow[] = all.map((row) => ({
    key: row.key, label: row.name, value: Number(row.amount), valueText: money(row.amount), note: percent(row.share) ?? undefined, muted: row.isOther,
  }));
  return <ChartFrame title={title} showTitle={false} summary={spendSummary(all, "category")} table={spendTable(all, title, "Category")}>
    <DonutPlot rows={rows} centre="Expenses" active={hover} onActive={setHover} label={title} />
  </ChartFrame>;
}

/* ---------- Six-month trend ---------- */

const metricLabel: Record<string, string> = { spend: "Supplier spend", revenue: "Sales", expenses: "Expenses", net: "Net result" };

export function AnomalyList({ anomalies }: { anomalies: InsightAnomaly[] }) {
  if (anomalies.length === 0) return <p className="ins-footnote">No flagged items in this window.</p>;
  return <ul className="ins-anomalies" aria-label="Flagged items">
    {anomalies.map((anomaly) => <li key={anomaly.id}>
      <span className="ins-flag" aria-hidden="true" />
      <div>
        <div className="ins-anomaly-head">
          <strong>{anomaly.subject}</strong>
          <small>{[
            anomaly.month ? periodLabel(anomaly.month) : null,
            anomaly.metric ? metricLabel[anomaly.metric] ?? anomaly.metric : null,
            anomaly.value !== null ? money(anomaly.value) : null,
          ].filter(Boolean).join(" · ")}</small>
        </div>
        <p>{anomaly.reason}</p>
      </div>
    </li>)}
  </ul>;
}

const TREND_SERIES: ChartSeries[] = [
  { key: "revenue", label: "Sales", kind: "bar", slot: 1 },
  { key: "expenses", label: "Expenses", kind: "bar", slot: 2, mark: "hatch" },
  { key: "net", label: "Net result", kind: "line", slot: 3 },
];

export function TrendChart({ trend, anomalies }: { trend: TrendPoint[]; anomalies: InsightAnomaly[] }) {
  const [pick, setPick] = useState<number | null>(null);
  if (trend.length === 0 || trendIsEmpty(trend)) {
    return <ChartFrame title="Six-month trend" showTitle={false} summary="" empty="No posted sales or expenses in the last six months." />;
  }
  const columns = trendColumns(trend, anomalies);
  const scale = niceScale(columns.flatMap((column) => [column.revenue, column.expenses, column.net]));
  const active = Math.min(pick ?? columns.length - 1, columns.length - 1);
  const current = columns[active];

  return <ChartFrame title="Six-month trend" showTitle={false} summary={trendSummary(columns)} table={trendTable(columns)}>
    <SeriesPlot xKey="label" series={TREND_SERIES} domain={[scale.min, scale.max]} ticks={scale.ticks} formatTick={compactMoney}
      data={columns.map((column) => ({
        label: `${shortMonth(column.point.month)}${column.point.partial ? "*" : ""}`, revenue: column.revenue, expenses: column.expenses, net: column.net,
      }))}
      markers={columns.flatMap((column, index) => (column.anomalies.length ? [{ index, text: column.anomalies.length > 1 ? String(column.anomalies.length) : "!" }] : []))}
      active={active} onActive={setPick} label="Six-month trend chart. The left and right arrow keys read each month." />
    <ChartKey series={TREND_SERIES} markers="Flagged item" />
    {trend.some((point) => point.partial) && <p className="ins-footnote">* Month to date.</p>}
    <ChartReadout label={`${periodLabel(current.point.month)}${current.point.partial ? " (to date)" : ""}`} items={[
      { label: "Sales", value: money(current.point.revenue) },
      { label: "Expenses", value: money(current.point.expenses) },
      { label: "Net result", value: money(current.point.net), tone: redIfNegative(current.net) },
      ...(current.anomalies.length ? [{ label: "Flagged", value: `${current.anomalies.length} ${current.anomalies.length === 1 ? "item" : "items"}` }] : []),
    ]} />
    {current.anomalies.map((anomaly) => <p key={anomaly.id} className="ins-reason"><span className="ins-flag" aria-hidden="true" /><span><strong>{anomaly.subject}.</strong> {anomaly.reason}</span></p>)}
  </ChartFrame>;
}
