/**
 * UI-07: the one place that turns money, numbers and dates into text. Everything here runs on the `en-MY` locale's
 * own data (Intl), so the ringgit symbol, grouping, brackets and month names come from Unicode CLDR rather than
 * from strings typed by hand. ESLint (eslint.config.mjs) refuses `Intl.NumberFormat`, `Intl.DateTimeFormat`,
 * `toLocaleString`, `toFixed` and "RM "/"MYR " joined to a figure anywhere else in src/.
 *
 * The rules (plan, the formats decided on 17 December):
 * - Money shows "RM" on screen. A currency code shows only where currencies mix: any other currency always shows
 *   its code ("USD 1,250.00"), and `mixed: true` makes ringgit show "MYR" beside them.
 * - A negative has a minus sign on screens and brackets in statements, reports and exports a person reads
 *   (`style: "statement"`). Colour is only a cue: the sign or the brackets carry the meaning.
 * - A CSV file or an API value keeps a plain signed number and its code: `plainAmount`.
 * - One date format, "15 Dec 2026". An ISO date ("2026-12-15") appears only inside an input or a machine value:
 *   `isoDate`, `isoMonth`.
 *
 * Intl puts a no-break space between "RM" and the figure, so tests compare the parts (`moneyParts`), not typed
 * strings.
 */

export const LOCALE = "en-MY";
/** The companies' time zone: "today", a month and a time of day are read here. */
export const TIME_ZONE = "Asia/Kuala_Lumpur";
/** What a missing figure or date shows. */
export const NOT_AVAILABLE = "—";

export type Amount = string | number | bigint | null | undefined;
export type DateInput = string | number | Date | null | undefined;

// ---------------------------------------------------------------- formatters, made once per set of options

const numberFormats = new Map<string, Intl.NumberFormat>();
function numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(options);
  let format = numberFormats.get(key);
  if (!format) numberFormats.set(key, (format = new Intl.NumberFormat(LOCALE, options)));
  return format;
}
const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(options: Intl.DateTimeFormatOptions, locale = LOCALE): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(options);
  let format = dateFormats.get(key);
  if (!format) dateFormats.set(key, (format = new Intl.DateTimeFormat(locale, options)));
  return format;
}

// ---------------------------------------------------------------- numbers

const DECIMAL = /^[+-]?\d+(?:\.\d+)?$/;

/**
 * The value Intl formats, or null when there is no figure. A decimal string from the backend ("1234.50") goes to
 * Intl as it is, so it is never rounded through a binary float; anything else goes through Number.
 */
function figure(value: Amount): number | bigint | `${number}` | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = value.trim().replace(/^\+/, "");
  if (!text) return null;
  if (DECIMAL.test(text)) return text as `${number}`;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** A figure that rounds to zero at `digits` places, as 0, so it never shows "-RM 0.00". */
function withoutNegativeZero(value: number | bigint | `${number}`, digits: number): number | bigint | `${number}` {
  if (typeof value === "bigint") return value;
  return Math.abs(Number(value)) < 0.5 * 10 ** -digits ? 0 : value;
}

export interface NumberOptions {
  /** Exactly this many decimals. */
  fractionDigits?: number;
  minimumFractionDigits?: number;
  /** At most this many decimals (default 2 when neither this nor fractionDigits is given). */
  maximumFractionDigits?: number;
  /** "1.2K", "3.4M": for chart axes only, never for a figure a person checks. */
  compact?: boolean;
  /** "+5" for a change; a negative keeps its minus. */
  signed?: boolean;
  /** What a missing value shows (default "—"). */
  empty?: string;
}

function numberOptions(options: NumberOptions): Intl.NumberFormatOptions {
  const { fractionDigits, minimumFractionDigits, maximumFractionDigits, compact, signed } = options;
  const min = fractionDigits ?? minimumFractionDigits ?? 0;
  const max = Math.max(min, fractionDigits ?? maximumFractionDigits ?? 2);
  return {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    ...(compact ? { notation: "compact" as const } : {}),
    ...(signed ? { signDisplay: "exceptZero" as const } : {}),
  };
}

/** "1,234.5", "12", "1.2K". */
export function formatNumber(value: Amount, options: NumberOptions = {}): string {
  const number = figure(value);
  if (number === null) return options.empty ?? NOT_AVAILABLE;
  const intl = numberOptions(options);
  return numberFormat(intl).format(withoutNegativeZero(number, intl.maximumFractionDigits ?? 2));
}

/** A whole count with grouping: "1,250". */
export const formatCount = (value: Amount, empty?: string) => formatNumber(value, { fractionDigits: 0, empty });

export interface PercentOptions {
  /** The value is a ratio (0.961 is 96.1%) rather than a percentage (96.1). */
  ratio?: boolean;
  /** Decimals (default 1, dropped when zero: "96%", "96.1%"). */
  fractionDigits?: number;
  /** Always this many decimals ("96.0%"). */
  fixed?: boolean;
  /** "+2.5%" for a change. */
  signed?: boolean;
  empty?: string;
}

/** "96.1%". Accepts a percentage (96.1) or, with `ratio`, a ratio (0.961). */
export function formatPercent(value: Amount, options: PercentOptions = {}): string {
  const number = figure(value);
  if (number === null) return options.empty ?? NOT_AVAILABLE;
  const digits = options.fractionDigits ?? 1;
  const ratio = options.ratio ? Number(number) : Number(number) / 100;
  return numberFormat({
    style: "percent",
    minimumFractionDigits: options.fixed ? digits : 0,
    maximumFractionDigits: digits,
    ...(options.signed ? { signDisplay: "exceptZero" as const } : {}),
  }).format(Math.abs(ratio) < 0.5 * 10 ** -(digits + 2) ? 0 : ratio);
}

/** "12.3 KB", "1.2 MB" for a file size in bytes. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return NOT_AVAILABLE;
  if (bytes < 1024) return `${formatCount(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024, { fractionDigits: 1 })} KB`;
  return `${formatNumber(bytes / 1024 / 1024, { fractionDigits: 1 })} MB`;
}

// ---------------------------------------------------------------- money

export type MoneyStyle = "screen" | "statement";

export interface MoneyOptions {
  /** ISO code of the figure's currency (default MYR). "RM" is read as MYR. */
  currency?: string | null;
  /** "screen" (default): a minus sign. "statement": brackets, for statements, reports and exports a person reads. */
  style?: MoneyStyle;
  /** Currencies mix in this place: ringgit shows "MYR" like the codes beside it. */
  mixed?: boolean;
  /** "+RM 5.00" for a change; a negative keeps its minus. Screen style only. */
  signed?: boolean;
  /** Decimals (default: the currency's own, 2 for ringgit). */
  fractionDigits?: number;
  /** "RM 1.2K", "RM 1.23M": a chart axis or a pill, never a figure a person checks. Under 1,000 it is whole ringgit. */
  compact?: boolean;
  /** At most this many decimals in a compact figure (default 1). */
  maximumFractionDigits?: number;
  /** What a missing figure shows (default "—"). */
  empty?: string;
}

/** The ISO code for a currency name the backend or a form may send ("myr", "RM", " USD "). */
export function currencyCode(currency: string | null | undefined): string {
  const code = (currency ?? "").trim().toUpperCase();
  if (!code || code === "RM") return "MYR";
  return code;
}

function moneyFormat(code: string, options: MoneyOptions): Intl.NumberFormat {
  return numberFormat({
    style: "currency",
    currency: code,
    currencyDisplay: code === "MYR" && !options.mixed ? "symbol" : "code",
    currencySign: options.style === "statement" ? "accounting" : "standard",
    ...(options.signed && options.style !== "statement" ? { signDisplay: "exceptZero" as const } : {}),
    ...(options.compact ? { notation: "compact" as const, maximumFractionDigits: options.maximumFractionDigits ?? 1 } : {}),
    ...(options.fractionDigits !== undefined ? { minimumFractionDigits: options.fractionDigits, maximumFractionDigits: options.fractionDigits } : {}),
  });
}

/**
 * The parts of a money figure as the locale builds them: currency, minusSign, literal (the no-break space, or a
 * bracket), integer, group, decimal, fraction. Null when there is no figure. Tests and the dashboard's counter
 * read these.
 */
export function moneyParts(value: Amount, options: MoneyOptions = {}): Intl.NumberFormatPart[] | null {
  const number = figure(value);
  if (number === null) return null;
  const code = currencyCode(options.currency);
  if (!/^[A-Z]{3}$/.test(code)) return null;
  const whole = options.compact && Math.abs(Number(number)) < 1000;
  const format = moneyFormat(code, whole ? { ...options, compact: false, fractionDigits: 0 } : options);
  return format.formatToParts(withoutNegativeZero(whole ? Math.round(Number(number)) : number, format.resolvedOptions().maximumFractionDigits ?? 2));
}

/** "RM 1,234.50", "-RM 1,234.50", "(RM 1,234.50)" in a statement, "USD 1,234.50", "MYR 1,234.50" where codes mix. */
export function formatMoney(value: Amount, options: MoneyOptions = {}): string {
  const parts = moneyParts(value, options);
  if (parts) return parts.map((part) => part.value).join("");
  const number = figure(value);
  if (number === null) return options.empty ?? NOT_AVAILABLE;
  // A currency that is not an ISO code: its own name, then the figure.
  return `${(options.currency ?? "").trim()} ${formatNumber(number, { fractionDigits: options.fractionDigits ?? 2 })}`.trim();
}

/** True when the figures in one place are in more than one currency, so each must show its code. */
export function currenciesMix(currencies: Iterable<string | null | undefined>): boolean {
  return new Set([...currencies].map(currencyCode)).size > 1;
}

/**
 * A plain signed decimal for a CSV file or an API body: "-1234.50". No symbol, no grouping, no brackets; the
 * currency travels in its own column or field as a code.
 */
export function plainAmount(value: Amount, fractionDigits = 2): string {
  const number = figure(value);
  if (number === null) return "";
  return Number(number).toFixed(fractionDigits);
}

/** A number as a plain decimal for a machine: SVG coordinates, CSS lengths, query values. Never for a person. */
export function fixed(value: number, fractionDigits: number): string {
  return Number.isFinite(value) ? value.toFixed(fractionDigits) : "0";
}

// ---------------------------------------------------------------- dates

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const CALENDAR_MONTH = /^(\d{4})-(\d{2})$/;

/**
 * A Date and whether it is a calendar day or month. A date-only value ("2026-12-15") or a month ("2026-12") is a
 * day on the calendar, not an instant: it is formatted in UTC so it never shifts a day either way.
 */
function when(value: DateInput): { date: Date; calendar: boolean } | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : { date: value, calendar: false };
  if (typeof value === "number") return Number.isFinite(value) ? { date: new Date(value), calendar: false } : null;
  const text = value.trim();
  const day = CALENDAR_DAY.exec(text);
  if (day) {
    const date = new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])));
    return date.getUTCMonth() === Number(day[2]) - 1 ? { date, calendar: true } : null;
  }
  const month = CALENDAR_MONTH.exec(text);
  if (month) return Number(month[2]) >= 1 && Number(month[2]) <= 12 ? { date: new Date(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1)), calendar: true } : null;
  // The backend writes "2026-12-15 08:55:00+00:00"; not every browser reads the space.
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(text) ? text.replace(" ", "T") : text);
  return Number.isNaN(date.getTime()) ? null : { date, calendar: false };
}

function formatWhen(value: DateInput, options: Intl.DateTimeFormatOptions, empty: string, timeZone = TIME_ZONE): string {
  const parsed = when(value);
  if (!parsed) return empty;
  return dateFormat({ ...options, timeZone: parsed.calendar ? "UTC" : timeZone }).format(parsed.date);
}

/** "15 Dec 2026". The one date format. */
export const formatDate = (value: DateInput, empty = NOT_AVAILABLE, timeZone = TIME_ZONE) =>
  formatWhen(value, { day: "2-digit", month: "short", year: "numeric" }, empty, timeZone);

/** "15 Dec": inside a list whose year is already shown. */
export const formatDayMonth = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { day: "2-digit", month: "short" }, empty);

/** "Dec 2026" for "2026-12" or any date in it. */
export const formatMonth = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { month: "short", year: "numeric" }, empty);

/** "December 2026", for a heading. */
export const formatMonthLong = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { month: "long", year: "numeric" }, empty);

/** "Dec": a chart's month label, where the year is shown once. */
export const formatMonthShort = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { month: "short" }, empty);

/** "Dec 26": a narrow chart axis. */
export const formatMonthAxis = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { month: "short", year: "2-digit" }, empty);

/** "Tuesday, 15 December 2026", for the dashboard's greeting. */
export const formatLongDate = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { weekday: "long", day: "numeric", month: "long", year: "numeric" }, empty);

/** "15 Dec 2026, 4:55 pm" in the companies' time zone. */
export const formatDateTime = (value: DateInput, empty = NOT_AVAILABLE) =>
  formatWhen(value, { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }, empty);

/** "4:55 pm" in the companies' time zone, or `hour12: false` for "16:55" (a clock). */
export function formatTime(value: DateInput, { hour12 = true, timeZone = TIME_ZONE, empty = NOT_AVAILABLE }: { hour12?: boolean; timeZone?: string; empty?: string } = {}): string {
  return formatWhen(value, hour12 ? { hour: "numeric", minute: "2-digit", hour12: true } : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, empty, timeZone);
}

/** The parts of a date in a time zone as numbers (year, month 1 to 12, day, hour 0 to 23, minute). */
export function dateParts(value: Date = new Date(), timeZone = TIME_ZONE): { year: number; month: number; day: number; hour: number; minute: number } {
  const parts = dateFormat({ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }, "en-GB")
    .formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  return { year: part("year"), month: part("month"), day: part("day"), hour: part("hour") % 24, minute: part("minute") };
}

/** The hour of the day (0 to 23) in a time zone, for a greeting or a day-and-night picture. */
export const hourIn = (value: Date = new Date(), timeZone = TIME_ZONE) => dateParts(value, timeZone).hour;

const pad = (value: number) => String(value).padStart(2, "0");

/** "2026-12-15": the calendar day in a time zone, for an input or an API value. Never shown as text. */
export function isoDate(value: Date = new Date(), timeZone = TIME_ZONE): string {
  const { year, month, day } = dateParts(value, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** "2026-12": the calendar month in a time zone, for an input or an API value. Never shown as text. */
export function isoMonth(value: Date = new Date(), timeZone = TIME_ZONE): string {
  return isoDate(value, timeZone).slice(0, 7);
}

/** The browser's own time zone, or the companies' when it cannot tell. */
export function browserTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone || TIME_ZONE;
}

// ---------------------------------------------------------------- the backend's sentences

const TEXT_MONEY = /(-?)\bMYR\s?(-?)(\d[\d,]*(?:\.\d+)?)/g;
const TEXT_DAY = /(?<![\w-])(\d{4}-\d{2}-\d{2})(?![\w-])/g;
const TEXT_MONTH = /(?<![\w-])(\d{4}-(?:0[1-9]|1[0-2]))(?![\w-])/g;

/**
 * A sentence from the backend, as a person reads it: "MYR 1,320.00" becomes "RM 1,320.00" and "2026-11-18" becomes
 * "18 Nov 2026". Other currency codes stay, since a sentence that names one is about mixed currencies. Nothing
 * else changes, so a sentence still says what the backend said.
 */
export function readable(text: string | null | undefined): string {
  if (!text) return text ?? "";
  return text
    .replace(TEXT_MONEY, (_match, before: string, after: string, digits: string) => {
      const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
      return formatMoney(`${before || after ? "-" : ""}${digits.replace(/,/g, "")}`, { fractionDigits: decimals });
    })
    .replace(TEXT_DAY, (match) => formatDate(match, match))
    .replace(TEXT_MONTH, (match) => formatMonth(match, match));
}
