/**
 * The dashboard's chart figures (UI-09), as the UI-17 parts take them: numbers only place the marks, and every figure
 * a person reads is the API's own decimal through `formatMoney`. Nothing here draws.
 */
import { niceScale, type Scale } from "@/features/common/insights/insights-data";
import type { ChartDatum, ChartRow, ChartTable, ReadoutItem } from "@/components/common/charts/types";
import { formatDate, formatDayMonth, formatMoney, formatMonth, formatMonthAxis, plainAmount } from "./format";

export type MoneyChart = {
  data: ChartDatum[];
  scale: Scale;
  table: ChartTable;
  summary: string;
  /** For each column, what the read-out under the chart says. */
  columns: Array<{ title: string; items: ReadoutItem[] }>;
};

type Options = { granularity: "day" | "week" | "month"; currency: string; periodLabel: string };
type PeriodRow = { period: string; income: string; netProfit: string };
export type CashRow = { key: string; moneyIn: number; moneyOut: number };

const money = (value: string, currency: string) => formatMoney(value, { currency, fractionDigits: 2 });
const axisLabel = (key: string, granularity: Options["granularity"]) =>
  (granularity === "month" ? formatMonthAxis(key.slice(0, 7), key) : formatDayMonth(key, key));
const fullLabel = (key: string, granularity: Options["granularity"]) =>
  (granularity === "month" ? formatMonth(key.slice(0, 7), key) : formatDate(key, key));
const by = (granularity: Options["granularity"]) => (granularity === "month" ? "by month" : "by day");

function build(keys: string[], values: number[], options: Options, summary: string, tableColumns: string[],
  cells: (index: number) => string[], items: (index: number) => ReadoutItem[]): MoneyChart {
  return {
    data: keys.map((key, index) => ({ label: axisLabel(key, options.granularity), value: values[index] })),
    scale: niceScale(values),
    summary,
    table: {
      caption: summary,
      columns: [{ label: options.granularity === "month" ? "Month" : "Day" }, ...tableColumns.map((label) => ({ label, numeric: true }))],
      rows: keys.map((key, index) => [fullLabel(key, options.granularity), ...cells(index)]),
    },
    columns: keys.map((key, index) => ({ title: fullLabel(key, options.granularity), items: items(index) })),
  };
}

export function incomeChart(rows: PeriodRow[], options: Options & { total: string | null }): MoneyChart {
  const summary = `${money(options.total ?? "0", options.currency)} of posted income, ${options.periodLabel.toLowerCase()}, ${by(options.granularity)}.`;
  return build(rows.map((row) => row.period), rows.map((row) => Number(row.income)), options, summary, ["Income"],
    (i) => [money(rows[i].income, options.currency)], (i) => [{ label: "Income", value: money(rows[i].income, options.currency) }]);
}

export function profitChart(rows: PeriodRow[], options: Options & { total: string | null }): MoneyChart {
  const summary = `Net result of ${money(options.total ?? "0", options.currency)}, ${options.periodLabel.toLowerCase()}, ${by(options.granularity)}. A loss is drawn below the line.`;
  return build(rows.map((row) => row.period), rows.map((row) => Number(row.netProfit)), options, summary, ["Net result"],
    (i) => [money(rows[i].netProfit, options.currency)],
    (i) => {
      const loss = rows[i].netProfit.startsWith("-");
      return [{ label: loss ? "Net loss" : "Net profit", value: money(rows[i].netProfit, options.currency), ...(loss ? { tone: "danger" as const } : {}) }];
    });
}

export function cashflowChart(rows: CashRow[], options: Options): MoneyChart {
  // Summed to the cent: two binary fractions can differ by a sliver that is not money.
  const net = rows.map((row) => plainAmount(row.moneyIn - row.moneyOut));
  const figures = (i: number) => [money(plainAmount(rows[i].moneyIn), options.currency), money(plainAmount(rows[i].moneyOut), options.currency), money(net[i], options.currency)];
  const summary = `Money in less money out, ${options.periodLabel.toLowerCase()}, ${by(options.granularity)}.`;
  return build(rows.map((row) => row.key), net.map(Number), options, summary, ["Money in", "Money out", "Net"], figures,
    (i) => {
      const [moneyIn, moneyOut, netText] = figures(i);
      return [{ label: "Money in", value: moneyIn }, { label: "Money out", value: moneyOut },
        { label: "Net", value: netText, ...(net[i].startsWith("-") ? { tone: "danger" as const } : {}) }];
    });
}

/** The Super Admin's processing status: how many documents are at each step. "Extracted" is every other one. */
export function statusRows(documents: Array<{ status: string }>): ChartRow[] {
  const count = (...statuses: string[]) => documents.filter((item) => statuses.includes(item.status)).length;
  const queued = count("QUEUED", "UPLOADED");
  const running = count("PROCESSING");
  const failed = count("FAILED");
  return ([["Queued", queued], ["Processing", running], ["Extracted", documents.length - queued - running - failed], ["Failed", failed]] as const)
    .map(([label, value]) => ({ key: label, label, value, valueText: String(value) }));
}
