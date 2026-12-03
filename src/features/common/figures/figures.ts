/**
 * Bound figures inside AI text, shared by the Insights commentary and Ask AccordAI.
 *
 * The backend fills every number in an AI answer from the database and sends the same figures as a list (label, value,
 * link). These helpers only find where a figure's own display text already sits in the answer, so it can be drawn as a
 * pill that opens its source, and shorten how a pill reads. Nothing here calculates a figure: a pill always shows the
 * server's value (rounded for reading, with the exact value in its label), and text that is not a figure stays text.
 */

export type FigureRef = {
  id: string;
  label: string;
  /** The figure exactly as the server printed it into the text ("RM 2,006.00", "-RM 2,200.70", "6", "8.7%"). */
  display: string;
  href: string | null;
  /** The exact value for the tooltip and the figures table when it says more than `display` ("down RM 2,200.70"). */
  detail?: string;
};

const MONEY = /^(-)?RM\s?(\d{1,3}(?:,\d{3})*|\d+)(\.\d+)?$/;
const whole = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 });
const millions = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 2 });

/**
 * A pill's short reading of a figure: "RM 46,900.00" → "RM 46,900", "RM 2,006.40" → "RM 2,006",
 * "RM 1,234,567.00" → "RM 1.23M", "RM 70.50" stays (cents matter under RM 1,000). Anything else is shown as sent.
 */
export function shortFigure(display: string): string {
  const match = MONEY.exec(display.trim());
  if (!match) return display;
  const [, sign = "", digits, cents = ""] = match;
  const amount = Number(`${digits.replace(/,/g, "")}${cents}`);
  if (!Number.isFinite(amount)) return display;
  if (amount >= 1_000_000) return `${sign}RM ${millions.format(amount / 1_000_000)}M`;
  if (amount >= 1000 || !cents || /^\.0+$/.test(cents)) return `${sign}RM ${whole.format(Math.round(amount))}`;
  return `${sign}RM ${digits}${cents}`;
}

/** "-RM 2,200.70" → "RM 2,200.70", for places where an arrow or a word already gives the direction. */
export const unsigned = (display: string) => display.replace(/^-/, "");

/** Words that already say a change went down, so a signed amount after them would read twice ("fell by -RM 5"). */
const DOWN_WORDS = /\b(fell|fall|fallen|falling|down|dropped|drop|decreased?|decreasing|declined?|lower|less|lost|slipped|shrank|reduced?)\b/gi;
const UP_WORDS = /\b(rose|rise|risen|rising|up|increased?|increasing|grew|grow|higher|more|gained?|jumped|improved?)\b/gi;
const CLAUSE_BREAK = /[.,;:!?()]|\b(and|but|while|whereas|with)\b/gi;

function endOfLast(pattern: RegExp, text: string): number {
  let last = -1;
  for (const found of text.matchAll(pattern)) last = (found.index ?? 0) + found[0].length;
  return last;
}

/**
 * How a figure reads where it stands. A negative amount right after a "down" word in the same clause ("income fell
 * by -RM 2,200.70") drops its minus sign, because the word already says which way it went. Everywhere else, and
 * after an "up" word, the sign is kept exactly as the server sent it.
 */
export function figureInContext(display: string, before: string): string {
  if (!display.startsWith("-")) return display;
  const tail = before.slice(-80);
  const clause = tail.slice(Math.max(0, endOfLast(CLAUSE_BREAK, tail)));
  const down = endOfLast(DOWN_WORDS, clause);
  return down >= 0 && down > endOfLast(UP_WORDS, clause) ? unsigned(display) : display;
}

export type TextSegment = { type: "text"; text: string } | { type: "figure"; figure: FigureRef; text: string };

/** True when `display` at [start, end) is a whole figure, not part of a longer number, date or code. */
function standsAlone(text: string, start: number, end: number, display: string): boolean {
  const before = text[start - 1] ?? "";
  const after = text.slice(end, end + 2);
  // Not followed by more digits: "12" inside "120", "1.5" inside "1.50", "1,2" inside "1,234".
  if (/^\d|^[.,]\d/.test(after)) return false;
  // A number glued to a date, range or code ("2026-12", "7A") is not this figure.
  if (/\d$/.test(display) && /^[-/]\d|^[A-Za-z]/.test(after)) return false;
  if (/^\d/.test(display)) return !/[\w.,\-/]/.test(before);
  // "RM 2,200.70" must not claim the tail of "-RM 2,200.70", which is a different (negative) figure.
  return before !== "-" && !/\w/.test(before);
}

/**
 * Splits plain text at each figure's display text. Longer displays win where two overlap; a display shared by two
 * figures goes to the first one not yet placed, in the order given (the server's order of use). Text that matches no
 * figure is returned unchanged, so nothing is ever invented or hidden.
 */
export function segmentFigures(text: string, figures: FigureRef[]): TextSegment[] {
  const spans: Array<{ start: number; end: number; options: FigureRef[] }> = [];
  for (const figure of figures) {
    const display = figure.display.trim();
    if (!display) continue;
    for (let at = text.indexOf(display); at >= 0; at = text.indexOf(display, at + 1)) {
      const end = at + display.length;
      if (!standsAlone(text, at, end, display)) continue;
      const span = spans.find((item) => item.start === at && item.end === end);
      if (span) span.options.push(figure);
      else spans.push({ start: at, end, options: [figure] });
    }
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const placed = new Set<string>();
  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start < cursor) continue;
    const figure = span.options.find((option) => !placed.has(option.id)) ?? span.options[0];
    placed.add(figure.id);
    if (span.start > cursor) segments.push({ type: "text", text: text.slice(cursor, span.start) });
    segments.push({ type: "figure", figure, text: text.slice(span.start, span.end) });
    cursor = span.end;
  }
  if (cursor < text.length) segments.push({ type: "text", text: text.slice(cursor) });
  return segments;
}

/** "2026-10" → "Oct 2026"; anything else as sent. */
export function shortMonthLabel(month: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return month;
  return new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
}

/** "2026-12-04" → "4 Dec"; anything else as sent. */
export function shortDayLabel(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  return new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
}
