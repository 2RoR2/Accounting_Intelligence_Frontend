/**
 * Number alignment rules shared by tables and money components (styles in src/styles/finance.css).
 *
 * Every amount, count, percentage and date in a column is right-aligned with tabular digits, so decimal points line
 * up; labels, names and account names stay left-aligned. `.num` is the one class that says "this is a number cell".
 */

/** The class every number cell and number header carries. */
export const NUM_CLASS = "num";

/** Column labels that hold figures: money, counts, percentages, days. */
const NUMERIC_LABEL =
  /\b(amount|total|totals|subtotal|balance|debit|credit|outstanding|paid|tax|sst|gst|net|gross|value|price|cost|qty|quantity|count|documents|entries|exceptions|variance|difference|change|share|rm|myr|days|late|income|expenses?|sales|purchases|profit|owed|unpaid|allocated|previous|ytd)\b/i;

/** Labels that look numeric but are text (references, names, statuses, dates). */
const TEXT_LABEL = /\b(number|no\.|ref|reference|name|account|contact|customer|supplier|company|status|type|date|description|memo|period|users)\b/i;

/** True when a column's label says it holds figures, so its header and cells are right-aligned. */
export function numericColumn(label: string): boolean {
  const text = label.trim();
  if (!text) return false;
  if (/%$|\bRM\b|\bMYR\b/i.test(text)) return true;
  if (TEXT_LABEL.test(text) && !/\b(amount|total|balance|debit|credit)\b/i.test(text)) return false;
  return NUMERIC_LABEL.test(text);
}

/** The class list for a money figure: tabular digits, never wrapped, signed colour when asked. */
export function moneyClass(value: number, { signed = false, className = "" }: { signed?: boolean; className?: string } = {}): string {
  const tone = signed && Number.isFinite(value) && value !== 0 ? (value < 0 ? " fin-negative" : " fin-positive") : "";
  return `money ${NUM_CLASS}${tone}${className ? ` ${className}` : ""}`;
}
