"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, BookOpen, CalendarClock, CheckCircle2, ClipboardCheck, Coins, Flag, Repeat, Scale, Tags, TrendingUp,
} from "lucide-react";
import { actionIsRunnable, resolveEvidenceHref, type InboxAction, type InboxItem, type Severity } from "./inbox-contract";
import { formatDate, type CardModel } from "./inbox-cards";
import { readable } from "@/lib/format";
import {
  barWidths, decisionAction, formatMoney, type Comparison, type Decision, type PairSide, type SeniorReview,
} from "./anomaly-logic";
// Styles: src/styles/anomaly-cards.css (imported at the top of src/styles/ai-inbox.css).

/** The inbox group icon for senior review (used by ai-inbox-page's KIND_ICON). */
export const SeniorReviewIcon = ClipboardCheck;

const CHECK_ICON: Record<string, typeof Scale> = {
  "SR-AMOUNT": TrendingUp, "SR-ACCOUNT": Tags, "SR-ROUND": Coins, "SR-DATE": CalendarClock, "SR-BALANCE": Scale,
  "SR-DUP-PAY": Repeat, "SR-MANUAL": BookOpen,
};
const SEVERITY_TEXT: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };

function SeverityPill({ severity }: { severity: Severity }) {
  return <span className={`ib-sev is-${severity}`}>{severity === "high" && <AlertTriangle size={12} aria-hidden="true" />}{SEVERITY_TEXT[severity]}<span className="ib-sr"> priority</span></span>;
}

function MaybeLink({ href, prefix, className, children, label }: { href?: string; prefix: string; className?: string; children: ReactNode; label?: string }) {
  const resolved = resolveEvidenceHref(href, prefix);
  return resolved ? <Link href={resolved} className={className} aria-label={label}>{children}</Link> : <span className={className}>{children}</span>;
}

/** A labelled horizontal bar; the value beside it is the readable text, so the bar is hidden from screen readers. */
function BarRow({ label, value, width, tone, sub }: { label: ReactNode; value: string; width: number; tone: "this" | "usual" | "muted"; sub?: string }) {
  return <div className={`sr-bar-row is-${tone}`}>
    <span className="sr-bar-label">{label}{sub && <small>{sub}</small>}</span>
    <span className="sr-bar" aria-hidden="true"><span style={{ width: `${width}%` }} /></span>
    <strong className="sr-bar-value">{value}</strong>
  </div>;
}

function Side({ title, side, currency, tone, prefix }: { title: string; side: PairSide; currency: string; tone: "ok" | "warn"; prefix: string }) {
  return <div className={`ib-box is-${tone}`}>
    <span className="ib-box-label">{tone === "ok" ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />} {title}</span>
    <MaybeLink href={side.href} prefix={prefix} className="ib-docnum" label={`Open ${side.number}`}>{side.number || "-"}</MaybeLink>
    <dl className="ib-box-facts">
      {side.date && <><dt>Date</dt><dd>{formatDate(side.date)}</dd></>}
      {side.amount !== undefined && <><dt>Amount</dt><dd>{formatMoney(side.amount, currency)}</dd></>}
    </dl>
  </div>;
}

/** The evidence drawn for each check: what this record is, beside what it was compared with. */
export function ComparisonView({ comparison, review, prefix }: { comparison: Comparison; review: SeniorReview; prefix: string }) {
  switch (comparison.type) {
    case "amount": {
      const { current, usual, currency, ratio, outOf, history } = comparison;
      const [mine, normal] = barWidths([current, usual]);
      const spark = barWidths([...history.map((h) => h.amount ?? 0), current]);
      return <div className="sr-visual">
        <div className="sr-bars" role="group" aria-label={`${review.record.label} compared with the usual amount`}>
          <BarRow label={`This ${review.record.label.toLowerCase()}`} value={formatMoney(current, currency)} width={mine} tone="this" />
          <BarRow label="Usual" sub={`median of ${outOf}`} value={formatMoney(usual, currency)} width={normal} tone="usual" />
        </div>
        {history.length > 0 && <figure className="sr-spark">
          <div className="sr-spark-cols" aria-hidden="true">
            {spark.map((height, index) => <span key={index} className={index === spark.length - 1 ? "is-this" : undefined} style={{ height: `${height}%` }} />)}
          </div>
          <figcaption>Last {history.length} posted {history.length === 1 ? "bill" : "bills"}, then this one</figcaption>
          <ul className="ib-sr">{history.map((h) => <li key={`${h.number}-${h.date}`}>{h.number} {formatDate(h.date)} {h.amount !== undefined ? formatMoney(h.amount, currency) : ""}</li>)}</ul>
        </figure>}
        <ul className="ib-tags"><li className="sr-tag-warn"><TrendingUp size={12} aria-hidden="true" /> {ratio}× their usual</li></ul>
      </div>;
    }
    case "account": {
      const { accounts, outOf, current } = comparison;
      const widths = barWidths(accounts.map((a) => Math.max(a.count, 0)).concat(outOf));
      return <div className="sr-visual">
        <div className="sr-bars" role="group" aria-label={`Accounts used on the last ${outOf} posted bills`}>
          {accounts.map((entry, index) => <BarRow key={`${entry.code}-${index}`} tone={entry.current ? "this" : "usual"}
            label={<><span className="sr-code">{entry.code}</span> {entry.name}</>} sub={entry.current ? "this bill" : undefined}
            value={`${entry.count} of ${outOf}`} width={entry.current && entry.count === 0 ? 2 : widths[index]} />)}
        </div>
        <ul className="ib-tags"><li className="sr-tag-warn"><Tags size={12} aria-hidden="true" /> Posted to {current.code} {current.name}</li></ul>
      </div>;
    }
    case "round":
      return <div className="sr-visual sr-round">
        <strong className="sr-big">{formatMoney(comparison.amount, comparison.currency)}</strong>
        <ul className="ib-tags">
          <li className="sr-tag-warn"><Coins size={12} aria-hidden="true" /> Exactly a round amount</li>
          {comparison.account && <li>{comparison.account.code} {comparison.account.name}</li>}
          {comparison.threshold !== undefined && <li>Checked from {formatMoney(comparison.threshold, comparison.currency)}</li>}
        </ul>
      </div>;
    case "date": {
      const { ledgerDate, documentDate, weekday, weekend, holiday, gapDays, gapLimit } = comparison;
      const far = gapLimit !== undefined && Math.abs(gapDays) > gapLimit;
      return <div className="sr-visual">
        <div className="ib-compare" role="group" aria-label="Document date and ledger date">
          <div className="ib-box">
            <span className="ib-box-label">Document date</span>
            <strong>{formatDate(documentDate) || "-"}</strong>
          </div>
          <ArrowRight className="ib-compare-arrow" size={18} aria-hidden="true" />
          <div className="ib-box is-warn">
            <span className="ib-box-label"><CalendarClock size={14} aria-hidden="true" /> Ledger date</span>
            <strong>{formatDate(ledgerDate)}</strong>
            {weekday && <small>{weekday}</small>}
          </div>
        </div>
        <ul className="ib-tags">
          {weekend && <li className="sr-tag-warn">Weekend</li>}
          {holiday && <li className="sr-tag-warn">{holiday}</li>}
          {far && <li className="sr-tag-warn">{Math.abs(gapDays)} days {gapDays < 0 ? "before" : "after"} the document (limit {gapLimit})</li>}
        </ul>
      </div>;
    }
    case "balance": {
      const owed = Math.abs(comparison.balance);
      const customer = comparison.side === "customer";
      return <div className="sr-visual">
        <div className="sr-balance" role="group" aria-label="Balance at the end of the period">
          <span className="sr-balance-end is-wrong">{customer ? "We owe them" : "They owe us"}</span>
          <span className="sr-balance-track" aria-hidden="true"><span className="sr-balance-fill" /><span className="sr-balance-zero" /></span>
          <span className="sr-balance-end">{customer ? "They owe us" : "We owe them"}</span>
        </div>
        <p className="sr-balance-text"><strong>{formatMoney(owed, comparison.currency)}</strong> on the wrong side{comparison.normal ? `. Normally: ${comparison.normal.toLowerCase()}.` : "."}</p>
      </div>;
    }
    case "pair":
      return <div className="sr-visual">
        <div className="ib-compare is-duplicate" role="group" aria-label="The two payments side by side">
          <Side title="First payment" side={comparison.first} currency={comparison.currency} tone="ok" prefix={prefix} />
          <Side title="Second payment" side={comparison.second} currency={comparison.currency} tone="warn" prefix={prefix} />
        </div>
        <ul className="ib-tags">
          <li className="sr-tag-warn"><Repeat size={12} aria-hidden="true" /> Same amount</li>
          <li className="sr-tag-warn">{comparison.days} {comparison.days === 1 ? "day" : "days"} apart</li>
          <li>{comparison.sameBill ? "Applied to the same bill" : "Not applied to the same bill"}</li>
        </ul>
      </div>;
    case "journal":
      return <div className="sr-visual">
        <table className="sr-journal">
          <caption className="ib-sr">Journal lines</caption>
          <thead><tr><th scope="col">Account</th><th scope="col" className="num">Debit</th><th scope="col" className="num">Credit</th></tr></thead>
          <tbody>{comparison.lines.map((line, index) => <tr key={`${line.code}-${index}`} className={line.flag ? "is-flagged" : undefined}>
            <th scope="row"><span className="sr-code">{line.code}</span> {line.name}{line.flag && <span className="sr-flag">{line.flag === "bank" ? "bank / cash" : "suspense"}</span>}</th>
            <td className="num">{line.debit ? formatMoney(line.debit, comparison.currency) : ""}</td>
            <td className="num">{line.credit ? formatMoney(line.credit, comparison.currency) : ""}</td>
          </tr>)}</tbody>
        </table>
      </div>;
    case "none":
      return null;
  }
}

export interface AnomalyCardProps {
  card: CardModel; prefix: string; busy: boolean;
  onAccept: (item: InboxItem, action: InboxAction) => void;
}

/**
 * One senior review finding: severity, the plain title, the comparison, the suggested next step, and the person's
 * decision ("Looks fine" or "Needs follow-up", with an optional note for the audit log). The decision goes through
 * the inbox's usual confirm step; nothing runs on a click alone.
 */
export function AnomalyCard(props: AnomalyCardProps) {
  if (props.card.visual.type !== "senior-review") return null;
  // A new decision starts a fresh note box (the key changes when the backend records one).
  return <AnomalyCardBody key={props.card.visual.review.decision?.at ?? "open"} {...props} review={props.card.visual.review} />;
}

function AnomalyCardBody({ card, prefix, busy, onAccept, review }: AnomalyCardProps & { review: SeniorReview }) {
  const [note, setNote] = useState("");
  const Icon = CHECK_ICON[review.check] ?? ClipboardCheck;
  const recordHref = resolveEvidenceHref(review.record.href, prefix);
  const noteId = `sr-note-${card.id}`;
  const decide = (decision: Decision) => {
    const action = decisionAction(card.item, decision, note);
    if (action && actionIsRunnable(action)) onAccept(card.item, action);
  };
  const can = (decision: Decision) => { const action = decisionAction(card.item, decision, ""); return !!action && actionIsRunnable(action); };
  const evidence = card.item.evidence.filter((entry) => entry.label !== "Next step");
  return <article className="ib-card sr-card" aria-label={[review.checkName, card.party, card.number].filter(Boolean).join(", ")}
    data-kind="senior-review" data-severity={card.severity} data-check={review.check}>
    <header className="ib-card-head">
      <span className="ib-kind-icon" aria-hidden="true"><Icon size={16} /></span>
      <div className="ib-card-title">
        <p className="sr-check"><SeverityPill severity={card.severity} /> {review.checkName}</p>
        <h3 className="sr-title">{readable(card.headline)}</h3>
        {(card.party || card.number || card.amount || review.decision) && <p className="ib-meta">
          {card.party && <span>{card.party}</span>}
          {card.number && <strong className="ib-docno">{card.number}</strong>}
          {card.amount && <span className="ib-amount">{readable(card.amount)}</span>}
          {review.decision && <span className={`sr-decided is-${review.decision.decision}`}>
            {review.decision.decision === "needs_follow_up" ? <Flag size={12} aria-hidden="true" /> : <CheckCircle2 size={12} aria-hidden="true" />}
            {review.decision.label}{review.decision.by ? ` · ${review.decision.by}` : ""}
          </span>}
        </p>}
      </div>
    </header>
    <div className="ib-card-body">
      <ComparisonView comparison={review.comparison} review={review} prefix={prefix} />
      {review.nextStep && <p className="sr-next"><strong>Next step:</strong> {review.nextStep}</p>}
      {review.decision?.note && <p className="sr-prev-note"><strong>Note:</strong> {review.decision.note}</p>}
    </div>
    <div className="sr-note">
      <label htmlFor={noteId}>Note for the audit log <small>(optional)</small></label>
      <textarea id={noteId} rows={2} maxLength={500} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)}
        placeholder="What you checked, or what needs to happen next" />
    </div>
    <footer className="ib-actions">
      {recordHref && <Link className="btn small" href={recordHref}>Open record</Link>}
      <button type="button" className="btn primary small" disabled={busy || !can("looks_fine")} onClick={() => decide("looks_fine")}
        aria-label={`Looks fine: ${card.headline}`}><CheckCircle2 size={14} aria-hidden="true" /> Looks fine</button>
      <button type="button" className="btn small sr-follow" disabled={busy || !can("needs_follow_up")} onClick={() => decide("needs_follow_up")}
        aria-label={`Needs follow-up: ${card.headline}`}><Flag size={14} aria-hidden="true" /> Needs follow-up</button>
      <details className="ib-why">
        <summary>Why?</summary>
        <div className="ib-why-body">
          {card.why && <p>{readable(card.why)}</p>}
          {evidence.length > 0 && <dl className="ib-facts">{evidence.map((entry, index) => <div key={`${entry.label}-${index}`}>
            <dt>{readable(entry.label)}</dt>
            <dd>{resolveEvidenceHref(entry.href, prefix) ? <MaybeLink href={entry.href} prefix={prefix}>{readable(entry.value) || "Open"}</MaybeLink> : readable(entry.value)}</dd>
          </div>)}</dl>}
          <p className="sr-why-foot">A rule-based check on posted entries, not a judgement. You decide; your decision and note are kept in the audit log.</p>
        </div>
      </details>
    </footer>
  </article>;
}
