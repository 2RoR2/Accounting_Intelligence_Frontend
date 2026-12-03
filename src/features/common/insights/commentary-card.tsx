"use client";

import React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, MessageSquareText, Sparkles } from "lucide-react";
import { ErrorState, formatDate } from "@/components/common/ui";
import { FigurePill, FigureTable } from "@/features/common/figures/figure-pill";
import { figureInContext, segmentFigures, shortFigure } from "@/features/common/figures/figures";
import type { Commentary, CommentaryResult } from "./insights-api";
import { formatFact, resolveHref } from "./insights-data";
import { commentaryFigure, paragraphFigures, tileChange, tileSummary, trendTiles, type TrendTile } from "./commentary-logic";

/**
 * The AI month-end commentary: four trend tiles, the text with each figure as a pill, and every figure one click
 * away. Everything the model wrote is plain text (React escapes it; there is no HTML rendering in this card). Every
 * number on the card is a fact the backend computed, shown with its label and a link to the report it came from.
 */

const ARROWS = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

function Tile({ tile, base }: { tile: TrendTile; base: string }) {
  const href = resolveHref(tile.value.href, base);
  const Arrow = tile.direction ? ARROWS[tile.direction] : null;
  const change = tileChange(tile, shortFigure);
  const body = <>
    <span className="ins-tile-title">{tile.title}</span>
    <strong className="ins-tile-value">{shortFigure(formatFact(tile.value))}</strong>
    {change && <span className={`ins-tile-change is-${tile.tone}`}>
      {Arrow && <Arrow size={14} aria-hidden="true" />}{change}
    </span>}
    {tile.versus && change && <small>vs {tile.versus}</small>}
  </>;
  const summary = tileSummary(tile);
  return <li className={`ins-tile is-${tile.tone}`}>
    {href
      ? <Link href={href} aria-label={`${summary}. Open the source.`} title={summary}>{body}</Link>
      : <div role="group" aria-label={summary} title={summary}>{body}</div>}
  </li>;
}

export function TrendTiles({ commentary, base }: { commentary: Commentary; base: string }) {
  const tiles = trendTiles(commentary);
  if (tiles.length === 0) return null;
  return <ul className="ins-tiles" aria-label="This month at a glance">
    {tiles.map((tile) => <Tile key={tile.key} tile={tile} base={base} />)}
  </ul>;
}

/** One paragraph, with each figure it cites drawn as a pill where the server printed it. */
function Paragraph({ commentary, text, factIds, base }: { commentary: Commentary; text: string; factIds: string[]; base: string }) {
  const segments = segmentFigures(text, paragraphFigures(commentary, factIds, base));
  return <p>
    {segments.map((segment, index) => {
      if (segment.type === "text") return <React.Fragment key={index}>{segment.text}</React.Fragment>;
      const previous = segments[index - 1];
      return <FigurePill key={index} figure={segment.figure} shown={figureInContext(segment.text, previous?.type === "text" ? previous.text : "")} />;
    })}
  </p>;
}

export function CommentaryBody({ commentary, base, onExplain, canExplain = true }: { commentary: Commentary; base: string; onExplain: () => void; canExplain?: boolean }) {
  const figures = commentary.facts.map((fact) => commentaryFigure(fact, base));
  const written = commentary.generatedAt ? `Written ${formatDate(commentary.generatedAt)}` : null;
  const note = commentary.fallback ? "Same figures, fixed wording" : "Review before sending";
  return <section className="ins-commentary" aria-labelledby="ins-commentary-title">
    <div className="ins-commentary-head">
      <div className="ins-commentary-title">
        <h2 id="ins-commentary-title">Month-end commentary</h2>
        <div className="ins-badges">
          {commentary.fallback
            ? <span className="ins-badge warn" title={commentary.label ?? "The AI model was not used. This text was written from a fixed template over the same figures."}>Template, not AI</span>
            : <span className="ins-ai-mark" title={commentary.label ?? "Written by the AI model from the figures below."}><Sparkles size={13} aria-hidden="true" /> AI draft</span>}
          {commentary.partialPeriod && <span className="ins-badge">Month to date</span>}
        </div>
      </div>
      {canExplain && <button type="button" className="btn ins-explain" onClick={onExplain}>
        <MessageSquareText size={16} aria-hidden="true" /> Explain this report
      </button>}
    </div>
    <TrendTiles commentary={commentary} base={base} />
    {commentary.paragraphs.length === 0
      ? <p className="ins-footnote">Nothing to comment on for this month yet.</p>
      : <div className="ins-paragraphs">
        {commentary.paragraphs.map((paragraph, index) =>
          <Paragraph key={index} commentary={commentary} text={paragraph.text} factIds={paragraph.factIds} base={base} />)}
      </div>}
    <div className="ins-commentary-foot">
      <p className="ins-footnote">{[written, note].filter(Boolean).join(" · ")}. Select a figure to open its source.</p>
      {figures.length > 0 && <details className="ins-allfigs">
        <summary>Show all {figures.length} figures</summary>
        <FigureTable figures={figures} caption="Every figure the commentary could use, from your posted records" />
      </details>}
    </div>
  </section>;
}

/** Loading, failure and the switched-off case. When the AI features are off nothing at all is drawn. */
export function CommentarySection({ result, loading, error, retry, base, onExplain, canExplain = true }: {
  result: CommentaryResult | undefined;
  loading: boolean;
  error: string;
  retry: () => void;
  base: string;
  onExplain: () => void;
  canExplain?: boolean;
}) {
  if (result?.status === "off") return null;
  if (loading) return <section className="ins-commentary" aria-busy="true" aria-label="Month-end commentary">
    <div className="ins-skeleton wide" /><div className="ins-skeleton" /><div className="ins-skeleton" />
  </section>;
  if (!result) return <section className="ins-commentary" aria-label="Month-end commentary">
    <ErrorState message={error || "The commentary could not be loaded."} retry={retry} />
  </section>;
  return <CommentaryBody commentary={result.commentary} base={base} onExplain={onExplain} canExplain={canExplain} />;
}
