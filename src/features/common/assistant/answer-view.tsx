"use client";
import { fixed } from "@/lib/format";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, Calculator, Compass, CornerDownRight, FileText, Info, Lightbulb, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { FigurePill, FigureTable } from "@/features/common/figures/figure-pill";
import { shortDayLabel, shortFigure, shortMonthLabel, unsigned } from "@/features/common/figures/figures";
import {
  FALLBACK_NOTE, GENERAL_LABEL, REFUSAL_LINE, answerPieces, answerVisual, assistantFigure, dropListedFacts, formatFactValue, resolveVisual, safeHref,
  sectionAnswer, totalLabel, type ChangeChart, type RecordTable, type ResolvedVisual,
} from "./assistant-logic";
import type { AssistantAnswer, AssistantFact, AssistantHelp, AssistantTopic } from "./types";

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
                <i style={{ width: `${fixed(bar.width * 50, 1)}%` }} />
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

/* ---------- The server's visual hint: ranking bars, a monthly trend, a table ---------- */

type Drawn = Exclude<ResolvedVisual, { kind: "figure" }>;

function RankingView({ visual, onNavigate }: { visual: Extract<Drawn, { kind: "ranking" }>; onNavigate?: () => void }) {
  return (
    <figure className="ask-visual ask-rank">
      {visual.title && <figcaption>{visual.title}</figcaption>}
      <ul>
        {visual.rows.map((row) => (
          <li key={row.fact.id}>
            <div className="ask-rank-head">
              <span className="ask-rank-label" title={row.fact.label}>{row.label}{row.sub && <small>{row.sub}</small>}</span>
              <Amount fact={row.fact} onNavigate={onNavigate} linkIcon={false} />
            </div>
            <div className="ask-rank-track" aria-hidden="true"><i style={{ width: `${fixed(row.width * 100, 1)}%` }} /></div>
          </li>
        ))}
      </ul>
      {visual.total && (
        <p className="ask-rank-total"><span>{visual.total.label}</span><Amount fact={visual.total} onNavigate={onNavigate} /></p>
      )}
    </figure>
  );
}

function TrendView({ visual, onNavigate }: { visual: Extract<Drawn, { kind: "trend" }>; onNavigate?: () => void }) {
  const many = visual.names.length > 1;
  return (
    <figure className="ask-visual ask-trend">
      {visual.title && <figcaption>{visual.title}</figcaption>}
      {many && (
        <p className="ask-legend">{visual.names.map((name, index) => <span key={name} className={`is-s${index}`}><i aria-hidden="true" />{name}</span>)}</p>
      )}
      <ul>
        {visual.months.map((month) => (
          <li key={month.month}>
            <span className="ask-trend-month">{shortMonthLabel(month.month)}</span>
            <div className="ask-trend-bars">
              {month.values.map((value, index) => (
                <div key={value.fact.id} className={`ask-trend-row is-s${index}`}>
                  <div className="ask-trend-track" aria-hidden="true"><i style={{ width: `${fixed(value.width * 100, 1)}%` }} /></div>
                  <Amount fact={value.fact} onNavigate={onNavigate} linkIcon={false}>
                    {many && <span className="ask-sr">{value.name}: </span>}{shortFigure(formatFactValue(value.fact))}
                  </Amount>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function ListTable({ visual, onNavigate }: { visual: Extract<Drawn, { kind: "table" }>; onNavigate?: () => void }) {
  const [first = "Item", second = "Amount"] = visual.columns;
  return (
    <div className="ask-visual">
      <table className="ask-table">
        {visual.title && <caption>{visual.title}</caption>}
        <thead><tr><th scope="col">{first}</th><th scope="col" className="num">{second}</th></tr></thead>
        <tbody>
          {visual.rows.map((row) => (
            <tr key={row.fact.id}>
              <th scope="row"><span className="ask-party">{row.label}</span>{row.sub && <small>{row.sub}</small>}</th>
              <td className="num"><Amount fact={row.fact} onNavigate={onNavigate} /></td>
            </tr>
          ))}
        </tbody>
        {visual.total && (
          <tfoot><tr><th scope="row">{visual.total.label}</th><td className="num"><Amount fact={visual.total} onNavigate={onNavigate} /></td></tr></tfoot>
        )}
      </table>
    </div>
  );
}

/** A ratio the server worked out: the result, the formula and the figures it used (each linked to its report). */
function RatioView({ visual, onNavigate }: { visual: Extract<Drawn, { kind: "ratio" }>; onNavigate?: () => void }) {
  return (
    <figure className="ask-visual ask-ratio">
      <figcaption>{visual.title}</figcaption>
      {visual.result && <p className="ask-ratio-result"><Amount fact={visual.result} onNavigate={onNavigate} /></p>}
      {visual.formula && (
        <p className="ask-ratio-formula"><Calculator size={13} aria-hidden="true" /><span>{visual.formula}</span></p>
      )}
      {visual.inputs.length > 0 && (
        <dl className="ask-ratio-inputs">
          {visual.inputs.map((input) => (
            <div key={input.fact.id}>
              <dt>{input.label}</dt>
              <dd><Amount fact={input.fact} onNavigate={onNavigate} /></dd>
            </div>
          ))}
        </dl>
      )}
      <p className="ask-ratio-note">Worked out by AccordAI from these figures, not by the AI model.</p>
    </figure>
  );
}

/* ---------- Small talk, the guide, general guidance and "not yet" ---------- */

/** "General guidance, not from your books": the answer comes from general accounting knowledge, not this company. */
export function GeneralLabel() {
  return (
    <p className="ask-general-label">
      <Lightbulb size={14} aria-hidden="true" />
      <span>{GENERAL_LABEL}</span>
    </p>
  );
}

/** What the assistant can answer, as topics with example questions to try. */
export function CapabilitiesCard({ topics, onAsk, disabled }: { topics: AssistantTopic[]; onAsk?: (question: string) => void; disabled?: boolean }) {
  if (!topics.length) return null;
  return (
    <section className="ask-topics" aria-label="What you can ask">
      {topics.map((topic) => (
        <div key={topic.id} className="ask-topic">
          <h4>{topic.title}</h4>
          {topic.description && <p>{topic.description}</p>}
          <ul>
            {topic.examples.map((example) => (
              <li key={example}>
                <button type="button" className="ask-topic-q" disabled={disabled || !onAsk} onClick={() => onAsk?.(example)}>{example}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** "From the AccordAI guide": where a help answer comes from. */
export function GuideSource({ help, onNavigate }: { help: AssistantHelp; onNavigate?: () => void }) {
  const href = safeHref(help.href);
  return (
    <p className="ask-guide">
      <BookOpen size={14} aria-hidden="true" />
      <span>From the {help.source || "AccordAI guide"}: </span>
      {href
        ? <Link href={href} onClick={onNavigate}>{help.title}<ArrowUpRight size={12} aria-hidden="true" /></Link>
        : <strong>{help.title}</strong>}
    </p>
  );
}

/** "I can't answer that yet", with the nearest questions it can answer. */
function NotYet({ answer, onAsk, disabled }: { answer: AssistantAnswer; onAsk?: (question: string) => void; disabled?: boolean }) {
  return (
    <div className="ask-notyet">
      <Compass size={18} aria-hidden="true" />
      <div>
        <p className="ask-notyet-line">{answer.answer || "I can't answer that yet."}</p>
        {answer.closest.length > 0 && (
          <ul aria-label="Questions I can answer">
            {answer.closest.map((question) => (
              <li key={question}>
                <button type="button" className="ask-closest" disabled={disabled || !onAsk} onClick={() => onAsk?.(question)}>
                  <CornerDownRight size={13} aria-hidden="true" /> <span>{question}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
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
  const general = answer.kind === "general" || Boolean(answer.sections?.some((section) => section.kind === "general"));
  const how = answer.toolsUsed.length > 0 || general;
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
        {answer.toolsUsed.length > 0 && (
          <p>
            Read from your books with {answer.toolsUsed.map((tool) => tool.replaceAll("_", " ")).join(", then ")}.
            {answer.model ? ` Worded by ${answer.model}; every figure is the database's, not the model's.` : " No AI model was used; every figure is the database's."}
          </p>
        )}
        {general && (
          <p>
            The general guidance comes from {answer.model ?? "the AI model"}&apos;s accounting knowledge. It saw only your
            question, never your books, and it holds no figures of this company.
          </p>
        )}
        {ref && <p className="ask-audit">Logged with the figures it used ({ref}).</p>}
      </details>
    </footer>
  );
}

/** The body of an answer from the books, the guide or general guidance: label, visual, then the text with figures. */
function AnswerBody({ answer, onNavigate }: { answer: AssistantAnswer; onNavigate?: () => void }) {
  const pieces = answerPieces(dropListedFacts(answer.answer, answer.facts), answer.facts);
  // The server's hint first (ranking, trend, table, ratio); otherwise the shapes read from the fact labels.
  const drawn = resolveVisual(answer);
  const visual = drawn ? null : answerVisual(answer);
  return (
    <>
      {answer.kind === "general" && <GeneralLabel />}
      {answer.kind === "help" && answer.help && <GuideSource help={answer.help} onNavigate={onNavigate} />}
      {drawn?.kind === "ranking" && <RankingView visual={drawn} onNavigate={onNavigate} />}
      {drawn?.kind === "trend" && <TrendView visual={drawn} onNavigate={onNavigate} />}
      {drawn?.kind === "table" && <ListTable visual={drawn} onNavigate={onNavigate} />}
      {drawn?.kind === "ratio" && <RatioView visual={drawn} onNavigate={onNavigate} />}
      {drawn?.kind === "figure" && <BigFigure fact={drawn.fact} onNavigate={onNavigate} />}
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
    </>
  );
}

/** A question with several parts: one numbered section per part, each drawn from its own figures only. */
function SectionsView({ answer, onNavigate }: { answer: AssistantAnswer; onNavigate?: () => void }) {
  return (
    <div className="ask-sections">
      {(answer.sections ?? []).map((section, index) => (
        <section key={index} className={`ask-section is-${section.kind}`} aria-label={section.title || `Part ${index + 1}`}>
          {section.title && (
            <h4 className="ask-section-title"><span className="ask-section-num" aria-hidden="true">{index + 1}</span><span>{section.title}</span></h4>
          )}
          <AnswerBody answer={sectionAnswer(answer, section)} onNavigate={onNavigate} />
        </section>
      ))}
    </div>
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
  const kind = refused ? "refused" : answer.kind;
  const unknown = kind === "unknown";
  const reason = answer.answer.trim();
  const followUps = unknown ? answer.suggestions.filter((item) => !answer.closest.includes(item)) : answer.suggestions;
  const label = refused ? "AccordAI cannot help with this" : unknown ? "AccordAI cannot answer this yet" : "AccordAI answer";
  return (
    <article className={`ask-answer is-${kind}${answer.fallback ? " is-fallback" : ""}`} aria-label={label}>
      {refused ? (
        <div className="ask-refusal">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <p className="ask-refusal-line">{REFUSAL_LINE}</p>
            {reason && reason !== REFUSAL_LINE && <p className="ask-refusal-detail">{reason}</p>}
          </div>
        </div>
      ) : unknown ? (
        <NotYet answer={answer} onAsk={onAsk} disabled={disabled} />
      ) : (
        <>
          {answer.sections?.length ? <SectionsView answer={answer} onNavigate={onNavigate} /> : <AnswerBody answer={answer} onNavigate={onNavigate} />}
          {answer.facts.length > 0 && (
            <details className="ask-figs">
              <summary>{answer.facts.length} figure{answer.facts.length === 1 ? "" : "s"} · view</summary>
              <FigureTable figures={answer.facts.map(assistantFigure)} onNavigate={onNavigate} />
            </details>
          )}
          {answer.kind === "smalltalk" && <CapabilitiesCard topics={answer.capabilities} onAsk={onAsk} disabled={disabled} />}
        </>
      )}
      <AnswerFooter answer={answer} onNavigate={onNavigate} />
      {followUps.length > 0 && onAsk && (
        <div className="ask-followups" role="group" aria-label={refused ? "Things you can ask" : "Follow-up questions"}>
          {followUps.map((suggestion) => (
            <button key={suggestion} type="button" className="ask-followup" disabled={disabled} onClick={() => onAsk(suggestion)}>{suggestion}</button>
          ))}
        </div>
      )}
    </article>
  );
}
