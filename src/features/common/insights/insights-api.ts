import { plainAmount } from "@/lib/format";
import { ApiError, get } from "@/lib/api/client";

/**
 * Insights contract (backend `GET /api/insights/overview` and `/commentary`, docs/api/insights-reports.md).
 *
 * Money arrives as two-decimal strings and is shown as received. Nothing on this page recalculates a figure: the
 * backend computes every number, and `normalize*` below only reshapes the response, turning anything missing or
 * malformed into `null` / an empty list so the page shows "Not available" rather than a made-up zero.
 */
export type Money = string;
export type Horizon = 30 | 60 | 90;
export const HORIZONS: readonly Horizon[] = [30, 60, 90];

export type ForecastBucket = {
  key: string;
  label: string;
  from: string | null;
  to: string | null;
  receivables: Money | null;
  payables: Money | null;
  receivableCount: number | null;
  payableCount: number | null;
};
/** Cumulative: the bank balance plus everything recorded as due by `days` (past-due items are in the first one). */
export type ForecastHorizon = {
  days: number;
  date: string | null;
  receivablesDue: Money | null;
  payablesDue: Money | null;
  projectedBalance: Money | null;
};
export type NoDueDate = { receivables: Money | null; payables: Money | null; receivableCount: number | null; payableCount: number | null; note: string | null };
export type InsightsForecast = {
  asOf: string;
  /** The backend's own wording for what this is: a projection from recorded due dates, not a prediction. */
  basis: string | null;
  openingBalance: Money | null;
  buckets: ForecastBucket[];
  horizons: ForecastHorizon[];
  /** Open items with no recorded due date. They are reported here and never placed on the timeline. */
  noDueDate: NoDueDate;
};
export type SpendRow = { key: string; name: string; amount: Money; share: string | null; entries: number | null; isOther: boolean };
export type SpendSection = { total: Money | null; items: SpendRow[] };
export type TrendPoint = { month: string; revenue: Money; expenses: Money; net: Money; partial: boolean };
export type InsightAnomaly = {
  id: string;
  kind: string;
  subject: string;
  metric: string | null;
  month: string | null;
  value: Money | null;
  direction: string | null;
  reason: string;
};
export type OwedLine = { total: Money; openItems: Money | null; overdue: Money | null; basis: string | null; note: string | null; overdueBasis: string | null };
export type InsightsOwed = { receivables: OwedLine; payables: OwedLine };

function owedLine(value: unknown): OwedLine | null {
  if (!isRecord(value)) return null;
  const total = decimal(value.total);
  return total === null ? null : {
    total, openItems: decimal(value.openItems), overdue: decimal(value.overdue),
    basis: text(value.basis), note: text(value.note), overdueBasis: text(value.overdueBasis),
  };
}

/** The shared owed block, or null from an older backend. */
export function normalizeOwed(value: unknown): InsightsOwed | null {
  if (!isRecord(value)) return null;
  const receivables = owedLine(value.receivables);
  const payables = owedLine(value.payables);
  return receivables && payables ? { receivables, payables } : null;
}

export type InsightsOverview = {
  period: string;
  asOf: string;
  currency: string;
  generatedAt: string | null;
  /** The primary "customers owe / we owe" figures, the same as the Dashboard and Business summary (audit #7). */
  owed: InsightsOwed | null;
  forecast: InsightsForecast;
  spendBySupplier: SpendSection;
  spendByCategory: SpendSection;
  trend: TrendPoint[];
  anomalies: InsightAnomaly[];
  anomalyMethod: string | null;
};

export type CommentaryFact = {
  id: string; label: string; value: string; unit: string | null; display: string | null; href: string | null;
  /** Only on a change between two periods: which way it went. Its `display` is then the size of the change, unsigned. */
  direction?: "up" | "down" | "flat";
};
export type CommentaryParagraph = { text: string; factIds: string[] };
export type Commentary = {
  paragraphs: CommentaryParagraph[];
  facts: CommentaryFact[];
  generatedAt: string | null;
  /** True when the backend wrote the text from a fixed template instead of the AI model. */
  fallback: boolean;
  fallbackReason: string | null;
  /** The backend's own one-line label for this text (an AI draft, or a template). */
  label: string | null;
  partialPeriod: boolean;
};
/** `off` means the AI features are switched off for this deployment: the commentary card is not shown at all. */
export type CommentaryResult = { status: "ready"; commentary: Commentary } | { status: "off" };

export function overviewPath(period: string) {
  return `/api/insights/overview?${new URLSearchParams({ period })}`;
}
export function commentaryPath(period: string) {
  return `/api/insights/commentary?${new URLSearchParams({ period })}`;
}

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const count = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const decimal = (value: unknown): Money | null => {
  if (typeof value === "number" && Number.isFinite(value)) return plainAmount(value);
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return value.trim();
  return null;
};

function spendSection(value: unknown): SpendSection {
  const raw = isRecord(value) ? value : {};
  return {
    total: decimal(raw.total),
    items: list(raw.items).flatMap((item, index): SpendRow[] => {
      if (!isRecord(item)) return [];
      const amount = decimal(item.amount);
      const name = text(item.name);
      if (amount === null || name === null) return [];
      return [{
        key: text(item.accountId) ?? `${name}-${index}`,
        name,
        amount,
        share: decimal(item.share),
        entries: count(item.entries),
        isOther: item.isOther === true,
      }];
    }),
  };
}

export function normalizeOverview(value: unknown): InsightsOverview | null {
  if (!isRecord(value)) return null;
  const forecast = isRecord(value.forecast) ? value.forecast : {};
  const noDueDate = isRecord(forecast.noDueDate) ? forecast.noDueDate : {};
  const trend = isRecord(value.trend) ? value.trend : {};
  return {
    period: text(value.period) ?? "",
    asOf: text(value.asOf) ?? text(forecast.asOf) ?? "",
    currency: text(value.currency) ?? "MYR",
    generatedAt: text(value.generatedAt),
    owed: normalizeOwed(value.owed),
    forecast: {
      asOf: text(forecast.asOf) ?? "",
      basis: text(forecast.basis),
      openingBalance: decimal(forecast.openingBalance),
      buckets: list(forecast.buckets).flatMap((item): ForecastBucket[] => {
        if (!isRecord(item)) return [];
        const key = text(item.key);
        return key ? [{
          key, label: text(item.label) ?? key, from: text(item.from), to: text(item.to),
          receivables: decimal(item.receivables), payables: decimal(item.payables),
          receivableCount: count(item.receivableCount), payableCount: count(item.payableCount),
        }] : [];
      }),
      horizons: list(forecast.horizons).flatMap((item): ForecastHorizon[] => {
        if (!isRecord(item)) return [];
        const days = count(item.days);
        return days === null ? [] : [{
          days, date: text(item.date), receivablesDue: decimal(item.receivablesDue),
          payablesDue: decimal(item.payablesDue), projectedBalance: decimal(item.projectedBalance),
        }];
      }),
      noDueDate: {
        receivables: decimal(noDueDate.receivables), payables: decimal(noDueDate.payables),
        receivableCount: count(noDueDate.receivableCount), payableCount: count(noDueDate.payableCount), note: text(noDueDate.note),
      },
    },
    spendBySupplier: spendSection(value.spendBySupplier),
    spendByCategory: spendSection(value.spendByCategory),
    trend: list(trend.months).flatMap((item): TrendPoint[] => {
      if (!isRecord(item)) return [];
      const month = text(item.month);
      const revenue = decimal(item.revenue);
      const expenses = decimal(item.expenses);
      const net = decimal(item.net);
      return month && revenue !== null && expenses !== null && net !== null
        ? [{ month, revenue, expenses, net, partial: item.partial === true }] : [];
    }),
    anomalies: list(value.anomalies).flatMap((item, index): InsightAnomaly[] => {
      if (!isRecord(item)) return [];
      const reason = text(item.reason);
      if (!reason) return [];
      return [{
        id: text(item.id) ?? `anomaly-${index}`,
        kind: text(item.kind) ?? "month",
        subject: text(item.subject) ?? "Flagged item",
        metric: text(item.metric),
        month: text(item.month),
        value: decimal(item.value),
        direction: text(item.direction),
        reason,
      }];
    }),
    anomalyMethod: text(value.anomalyMethod),
  };
}

export function normalizeCommentary(value: unknown): Commentary | null {
  if (!isRecord(value)) return null;
  const paragraphs = list(value.paragraphs).flatMap((item): CommentaryParagraph[] => {
    if (!isRecord(item)) return [];
    const body = text(item.text);
    return body ? [{ text: body, factIds: list(item.factIds).flatMap((id) => text(id) ?? []) }] : [];
  });
  const facts = list(value.facts).flatMap((item): CommentaryFact[] => {
    if (!isRecord(item)) return [];
    const id = text(item.id);
    const label = text(item.label);
    const raw = typeof item.value === "number" ? String(item.value) : text(item.value);
    return id && label && raw !== null
      ? [{
        id, label, value: raw, unit: text(item.unit), display: text(item.display), href: text(item.href),
        ...(item.direction === "up" || item.direction === "down" || item.direction === "flat" ? { direction: item.direction } : {}),
      }] : [];
  });
  return {
    paragraphs,
    facts,
    generatedAt: text(value.generatedAt),
    fallback: value.fallback === true,
    fallbackReason: text(value.fallbackReason),
    label: text(value.label),
    partialPeriod: value.partialPeriod === true,
  };
}

/** The backend answers 200 with a template and this reason when `AI_ASSIST` is off. */
export const AI_OFF_REASON = "ai_disabled";

/** Statuses a deployment without the insights routes (or with the AI features removed) answers with. */
export function commentaryIsOff(error: unknown): boolean {
  return error instanceof ApiError && [404, 501, 503].includes(error.status ?? 0);
}

/* ---------- the thirteen-week forecast (FE-07; backend `GET /api/agents/forecast`, docs/specs/FC-01.md) ---------- */

export const FORECAST_WEEKS = 13;
export type WeeklyView = "committed" | "expected";
export type WeeklyBucket = {
  week: number; from: string; to: string; moneyIn: Money; moneyOut: Money; closingBalance: Money;
  /** The balance between the quartiles of days late. Only the expected line has them. */
  closingLow: Money | null; closingHigh: Money | null;
};
export type WeeklyTotals = { moneyIn: Money; moneyOut: Money; count: number };
export type WeeklyLine = {
  buckets: WeeklyBucket[];
  /** Items dated after the last week. */
  later: WeeklyTotals;
  /** The backend's own reason for not showing this line first, such as "Not yet checked against actuals." */
  hiddenReason: string | null;
};
export type WeeklyItem = {
  id: string; source: string; direction: "in" | "out"; party: string | null; partyKey: string | null; documentNumber: string | null;
  amount: Money; dueDate: string | null; expectedDate: string | null; earlyDate: string | null; lateDate: string | null; note: string | null;
};
/** How many of the parties with open items rest on each rule: their own history, a blend, everyone's, or nothing. */
export type HabitBasis = { own: number; blend: number; company: number; none: number };
export type WeeklyForecast = {
  asOf: string; lastDay: string; openingBalance: Money; shownLine: WeeklyView; lines: Record<WeeklyView, WeeklyLine>;
  noDueDate: WeeklyTotals; items: WeeklyItem[];
  basis: {
    text: string | null; openInvoices: number; openBills: number; regularBillsNotBilled: number; settledInvoices: number; settledBills: number;
    customers: HabitBasis; suppliers: HabitBasis;
  };
};

export const FORECAST_PATH = "/api/agents/forecast";

/** Thrown inside `normalizeForecast` only: one unreadable field refuses the whole response. */
class Unreadable extends Error {}
const need = <T>(value: T | null): T => {
  if (value === null) throw new Unreadable();
  return value;
};
const sum2 = (value: unknown): Money => need(typeof value === "string" && /^-?\d+\.\d{2}$/.test(value) ? value : null);
const whole = (value: unknown): number => need(Number.isInteger(value) && (value as number) >= 0 ? (value as number) : null);
const day = (value: unknown): string => need(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null);
const maybeDay = (value: unknown): string | null => (value === null || value === undefined ? null : day(value));
const record = (value: unknown): Raw => need(isRecord(value) ? value : null);

function weeklyLine(value: unknown, banded: boolean): WeeklyLine {
  const raw = record(value);
  const later = record(raw.later);
  const buckets = list(raw.buckets).map((entry, index): WeeklyBucket => {
    const bucket = record(entry);
    if (bucket.week !== index + 1) throw new Unreadable();
    return {
      week: index + 1, from: day(bucket.from), to: day(bucket.to),
      moneyIn: sum2(bucket.moneyIn), moneyOut: sum2(bucket.moneyOut), closingBalance: sum2(bucket.closingBalance),
      closingLow: banded ? sum2(bucket.closingLow) : null, closingHigh: banded ? sum2(bucket.closingHigh) : null,
    };
  });
  if (buckets.length !== FORECAST_WEEKS) throw new Unreadable();
  return { buckets, later: { moneyIn: sum2(later.moneyIn), moneyOut: sum2(later.moneyOut), count: whole(later.count) }, hiddenReason: text(raw.hiddenReason) };
}

function weeklyItem(value: unknown): WeeklyItem {
  const raw = record(value);
  return {
    id: need(text(raw.id)), source: need(text(raw.source)), direction: need(raw.direction === "in" || raw.direction === "out" ? raw.direction : null),
    party: text(raw.party), partyKey: text(raw.partyKey), documentNumber: text(raw.documentNumber), amount: sum2(raw.amount),
    dueDate: maybeDay(raw.dueDate), expectedDate: maybeDay(raw.expectedDate), earlyDate: maybeDay(raw.earlyDate), lateDate: maybeDay(raw.lateDate),
    note: text(raw.note),
  };
}

const habitBasis = (value: unknown): HabitBasis => {
  const raw = record(value);
  return { own: whole(raw.own), blend: whole(raw.blend), company: whole(raw.company), none: whole(raw.none) };
};

/**
 * Unlike the overview, one unreadable figure, date or item refuses the whole forecast: a balance that quietly leaves an
 * item out would look right and be wrong.
 */
export function normalizeForecast(value: unknown): WeeklyForecast | null {
  try {
    const raw = record(value);
    const lines = record(raw.lines);
    const undated = record(raw.noDueDate);
    const basis = record(raw.basis);
    if (raw.kind !== "projection" || !Array.isArray(raw.items)) return null;
    return {
      asOf: day(raw.asOf), lastDay: day(raw.lastDay), openingBalance: sum2(raw.openingBalance),
      shownLine: raw.shownLine === "expected" ? "expected" : "committed",
      lines: { committed: weeklyLine(lines.committed, false), expected: weeklyLine(lines.expected, true) },
      noDueDate: { moneyIn: sum2(undated.moneyIn), moneyOut: sum2(undated.moneyOut), count: whole(undated.count) },
      items: raw.items.map(weeklyItem),
      basis: {
        text: text(basis.text), openInvoices: whole(basis.openInvoices), openBills: whole(basis.openBills),
        regularBillsNotBilled: whole(basis.regularBillsNotBilled), settledInvoices: whole(basis.settledInvoices), settledBills: whole(basis.settledBills),
        customers: habitBasis(basis.customers), suppliers: habitBasis(basis.suppliers),
      },
    };
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

async function mockModule() {
  return import("./insights-mock");
}
const mockEnabled = () => process.env.NEXT_PUBLIC_INSIGHTS_MOCK === "1";

export async function getInsightsOverview(period: string): Promise<InsightsOverview> {
  const raw = mockEnabled() ? (await mockModule()).mockOverview(period) : await get<unknown>(overviewPath(period));
  const overview = normalizeOverview(raw);
  if (!overview) throw new Error("The insights response was not in the expected shape.");
  return overview;
}

export async function getInsightsCommentary(period: string): Promise<CommentaryResult> {
  try {
    const raw = mockEnabled() ? (await mockModule()).mockCommentary(period) : await get<unknown>(commentaryPath(period));
    if (isRecord(raw) && (raw.enabled === false || raw.aiEnabled === false)) return { status: "off" };
    const commentary = normalizeCommentary(raw);
    if (!commentary) throw new Error("The commentary response was not in the expected shape.");
    if (commentary.fallback && commentary.fallbackReason === AI_OFF_REASON) return { status: "off" };
    return { status: "ready", commentary };
  } catch (error) {
    if (commentaryIsOff(error)) return { status: "off" };
    throw error;
  }
}

/** A read. The minimum and the what-ifs are worked out in the browser, so nothing a person tries is sent. */
export async function getForecast(): Promise<WeeklyForecast> {
  const raw = mockEnabled() ? (await mockModule()).mockForecast() : await get<unknown>(FORECAST_PATH);
  const forecast = normalizeForecast(raw);
  if (!forecast) throw new Error("The forecast response was not in the expected shape.");
  return forecast;
}
