import type { ChartTable } from "@/components/common/charts/types";
import { fixed, formatDate, formatDayMonth, formatMoney, formatMonthLong, formatMonthShort, formatNumber, formatPercent, isoMonth, NOT_AVAILABLE } from "@/lib/format";
import { WORKSPACE_PAGES } from "@/lib/constants/routes";
import type {
  CommentaryFact, ForecastHorizon, Horizon, InsightAnomaly, InsightsForecast, SpendRow, SpendSection, TrendPoint,
  WeeklyForecast, WeeklyItem, WeeklyView,
} from "./insights-api";

/** Pure helpers behind the Insights charts: periods, windows, scales and geometry. No figure is invented here. */

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isPeriod = (value: string) => PERIOD.test(value);

/** The current month in Kuala Lumpur, as YYYY-MM. */
export function currentPeriod(now: Date = new Date()): string {
  return isoMonth(now);
}

export function shiftPeriod(period: string, delta: number): string {
  const [year, month] = period.split("-").map(Number);
  const index = year * 12 + (month - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function periodLabel(period: string): string {
  return isPeriod(period) ? formatMonthLong(period, period) : period;
}

export function shortMonth(month: string): string {
  return isPeriod(month) ? formatMonthShort(month, month) : month;
}

/**
 * An in-app link for a path the API gave. Report paths (`/reports/profit-and-loss?...`) open the Reports page,
 * because its tabs are not separate routes; other paths are used only when they name a page this role can open.
 * Absolute and protocol-relative addresses are never followed. `base` is `/workspace` or `/company`.
 */
export function resolveHref(href: string | null | undefined, base: string): string | null {
  if (!href || !/^\/(?![/\\])[^\s]*$/.test(href)) return null;
  const [path] = href.split(/[?#]/);
  const [first, second] = path.split("/").filter(Boolean);
  if (!first) return null;
  const area = base.replace("/", "");
  if (["workspace", "company", "admin"].includes(first)) {
    return first === area && WORKSPACE_PAGES[area]?.has(second ?? "") ? path : null;
  }
  if (first === "reports") return reportTabHref(base, second, href);
  return WORKSPACE_PAGES[area]?.has(first) ? `${base}/${path.split("/").filter(Boolean).slice(0, 2).join("/")}` : null;
}

/**
 * The Reports tab an API report path names (audit 2026-11-29: every Insights figure opened the plain Reports page, so a
 * reader landed on whatever tab was first instead of the report behind the figure). The tabs keep their own dates.
 */
function reportTabHref(base: string, report: string | undefined, href: string): string {
  const query = new URLSearchParams(href.split("?")[1]?.split("#")[0] ?? "");
  const ageing = query.get("type") === "payables" ? "payables-ageing" : "receivables-ageing";
  const tab = report === "profit-and-loss" || report === "balance-sheet" || report === "general-ledger" || report === "tax-summary"
    ? report : report === "ageing" ? ageing : null;
  if (!tab) return `${base}/reports?view=catalog`;
  // Each core report is its own page now (audit R2), so the figure's dates are carried too.
  const next = new URLSearchParams({ view: tab });
  for (const key of ["asOf", "fromDate", "toDate"]) {
    const value = query.get(key);
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) next.set(key, value);
  }
  return `${base}/reports?${next}`;
}

export type Scale = { min: number; max: number; ticks: number[] };

/** A rounded axis that always includes zero, so a negative balance is drawn below the line. */
export function niceScale(values: number[], wanted = 4): Scale {
  const finite = values.filter(Number.isFinite);
  const low = Math.min(0, ...finite);
  const high = Math.max(0, ...finite);
  if (high === low) return { min: 0, max: 1, ticks: [0, 1] };
  const rough = (high - low) / wanted;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rough) ?? 10 * magnitude;
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = min; value <= max + step / 2; value += step) ticks.push(Math.abs(value) < step / 1e6 ? 0 : Number(fixed(value, 6)));
  return { min, max, ticks };
}

/** "RM 1.2K" for a chart axis (plan 5: axis labels may be shortened; the read-out keeps the full figure). */
export function compactMoney(value: number): string {
  return formatMoney(value, { compact: true });
}

/* ---------- cash forecast ---------- */

/** The horizon each due-date bucket belongs to. "After 90 days" is on no chart. */
const BUCKET_HORIZON: Record<string, Horizon> = { overdue: 30, d1_30: 30, d31_60: 60, d61_90: 90 };
const BUCKET_SHORT: Record<string, string> = { overdue: "Past due", d1_30: "1–30 d", d31_60: "31–60 d", d61_90: "61–90 d" };

export function horizonFor(forecast: InsightsForecast, days: Horizon): ForecastHorizon | null {
  return forecast.horizons.find((horizon) => horizon.days === days) ?? null;
}

export type ForecastColumn = {
  key: string;
  label: string;
  /** The backend's wording, for the selected-column readout and screen readers. */
  title: string;
  receivables: string | null;
  payables: string | null;
  receivableCount: number | null;
  payableCount: number | null;
  /** The projected balance at the end of this column, only where the backend supplies one. */
  balance: string | null;
};

/**
 * Columns for the cash chart: today's balance first, then each due-date bucket inside the horizon. A projected
 * balance exists only at the end of the 30, 60 and 90 day horizons (the backend's own figures), so past-due items
 * carry bars but no balance point: they are part of the 30 day balance.
 */
export function forecastColumns(forecast: InsightsForecast, days: Horizon): ForecastColumn[] {
  const columns: ForecastColumn[] = [];
  if (forecast.openingBalance !== null && Number.isFinite(Number(forecast.openingBalance))) {
    columns.push({
      key: "opening", label: "Now", title: "Bank and cash balance today", receivables: null, payables: null,
      receivableCount: null, payableCount: null, balance: forecast.openingBalance,
    });
  }
  const endOfBucket: Record<string, number> = { d1_30: 30, d31_60: 60, d61_90: 90 };
  for (const bucket of forecast.buckets) {
    const horizon = BUCKET_HORIZON[bucket.key];
    if (horizon === undefined || horizon > days) continue;
    const balance = endOfBucket[bucket.key] ? horizonFor(forecast, endOfBucket[bucket.key] as Horizon)?.projectedBalance ?? null : null;
    columns.push({
      key: bucket.key, label: BUCKET_SHORT[bucket.key] ?? bucket.label, title: bucket.label,
      receivables: bucket.receivables, payables: bucket.payables,
      receivableCount: bucket.receivableCount, payableCount: bucket.payableCount, balance,
    });
  }
  return columns;
}

const isZero = (value: string | null) => value === null || Number(value) === 0;

/** True when no open item has a recorded due date inside the window: nothing to chart beyond today's balance. */
export function forecastIsEmpty(forecast: InsightsForecast, days: Horizon): boolean {
  return forecastColumns(forecast, days).every((column) => column.key === "opening" || (isZero(column.receivables) && isZero(column.payables)));
}

/** " (3 bills)" after an amount; nothing when the API gave no count. */
export const plural = (count: number | null, one: string) => (count === null ? "" : ` (${count} ${one}${count === 1 ? "" : "s"})`);

/** The one sentence over the forecast chart, from the API's own figures. */
export function forecastSummary(forecast: InsightsForecast, days: Horizon): string {
  const end = horizonFor(forecast, days)?.projectedBalance;
  const figures = [
    forecast.openingBalance !== null ? `${formatMoney(forecast.openingBalance)} now` : null,
    end ? `${formatMoney(end)} at the end` : null,
  ].filter(Boolean).join(", ");
  return `Projected cash over the next ${days} days from recorded due dates${figures ? `: ${figures}` : ""}.`;
}

export function forecastTable(columns: ForecastColumn[], days: Horizon): ChartTable {
  return {
    caption: `Cash forecast, next ${days} days`,
    columns: [{ label: "Period" }, { label: "Receivables due", numeric: true }, { label: "Payables due", numeric: true }, { label: "Projected cash", numeric: true }],
    rows: columns.map((column) => [
      column.title,
      column.receivables === null ? NOT_AVAILABLE : `${formatMoney(column.receivables)}${plural(column.receivableCount, "invoice")}`,
      column.payables === null ? NOT_AVAILABLE : `${formatMoney(column.payables)}${plural(column.payableCount, "bill")}`,
      column.balance === null ? "Counted in the 30-day figure" : formatMoney(column.balance),
    ]),
  };
}

/* ---------- the thirteen-week forecast and its what-ifs (FE-07) ---------- */

/** Whole sen, so nothing here adds up in floating point. */
export type Sen = bigint;
export function toSen(value: string): Sen {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("Not an amount.");
  const size = BigInt(match[2]) * 100n + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -size : size;
}
export function fromSen(value: Sen): string {
  const size = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${size / 100n}.${String(size % 100n).padStart(2, "0")}`;
}
export const senMoney = (value: Sen) => formatMoney(fromSen(value));
/** For placing a mark only. */
export const senNumber = (value: Sen) => Number(fromSen(value));

export const CUSTOMER_DELAY = 30;
export const SUPPLIER_DELAY = 14;
/** What the person is trying. It lives in the page's memory and is never sent or stored. */
export type Scenario = { lateCustomers: readonly string[]; laterSuppliers: readonly string[]; leftOut: readonly string[] };
export const NO_CHANGES: Scenario = { lateCustomers: [], laterSuppliers: [], leftOut: [] };
export const hasChanges = (scenario: Scenario) => scenario.lateCustomers.length + scenario.laterSuppliers.length + scenario.leftOut.length > 0;

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

/** Index 0 to 12 of the week a date falls in: a past date counts in the first, and one after the last is null (FC-01). */
export function weekIndex(asOf: string, date: string, weeks: number): number | null {
  const index = Math.floor((Date.parse(date) - Date.parse(asOf)) / DAY_MS / 7);
  return index < 0 ? 0 : index < weeks ? index : null;
}

type Dates = { on: string | null; early: string | null; late: string | null };

function recordedDates(item: WeeklyItem, view: WeeklyView): Dates {
  return view === "committed" ? { on: item.dueDate, early: null, late: null } : { on: item.expectedDate, early: item.earlyDate, late: item.lateDate };
}

/**
 * The dates with the person's changes, or null when the item is left out. A delay counts from the recorded due date in
 * both views, so it replaces the usual lateness instead of adding to it. A regular bill not yet billed has no due date;
 * its delay counts from its usual bill day, and only the payment-history view has it.
 */
function changedDates(item: WeeklyItem, view: WeeklyView, scenario: Scenario): Dates | null {
  if (scenario.leftOut.includes(item.id)) return null;
  const dates = recordedDates(item, view);
  const chosen = item.direction === "in" ? scenario.lateCustomers : scenario.laterSuppliers;
  if (dates.on === null || item.partyKey === null || !chosen.includes(item.partyKey)) return dates;
  const on = addDays(item.dueDate ?? dates.on, item.direction === "in" ? CUSTOMER_DELAY : SUPPLIER_DELAY);
  return { on, early: on, late: on };
}

export type WeekItem = { item: WeeklyItem; date: string; leftOut: boolean; moved: boolean };
export type WeekColumn = {
  week: number; from: string; to: string;
  /** "05 Jan", the first day: the axis label, different for every week. */
  label: string;
  /** "05 Jan to 11 Jan 2027". */
  title: string;
  moneyIn: Sen; moneyOut: Sen; closing: Sen; low: Sen | null; high: Sen | null;
  /** The closing balance without the person's changes: the backend's own figure. */
  recorded: Sen;
  items: WeekItem[];
};
export type WeeklyPicture = { view: WeeklyView; columns: WeekColumn[]; later: { moneyIn: Sen; moneyOut: Sen; count: number } };

/**
 * One view of the forecast with the person's changes. Every figure starts as the backend's own and only the changed
 * items are taken off one week and put on another, so with no changes the page shows exactly what the backend sent.
 */
export function weeklyPicture(forecast: WeeklyForecast, view: WeeklyView, scenario: Scenario): WeeklyPicture {
  const line = forecast.lines[view];
  const weeks = line.buckets.length;
  const at = (date: string | null) => (date === null ? null : weekIndex(forecast.asOf, date, weeks));
  const later = { moneyIn: toSen(line.later.moneyIn), moneyOut: toSen(line.later.moneyOut), count: line.later.count };
  const flows = line.buckets.map((bucket) => ({ moneyIn: toSen(bucket.moneyIn), moneyOut: toSen(bucket.moneyOut), low: 0n, high: 0n, items: [] as WeekItem[] }));

  for (const item of forecast.items) {
    const before = recordedDates(item, view);
    if (before.on === null) continue; // on neither the weeks nor "later"
    const after = changedDates(item, view, scenario);
    const amount = toSen(item.amount);
    const incoming = item.direction === "in";
    const flow = incoming ? "moneyIn" : "moneyOut";
    const moved = after !== null && after.on !== before.on;
    const shown = at(after ? after.on : before.on);
    if (shown !== null) flows[shown].items.push({ item, date: (after ?? before).on!, leftOut: after === null, moved });
    if (after !== null && !moved && after.early === before.early && after.late === before.late) continue;

    const place = (dates: Dates, sign: bigint) => {
      const week = at(dates.on);
      const target = week === null ? later : flows[week];
      target[flow] += sign * amount;
      if (week === null) later.count += Number(sign);
      // Least cash: customers late and bills early. Most: the other way round (FC-01).
      const signed = incoming ? sign * amount : -sign * amount;
      const low = at(incoming ? dates.late : dates.early);
      const high = at(incoming ? dates.early : dates.late);
      if (low !== null) flows[low].low += signed;
      if (high !== null) flows[high].high += signed;
    };
    place(before, -1n);
    if (after !== null) place(after, 1n);
  }

  let closing = toSen(forecast.openingBalance);
  let lowShift = 0n;
  let highShift = 0n;
  return {
    view, later,
    columns: line.buckets.map((bucket, index) => {
      const flow = flows[index];
      closing += flow.moneyIn - flow.moneyOut;
      lowShift += flow.low;
      highShift += flow.high;
      return {
        week: bucket.week, from: bucket.from, to: bucket.to, label: formatDayMonth(bucket.from),
        title: `${formatDayMonth(bucket.from)} to ${formatDate(bucket.to)}`,
        moneyIn: flow.moneyIn, moneyOut: flow.moneyOut, closing,
        low: bucket.closingLow === null ? null : toSen(bucket.closingLow) + lowShift,
        high: bucket.closingHigh === null ? null : toSen(bucket.closingHigh) + highShift,
        recorded: toSen(bucket.closingBalance),
        items: flow.items.sort((a, b) => {
          const size = toSen(b.item.amount) - toSen(a.item.amount);
          return size > 0n ? 1 : size < 0n ? -1 : a.item.id.localeCompare(b.item.id);
        }),
      };
    }),
  };
}

export type LowWeek = { index: number; shortfall: Sen; openingBelow: boolean };
/** The first week that closes strictly under the minimum: the backend's rule, on the figures shown. */
export function firstLowWeek(picture: WeeklyPicture, opening: string, minimum: Sen | null): LowWeek | null {
  if (minimum === null) return null;
  const index = picture.columns.findIndex((column) => column.closing < minimum);
  return index < 0 ? null : { index, shortfall: minimum - picture.columns[index].closing, openingBelow: toSen(opening) < minimum };
}

/** A typed minimum: null when empty, "invalid" for anything but zero or more ringgit with at most two decimals. */
export function readMinimum(typed: string): Sen | null | "invalid" {
  const plain = typed.replace(/^\s*RM/i, "").replace(/\s/g, "");
  if (!plain) return null;
  return /^(\d{1,12}|\d{1,3}(,\d{3}){1,3})(\.\d{1,2})?$/.test(plain) ? toSen(plain.replace(/,/g, "")) : "invalid";
}

export type Party = { key: string; name: string };
/** The customers or suppliers with an item in this view, by name. */
export function weeklyParties(forecast: WeeklyForecast, direction: "in" | "out", view: WeeklyView): Party[] {
  const names = new Map<string, string>();
  for (const item of forecast.items) {
    if (item.direction === direction && item.partyKey && recordedDates(item, view).on && !names.has(item.partyKey)) {
      names.set(item.partyKey, item.party ?? "No name recorded");
    }
  }
  return [...names].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

export const weeklyIsEmpty = (picture: WeeklyPicture) => picture.columns.every((column) => column.items.length === 0);

export function weeklySummary(forecast: WeeklyForecast, picture: WeeklyPicture, low: LowWeek | null, minimum: Sen | null): string {
  const basis = picture.view === "committed" ? "On recorded due dates" : "On payment history";
  const end = picture.columns[picture.columns.length - 1];
  const start = `${basis}, the bank and cash balance goes from ${formatMoney(forecast.openingBalance)} on ${formatDate(forecast.asOf)} to a projected ${senMoney(end.closing)} on ${formatDate(forecast.lastDay)}.`;
  if (minimum === null) return start;
  return low ? `${start} It first closes under your minimum in the week of ${formatDate(picture.columns[low.index].from)}.` : `${start} No week closes under your minimum.`;
}

export function weeklyTable(picture: WeeklyPicture, changed: boolean, low: LowWeek | null): ChartTable {
  const banded = picture.view === "expected";
  return {
    caption: `Cash forecast by week, ${banded ? "on payment history" : "on recorded due dates"}${changed ? ", with your changes" : ""}`,
    columns: [
      { label: "Week" }, { label: "Money in", numeric: true }, { label: "Money out", numeric: true }, { label: "Closing balance", numeric: true },
      ...(banded ? [{ label: "Usual range, low", numeric: true }, { label: "Usual range, high", numeric: true }] : []),
      ...(changed ? [{ label: "Without your changes", numeric: true }] : []),
    ],
    rows: picture.columns.map((column, index) => [
      `${column.title}${low?.index === index ? " (first under your minimum)" : ""}`,
      senMoney(column.moneyIn), senMoney(column.moneyOut), senMoney(column.closing),
      ...(banded ? [column.low, column.high].map((value) => (value === null ? NOT_AVAILABLE : senMoney(value))) : []),
      ...(changed ? [senMoney(column.recorded)] : []),
    ]),
  };
}

const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** What the figures rest on, as sentences under the chart. The two rules in the middle are FC-01's own limits. */
export function weeklyBasis(forecast: WeeklyForecast, picture: WeeklyPicture): string[] {
  const { basis, noDueDate } = forecast;
  const parties = (rule: WeeklyForecast["basis"]["customers"], one: string) => {
    const all = rule.own + rule.blend + rule.company + rule.none;
    return `${rule.company + rule.none} of ${counted(all, one)}`;
  };
  const left = (totals: { moneyIn: Sen; moneyOut: Sen }) => `${senMoney(totals.moneyIn)} in and ${senMoney(totals.moneyOut)} out`;
  return [
    `Bank and cash today, ${counted(basis.openInvoices, "open invoice")} and ${counted(basis.openBills, "open bill")}. Items already past due count in the first week.`,
    `Payment history rests on ${counted(basis.settledInvoices, "settled invoice")} and ${counted(basis.settledBills, "settled bill")}, and adds ${counted(basis.regularBillsNotBilled, "regular bill")} not yet billed. ${parties(basis.customers, "customer")} and ${parties(basis.suppliers, "supplier")} have no history of their own, so the company-wide figure is used.`,
    "A regular bill counts as cash out on its usual bill day, not its usual payment day. Lateness uses the day a payment was entered, not the day it was paid.",
    ...(noDueDate.count ? [`Not on the chart, because no due date is recorded: ${left({ moneyIn: toSen(noDueDate.moneyIn), moneyOut: toSen(noDueDate.moneyOut) })}.`] : []),
    ...(picture.later.count ? [`Not on the chart, because it falls after ${formatDate(forecast.lastDay)}: ${left(picture.later)}.`] : []),
  ];
}

/* ---------- spend ---------- */

export function spendIsEmpty(section: SpendSection): boolean {
  return section.items.every((row) => !(Number(row.amount) > 0));
}

/** The API's order (largest first, "other" last), with zero and negative rows dropped. */
export function spendRows(section: SpendSection): SpendRow[] {
  return section.items.filter((row) => Number(row.amount) > 0);
}

export function percent(share: string | null): string | null {
  if (share === null || !Number.isFinite(Number(share))) return null;
  return formatPercent(share);
}

/** "Purchases is the largest category, at RM 11,605.50 (58.4% of spend)." The API's order is largest first, "Other" last. */
export function spendSummary(rows: SpendRow[], what: "supplier" | "category"): string {
  const top = rows.find((row) => !row.isOther);
  if (!top) return `Spend is not split by ${what} for this month.`;
  const share = percent(top.share);
  return `${top.name} is the largest ${what}, at ${formatMoney(top.amount)}${share ? ` (${share} of spend)` : ""}.`;
}

export function spendTable(rows: SpendRow[], caption: string, first: "Supplier" | "Category"): ChartTable {
  const counted = rows.some((row) => row.entries !== null);
  return {
    caption,
    columns: [{ label: first }, { label: "Amount", numeric: true }, { label: "Share of spend", numeric: true }, ...(counted ? [{ label: "Entries", numeric: true }] : [])],
    rows: rows.map((row) => [
      row.name, formatMoney(row.amount), percent(row.share) ?? NOT_AVAILABLE, ...(counted ? [row.entries === null ? NOT_AVAILABLE : String(row.entries)] : []),
    ]),
  };
}

/* ---------- trend ---------- */

export type TrendColumn = { point: TrendPoint; revenue: number; expenses: number; net: number; anomalies: InsightAnomaly[] };

/** Only whole-month anomalies are marked on the trend; a supplier anomaly is listed as a text row instead. */
export const isMonthAnomaly = (anomaly: InsightAnomaly) => anomaly.kind === "month";

export function trendColumns(trend: TrendPoint[], anomalies: InsightAnomaly[]): TrendColumn[] {
  return trend.map((point) => ({
    point,
    revenue: Number(point.revenue),
    expenses: Number(point.expenses),
    net: Number(point.net),
    anomalies: anomalies.filter((anomaly) => isMonthAnomaly(anomaly) && anomaly.month === point.month),
  }));
}

export function trendIsEmpty(trend: TrendPoint[]): boolean {
  return trend.every((point) => Number(point.revenue) === 0 && Number(point.expenses) === 0 && Number(point.net) === 0);
}

/** Anomalies with no marker on the chart: supplier anomalies, and month anomalies outside the plotted months. */
export function unplottedAnomalies(trend: TrendPoint[], anomalies: InsightAnomaly[]): InsightAnomaly[] {
  const months = new Set(trend.map((point) => point.month));
  return anomalies.filter((anomaly) => !isMonthAnomaly(anomaly) || !anomaly.month || !months.has(anomaly.month));
}

const monthName = (point: TrendPoint) => `${periodLabel(point.month)}${point.partial ? " (to date)" : ""}`;

/**
 * The one sentence over the trend chart: the best and the worst month, and how many flags are marked. A month still
 * running is left out of the comparison: it would nearly always be the lowest.
 */
export function trendSummary(columns: TrendColumn[]): string {
  const flags = columns.reduce((total, column) => total + column.anomalies.length, 0);
  const marked = `${flags} flagged ${flags === 1 ? "item is" : "items are"} marked`;
  const full = columns.filter((column) => !column.point.partial);
  const compared = full.length ? full : columns;
  const best = compared.reduce((a, b) => (b.net > a.net ? b : a));
  const worst = compared.reduce((a, b) => (b.net < a.net ? b : a));
  const at = (column: TrendColumn) => `${formatMoney(column.point.net)} in ${monthName(column.point)}`;
  if (best.net === worst.net) return `Net result was ${at(best)}; ${marked}.`;
  return `${compared.length < columns.length ? "Of the full months, net result" : "Net result"} was highest at ${at(best)} and lowest at ${at(worst)}; ${marked}.`;
}

export function trendTable(columns: TrendColumn[]): ChartTable {
  const flagged = columns.some((column) => column.anomalies.length > 0);
  return {
    caption: `Sales, expenses and net result, last ${columns.length} ${columns.length === 1 ? "month" : "months"}`,
    columns: [
      { label: "Month" }, { label: "Sales", numeric: true }, { label: "Expenses", numeric: true }, { label: "Net result", numeric: true },
      ...(flagged ? [{ label: "Flagged" }] : []),
    ],
    rows: columns.map((column) => [
      monthName(column.point), formatMoney(column.point.revenue), formatMoney(column.point.expenses), formatMoney(column.point.net),
      ...(flagged ? [column.anomalies.map((anomaly) => anomaly.reason).join(" ") || "None"] : []),
    ]),
  };
}

/** A fact's value as the backend wrote it into the text (`display`), else formatted from its unit. */
export function formatFact(fact: Pick<CommentaryFact, "value" | "unit"> & { display?: string | null }): string {
  if (fact.display) return fact.display;
  const number = Number(fact.value);
  const unit = (fact.unit ?? "").toLowerCase();
  if (!Number.isFinite(number)) return fact.value;
  if (["myr", "rm", "currency", "money"].includes(unit)) {
    return formatMoney(number);
  }
  if (unit === "%" || unit === "percent") return formatPercent(number);
  const plain = formatNumber(number);
  return unit === "days" ? `${plain} days` : plain;
}
