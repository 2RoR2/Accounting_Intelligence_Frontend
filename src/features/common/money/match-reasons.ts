/**
 * Bank-match evidence in words (deep audit 2026-11-29: the review dialog showed "EXACT_AMOUNT, CURRENCY_MATCH, ...").
 * The backend proposes candidates with these codes (services/routes/bank/routes.py); an unknown code is shown as
 * lower-case words so nothing is hidden.
 */
const REASONS: Record<string, string> = {
  EXACT_AMOUNT: "same amount",
  CURRENCY_MATCH: "same currency",
  REFERENCE_MATCH: "reference matches",
  DIRECTION_MATCH: "money in/out matches",
};

export function matchReasonText(codes: readonly string[] | null | undefined, empty: string): string {
  const words = (codes ?? []).map((code) => REASONS[code] ?? code.toLowerCase().replaceAll("_", " ")).filter(Boolean);
  if (!words.length) return empty;
  const text = words.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
