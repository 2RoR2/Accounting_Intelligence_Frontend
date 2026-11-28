"use client";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, FileText, Info, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { FigurePill, FigureTable } from "@/features/common/figures/figure-pill";
import { shortDayLabel, shortFigure, shortMonthLabel, unsigned } from "@/features/common/figures/figures";
import {
  FALLBACK_NOTE, REFUSAL_LINE, answerPieces, answerVisual, assistantFigure, dropListedFacts, formatFactValue, safeHref, totalLabel,
  type ChangeChart, type RecordTable,
} from "./assistant-logic";
import type { AssistantAnswer, AssistantFact } from "./types";

/**
 * How one answer is drawn. Everything the model wrote is a plain string rendered as React text, so React escapes it:
 * there is no Markdown, no HTML and no `dangerouslySetInnerHTML` anywhere in the panel. Every figure is a fact the
 * server sent; a link is drawn only from an href the server sent and `safeHref` accepted (an in-app path).
 */

/** A figure's exact value, linked to its record when the server gave a safe link. */
function Amount({ fact, onNavigate, children, linkIcon = true }: { fact: AssistantFact; onNavigate?: () => void; children?: ReactNode; linkIcon?: boolean }) {
  const href = safeHref(fact.href);
  const value = formatFactValue(fact);
  if (!href) return <span title={`${fact.label}: ${value}`}>{children ?? value}</span>;
  return (
    <Link href={href} onClick={onNavigate} aria-label={`${fact.label}: ${value}. Open the record.`} title={`${fact.label}: ${value}`}>
      {children ?? value}{linkIcon && <ArrowUpRight size={12} aria-hidden="true" />}
    </Link>
  );
}

function RecordsView({ table, onNavigate }: { table: RecordTable; onNavigate?: () => void }) {
  return (
    <div className="ask-visual">
      <table className="ask-table">
        {table.counts.length > 0 && (
          <caption>{table.counts.map((fact) => `${fact.label}: ${formatFactValue(fact)}`).join(" · ")}</caption>
        )}
        <thead><tr><th scope="col">Party</th><th scope="col">Due</th><th scope="col" className="num">Amount</th></tr></thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.fact.id} className={row.overdue ? "is-overdue" : undefined}>
              <th scope="row">
                <span className="ask-party">{row.party}</span>
                {row.number && <small>{row.number}</small>}
              </th>
              <td>{row.overdue && <span className="ask-tag">Overdue</span>}{shortDayLabel(row.due)}</td>
              <td className="num"><Amount fact={row.fact} onNavigate={onNavigate} /></td>
            </tr>
          ))}
        </tbody>
        {table.totals.length > 0 && (
          <tfoot>
            {table.totals.map((fact) => (
              <tr key={fact.id}>
                <th scope="row" colSpan={2}>{totalLabel(fact.label)}</th>
                <td className="num"><Amount fact={fact} onNavigate={onNavigate} /></td>
              </tr>
            ))}
          </tfoot>
        )}
      </table>
    </div>
  );
}

const ARROWS = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

function BarsView({ chart, onNavigate }: { chart: ChangeChart; onNavigate?: () => void }) {
  return (
    <figure className="ask-visual ask-bars">
      <figcaption>Change, {shortMonthLabel(chart.from)} → {shortMonthLabel(chart.to)}</figcaption>
      <ul>
        {chart.bars.map((bar) => {
          const Arrow = ARROWS[bar.direction];
          return (
            <li key={bar.fact.id} className={`is-${bar.tone}`}>
              <div className="ask-bar-head">
                <span title={bar.fact.label}>{bar.metric}</span>
                {/* No link icon here: next to a direction arrow it would read as a second arrow. */}
                <Amount fact={bar.fact} onNavigate={onNavigate} linkIcon={false}>
                  <Arrow size={13} aria-hidden="true" />{shortFigure(unsigned(formatFactValue(bar.fact)))}
                </Amount>
              </div>
              <div className={`ask-bar-track is-${bar.direction}`} aria-hidden="true">
                <i style={{ width: `${(bar.width * 50).toFixed(1)}%` }} />
              </div>
              {bar.before && bar.after && (
                <small>{shortFigure(formatFactValue(bar.before))} → {shortFigure(formatFactValue(bar.after))}</small>
              )}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function BigFigure({ fact, onNavigate }: { fact: AssistantFact; onNavigate?: () => void }) {
  return (
    <div className="ask-visual ask-big">
      <span>{fact.label}</span>
      <strong><Amount fact={fact} onNavigate={onNavigate} /></strong>
    </div>
  );
}

export function SourcesList({ citations, onNavigate }: { citations: AssistantAnswer["citations"]; onNavigate?: () => void }) {
  if (!citations.length) return null;
  return (
    <section className="ask-sources" aria-label="Sources">
      <h4>Sources</h4>
      <ul>
        {citations.map((citation, index) => {
          const href = safeHref(citation.href);
          return (
            <li key={`${citation.label}-${index}`}>
              <FileText size={13} aria-hidden="true" />
              {href
                ? <Link href={href} onClick={onNavigate}>{citation.label}<ArrowUpRight size={12} aria-hidden="true" /></Link>
                : <span>{citation.label}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Sources, how it was answered and the audit ref, folded into one line. */
function AnswerFooter({ answer, onNavigate }: { answer: AssistantAnswer; onNavigate?: () => void }) {
  const sources = answer.citations.length;
  const how = answer.toolsUsed.length > 0;
  const ref = answer.auditId ? `ref ${answer.auditId.slice(0, 8)}` : null;
  const fallback = answer.fallback && (
    <span className="ask-badge" title="The AI model was unavailable or busy, so this answer was put together from your reports by fixed rules.">
      <Info size={12} aria-hidden="true" /> {FALLBACK_NOTE}
    </span>
  );
  if (!sources && !how) {
    if (!fallback && !ref) return null;
    return <footer className="ask-answer-foot">{fallback}{ref && <span className="ask-audit" title="Every answer is logged, with the figures it used.">{ref}</span>}</footer>;
  }
  const summary = [sources ? `${sources} source${sources === 1 ? "" : "s"}` : null, how ? "how this was answered" : null, ref].filter(Boolean).join(" · ");
  return (
    <footer className="ask-answer-foot">
      {fallback}
      <details className="ask-how">
        <summary>{summary}</summary>
        <SourcesList citations={answer.citations} onNavigate={onNavigate} />
        {how && (
          <p>
            Read from your books with {answer.toolsUsed.map((tool) => tool.replaceAll("_", " ")).join(", then ")}.
            {answer.model ? ` Worded by ${answer.model}; every figure is the database's, not the model's.` : " No AI model was used; every figure is the database's."}
          </p>
        )}
        {ref && <p className="ask-audit">Logged with the figures it used ({ref}).</p>}
      </details>
    </footer>
  );
}

export function AnswerView({ answer, onNavigate, onAsk, disabled }: {
  answer: AssistantAnswer;
  onNavigate?: () => void;
  /** A follow-up suggestion was chosen. */
  onAsk?: (question: string) => void;
  disabled?: boolean;
}) {
  const refused = answer.refused;
  const pieces = answerPieces(dropListedFacts(answer.answer, answer.facts), answer.facts);
  const visual = answerVisual(answer);
  const reason = answer.answer.trim();
  return (
    <article className={`ask-answer${refused ? " is-refused" : ""}${answer.fallback ? " is-fallback" : ""}`} aria-label={refused ? "AccordAI cannot help with this" : "AccordAI answer"}>
      {refused ? (
        <div className="ask-refusal">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <p className="ask-refusal-line">{REFUSAL_LINE}</p>
            {reason && reason !== REFUSAL_LINE && <p className="ask-refusal-detail">{reason}</p>}
          </div>
        </div>
      ) : (
        <>
          {visual?.kind === "table" && <RecordsView table={visual.table} onNavigate={onNavigate} />}
          {visual?.kind === "bars" && <BarsView chart={visual.chart} onNavigate={onNavigate} />}
          {visual?.kind === "figure" && <BigFigure fact={visual.fact} onNavigate={onNavigate} />}
          {pieces.length > 0 && (
            <p className="ask-text">
              {pieces.map((piece, index) => piece.type === "text"
                ? <span key={index}>{piece.text}</span>
                : <FigurePill key={index} figure={assistantFigure(piece.fact)} shown={piece.shown} onNavigate={onNavigate} />)}
            </p>
          )}
          {answer.facts.length > 0 && (
            <details className="ask-figs">
              <summary>{answer.facts.length} figure{answer.facts.length === 1 ? "" : "s"} · view</summary>
              <FigureTable figures={answer.facts.map(assistantFigure)} onNavigate={onNavigate} />
            </details>
          )}
        </>
      )}
      <AnswerFooter answer={answer} onNavigate={onNavigate} />
      {answer.suggestions.length > 0 && onAsk && (
        <div className="ask-followups" role="group" aria-label={refused ? "Things you can ask" : "Follow-up questions"}>
          {answer.suggestions.map((suggestion) => (
            <button key={suggestion} type="button" className="ask-followup" disabled={disabled} onClick={() => onAsk(suggestion)}>{suggestion}</button>
          ))}
        </div>
      )}
    </article>
  );
}
