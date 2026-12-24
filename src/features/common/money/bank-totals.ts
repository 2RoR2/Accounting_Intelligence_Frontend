import { currencyCode } from "@/lib/format";

/** UI-11: what the bank screens total and order. Decimal text in, decimal text out: no figure becomes a float. */
export interface CurrencyTotals {
  currency: string;
  moneyIn: string;
  moneyOut: string;
  net: string;
}

const DECIMAL = /^-?\d+(?:\.\d+)?$/;

/** The exact sum of decimal strings, with at least two decimals. Anything that is not a decimal adds nothing. */
export function sumDecimals(values: Array<string | null | undefined>): string {
  const parts = values.filter((value): value is string => !!value && DECIMAL.test(value)).map((value) => value.split("."));
  const places = Math.max(2, ...parts.map(([, fraction = ""]) => fraction.length));
  const total = parts.reduce((sum, [whole, fraction = ""]) => sum + BigInt(whole + fraction.padEnd(places, "0")), 0n);
  const digits = String(total < 0n ? -total : total).padStart(places + 1, "0");
  return `${total < 0n ? "-" : ""}${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

/** One line per currency: ringgit first, then by code. Money out is added by size, whichever sign it has. */
export function bankTotals(rows: ReadonlyArray<{ direction: string; amount: string | null; currency?: string | null }>): CurrencyTotals[] {
  const codes = [...new Set(rows.map((row) => currencyCode(row.currency)))]
    .sort((a, b) => Number(b === "MYR") - Number(a === "MYR") || a.localeCompare(b));
  return (codes.length ? codes : ["MYR"]).map((currency) => {
    const own = rows.filter((row) => currencyCode(row.currency) === currency);
    const sizes = (direction: string) => own.filter((row) => row.direction === direction).map((row) => row.amount?.replace(/^-/, ""));
    const moneyIn = sumDecimals(sizes("money_in"));
    const moneyOut = sumDecimals(sizes("money_out"));
    const net = sumDecimals([moneyIn, /^[0.]+$/.test(moneyOut) ? moneyOut : `-${moneyOut}`]);
    return { currency, moneyIn, moneyOut, net };
  });
}

/** Newest posted date first; lines of one day keep their order, and lines with no date go last. */
export function newestFirst<T extends { postedDate?: string | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (b.postedDate ?? "").localeCompare(a.postedDate ?? ""));
}
