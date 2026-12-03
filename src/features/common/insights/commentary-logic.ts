import { unsigned, type FigureRef } from "@/features/common/figures/figures";
import type { Commentary, CommentaryFact } from "./insights-api";
import { formatFact, resolveHref } from "./insights-data";

/**
 * Pure rules behind the commentary card: which bound facts make the four trend tiles, whether a change is good or
 * bad for the business, and which facts can be drawn as pills in the text. Every value shown is a fact the backend
 * computed (services/insights/commentary.py `build_facts`); nothing here adds, subtracts or estimates.
 */

export type Direction = "up" | "down" | "flat";
export type Tone = "good" | "bad" | "neutral";

/** Units that are figures. Names and periods (unit `text`) stay plain words in the text. */
const FIGURE_UNITS = new Set(["myr", "rm", "currency", "money", "percent", "%", "count", "days"]);
export const isFigure = (fact: Pick<CommentaryFact, "unit">) => FIGURE_UNITS.has((fact.unit ?? "").toLowerCase());

/** The backend's direction, else the sign of the value (a change fact's value is signed; its display is not). */
export function factDirection(fact: Pick<CommentaryFact, "value" | "direction">): Direction | null {
  if (fact.direction) return fact.direction;
  const number = Number(fact.value);
  if (!Number.isFinite(number)) return null;
  return number > 0 ? "up" : number < 0 ? "down" : "flat";
}

/** Sales, net result and cash going up is good; expenses going up is bad. No change is neutral. */
export function changeTone(direction: Direction | null, upIsGood: boolean): Tone {
  if (direction === null || direction === "flat") return "neutral";
  return (direction === "up") === upIsGood ? "good" : "bad";
}

type TileRule = { key: string; title: string; upIsGood: boolean; now: RegExp; change: RegExp; percent?: RegExp };

/** The backend's labels for each tile's facts (`build_facts`: "<Noun> this period", "Change in <noun> on ..."). */
const TILE_RULES: TileRule[] = [
  { key: "sales", title: "Sales", upIsGood: true, now: /^sales this period$/i,
    change: /^change in sales on the comparison period$/i, percent: /^change in sales on the comparison period, percent$/i },
  { key: "expenses", title: "Expenses", upIsGood: false, now: /^expenses this period$/i,
    change: /^change in expenses on the comparison period$/i, percent: /^change in expenses on the comparison period, percent$/i },
  { key: "net", title: "Net result", upIsGood: true, now: /^net result this period$/i,
    change: /^change in net result on the comparison period$/i, percent: /^change in net result on the comparison period, percent$/i },
  { key: "cash", title: "Cash", upIsGood: true, now: /^bank and cash balance at the end of the period$/i,
    change: /^change in bank and cash balance on the comparison period/i },
];

export type TrendTile = {
  key: string;
  title: string;
  value: CommentaryFact;
  change: CommentaryFact | null;
  percent: CommentaryFact | null;
  direction: Direction | null;
  tone: Tone;
  /** The comparison period as the backend wrote it ("October 2026"), when it sent one. */
  versus: string | null;
};

const find = (facts: CommentaryFact[], pattern: RegExp | undefined) =>
  pattern ? facts.find((fact) => pattern.test(fact.label.trim())) ?? null : null;

/** Up to four tiles, in a fixed order. A tile appears only when the backend sent its current figure. */
export function trendTiles(commentary: Pick<Commentary, "facts">): TrendTile[] {
  const versus = find(commentary.facts, /^comparison period$/i);
  return TILE_RULES.flatMap((rule): TrendTile[] => {
    const value = find(commentary.facts, rule.now);
    if (!value) return [];
    const change = find(commentary.facts, rule.change);
    const percent = find(commentary.facts, rule.percent);
    const direction = change ? factDirection(change) : percent ? factDirection(percent) : null;
    return [{
      key: rule.key, title: rule.title, value, change, percent, direction,
      tone: changeTone(direction, rule.upIsGood), versus: versus ? formatFact(versus) : null,
    }];
  });
}

/**
 * A tile's change line: "RM 3,750.00 · 8.7%", unsigned because the arrow and colour give the direction. `format`
 * shortens each figure for the tile face; the exact line is what screen readers hear.
 */
export function tileChange(tile: Pick<TrendTile, "change" | "percent" | "direction">, format: (display: string) => string = (display) => display): string | null {
  if (tile.direction === "flat") return "No change";
  const parts = [tile.change, tile.percent].flatMap((fact) => (fact ? [format(unsigned(formatFact(fact)))] : []));
  return parts.length ? parts.join(" · ") : null;
}

const DIRECTION_WORDS: Record<Direction, string> = { up: "up", down: "down", flat: "unchanged" };
const TONE_WORDS: Record<Tone, string> = { good: "better for the business", bad: "worse for the business", neutral: "" };

/** What a screen reader hears for a tile: every figure exactly, then the direction and whether it is good or bad. */
export function tileSummary(tile: TrendTile): string {
  const parts = [`${tile.title} ${formatFact(tile.value)}`];
  if (tile.direction) {
    const size = tile.direction === "flat" ? "" : tileChange(tile) ?? "";
    parts.push(`${DIRECTION_WORDS[tile.direction]} ${size}`.trim() + (tile.versus ? ` on ${tile.versus}` : ""));
  }
  if (TONE_WORDS[tile.tone]) parts.push(TONE_WORDS[tile.tone]);
  return parts.join(", ");
}

/** A fact as a pill/table figure: its display exactly as printed into the text, and a link only when it is safe. */
export function commentaryFigure(fact: CommentaryFact, base: string): FigureRef {
  const display = formatFact(fact);
  // A change's display is unsigned; its tooltip and table row say which way it went, in the backend's own word.
  const detail = fact.direction === "flat" ? `unchanged (${display})` : fact.direction ? `${fact.direction} ${display}` : undefined;
  return { id: fact.id, label: fact.label, display, href: resolveHref(fact.href, base), ...(detail ? { detail } : {}) };
}

/** The figures a paragraph cites, in the server's order of use; unknown ids are skipped, never invented. */
export function paragraphFigures(commentary: Commentary, factIds: string[], base: string): FigureRef[] {
  return factIds.flatMap((id) => {
    const fact = commentary.facts.find((item) => item.id === id);
    return fact && isFigure(fact) ? [commentaryFigure(fact, base)] : [];
  });
}
