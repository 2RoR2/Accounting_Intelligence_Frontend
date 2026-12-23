"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, CalendarCheck, Check, CheckCircle2, Copy, FileText, Landmark, ListChecks, Mail, Minus,
  ShieldAlert, Sparkles, Zap,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingState, Modal, PageHeader, Panel } from "@/components/common/ui";
import type { User } from "@/types";
import {
  KIND_LABEL, actionIsRunnable, callsOf, describeAction, draftClipboardText, groupByKind, resolveEvidenceHref,
  type InboxAction, type InboxDraft, type InboxItem, type InboxKind, type Severity,
} from "./inbox-contract";
import {
  FILTERS, buildCards, formatDate, matchesFilter, signalCount, strongMatches, summarise,
  type CardModel, type CardVisual, type Fact, type Filter, type Segment,
} from "./inbox-cards";
import type { BatchEntry, InboxState, PendingAccept, PendingBatch } from "./inbox-flow";
import { inboxFlow, useInbox } from "./use-inbox";
import { MascotCaughtUp } from "@/components/mascot/placements";
import { AnomalyCard, SeniorReviewIcon } from "./anomaly-cards";
import { CloseInboxCard } from "./close-cards";
import { readable } from "@/lib/format";
import { AgentAttention, useAgentAttention } from "@/features/common/agents/agent-attention";
import { PROMISE_ICON, PromiseVisual } from "./collections-cards";
// Styles: src/styles/ai-inbox.css, imported by both route-content files (a stylesheet cannot load under the node test runner).

export function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => false);
  } catch { /* fall through to the textarea copy */ }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return Promise.resolve(ok);
  } catch { return Promise.resolve(false); }
}

/** A Copy button that says whether it worked. Nothing is sent: the text goes on the clipboard only. */
function CopyButton({ text, label, primary, copy = copyToClipboard }: { text: string; label: string; primary?: boolean; copy?: (text: string) => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <>
    <button type="button" className={`btn small${primary ? " primary" : ""}`} onClick={() => void copy(text).then((ok) => setState(ok ? "copied" : "failed"))}>
      {state === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {state === "copied" ? "Copied" : label}
    </button>
    <span className="ib-sr" role="status">{state === "copied" ? "Copied to the clipboard." : state === "failed" ? "Could not copy. Open the email and copy it yourself." : ""}</span>
  </>;
}

/** A drafted email: shown for the person to copy into their own mail program. This app has no way to send it. */
export function DraftBlock({ draft, copy = copyToClipboard }: { draft: InboxDraft; copy?: (text: string) => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <div className="ai-draft">
    {(draft.to || draft.subject) && <dl className="ai-draft-head">
      {draft.to && <><dt>To</dt><dd>{draft.to}</dd></>}
      {draft.subject && <><dt>Subject</dt><dd>{readable(draft.subject)}</dd></>}
    </dl>}
    <pre className="ai-draft-body">{readable(draft.body)}</pre>
    <div className="ai-draft-actions">
      <button type="button" className="btn small" onClick={() => void copy(readable(draftClipboardText(draft))).then((ok) => setState(ok ? "copied" : "failed"))}>
        {state === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {state === "copied" ? "Copied" : "Copy"}
      </button>
      <small role="status">{state === "failed" ? "Could not copy. Select the text and copy it yourself." : "Nothing is sent from here. Copy it into your own email."}</small>
    </div>
  </div>;
}

// ---------------------------------------------------------------- small visual pieces

const SEVERITY_TEXT: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };
const KIND_ICON: Record<InboxKind, typeof Sparkles> = {
  fraud: ShieldAlert, "supplier-email": Mail, exceptions: ListChecks, "bank-match": Landmark, "close-blocker": CalendarCheck, close: CalendarCheck,
  "senior-review": SeniorReviewIcon, "collections-promise": PROMISE_ICON, other: Sparkles,
};

function SeverityPill({ severity }: { severity: Severity }) {
  return <span className={`ib-sev is-${severity}`}>{severity === "high" && <AlertTriangle size={12} aria-hidden="true" />}{SEVERITY_TEXT[severity]}<span className="ib-sr"> priority</span></span>;
}

/** A plain progress bar. The number beside it is the accessible value, so the bar itself is hidden from readers. */
function Bar({ value, tone = "accent" }: { value: number; tone?: "accent" | "good" | "warn" }) {
  const width = Math.min(100, Math.max(0, value));
  return <span className={`ib-bar is-${tone}`} aria-hidden="true"><span style={{ width: `${width}%` }} /></span>;
}

function DiffText({ segments }: { segments: Segment[] }) {
  return <>{segments.map((segment, index) => segment.changed
    ? <mark key={index} className="ib-diff" title="This character differs">{segment.text}</mark>
    : <span key={index}>{segment.text}</span>)}</>;
}

function MaybeLink({ href, prefix, className, children, label }: { href?: string; prefix: string; className?: string; children: ReactNode; label?: string }) {
  const resolved = resolveEvidenceHref(href, prefix);
  return resolved ? <Link href={resolved} className={className} aria-label={label}>{children}</Link> : <span className={className}>{children}</span>;
}

function FactList({ facts, prefix }: { facts: Fact[]; prefix: string }) {
  if (facts.length === 0) return null;
  return <dl className="ib-facts">{facts.map((fact, index) => <div key={`${fact.label}-${index}`}>
    <dt>{readable(fact.label)}</dt>
    <dd>{resolveEvidenceHref(fact.href, prefix) ? <MaybeLink href={fact.href} prefix={prefix}>{readable(fact.value) || "Open"}</MaybeLink> : readable(fact.value)}</dd>
  </div>)}</dl>;
}

// ---------------------------------------------------------------- the evidence, by kind

function Visual({ card, prefix }: { card: CardModel; prefix: string }) {
  const visual: CardVisual = card.visual;
  switch (visual.type) {
    case "bank-change": {
      const { before, printed } = visual;
      return <>
        <div className="ib-compare" role="group" aria-label="Bank account: paid before and printed on this bill">
          <div className="ib-box is-ok">
            <span className="ib-box-label"><CheckCircle2 size={14} aria-hidden="true" /> Paid before{before.count ? ` (${before.count} ${before.count === 1 ? "bill" : "bills"})` : ""}</span>
            <strong className="ib-acct">{before.account}</strong>
            {before.latest && <small>Latest {before.href ? <MaybeLink href={before.href} prefix={prefix} label={`Open the latest bill, ${formatDate(before.latest)}`}>{formatDate(before.latest)}</MaybeLink> : formatDate(before.latest)}</small>}
          </div>
          <ArrowRight className="ib-compare-arrow" size={18} aria-hidden="true" />
          <div className="ib-box is-warn">
            <span className="ib-box-label"><AlertTriangle size={14} aria-hidden="true" /> Printed on this bill</span>
            <strong className="ib-acct">{printed.account}</strong>
            <small>{[card.number, formatDate(printed.date)].filter(Boolean).join(" · ") || "Not approved yet"}</small>
          </div>
        </div>
        <p className="ib-advice"><ShieldAlert size={14} aria-hidden="true" /> Confirm with the supplier on a number you already have before paying.</p>
      </>;
    }
    case "duplicate": {
      const { sides, diff, sameAmount, daysApart } = visual;
      return <>
        <div className="ib-compare is-duplicate" role="group" aria-label="The two documents side by side">
          {sides.map((side, index) => <div key={side.title} className={`ib-box is-${side.tone}`}>
            <span className="ib-box-label">{side.tone === "ok" ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />} {side.title}</span>
            <strong className="ib-docnum" aria-label={`Number ${side.number}`}><DiffText segments={index === 0 ? diff.a : diff.b} /></strong>
            <dl className="ib-box-facts">
              {side.date && <><dt>Date</dt><dd>{formatDate(side.date)}</dd></>}
              {side.amount && <><dt>Amount</dt><dd>{readable(side.amount)}</dd></>}
              {side.status && <><dt>Status</dt><dd>{side.status}</dd></>}
            </dl>
            {side.code && <MaybeLink href={side.href} prefix={prefix} className="ib-code" label={`Open ${side.code}`}>{side.code}</MaybeLink>}
          </div>)}
        </div>
        <ul className="ib-tags" aria-label="How alike they are">
          {sameAmount && <li><Check size={12} aria-hidden="true" /> Same amount</li>}
          {daysApart !== undefined && <li><Check size={12} aria-hidden="true" /> {daysApart} {daysApart === 1 ? "day" : "days"} apart</li>}
          {diff.a.some((segment) => segment.changed) || diff.b.some((segment) => segment.changed) ? <li>Numbers differ only where highlighted</li> : null}
        </ul>
      </>;
    }
    case "bank-match": {
      const { line, record, signals, strong } = visual;
      const met = signalCount(signals);
      return <div className="ib-match-grid">
        <div className="ib-match" role="group" aria-label="The bank line and the document">
          <div className="ib-match-row">
            <Landmark size={15} aria-hidden="true" />
            <span className="ib-match-what">Bank line</span>
            <span className="ib-match-main">{formatDate(line.date)}{line.description && <span className="ib-mono"> {line.description}</span>}</span>
            <strong className="ib-amount-cell">{readable(line.amount)}</strong>
          </div>
          <div className="ib-match-row">
            <FileText size={15} aria-hidden="true" />
            <span className="ib-match-what">{record.number || record.code}</span>
            <span className="ib-match-main">{record.party}{record.code && record.number && <> <MaybeLink href={record.href} prefix={prefix} className="ib-code" label={`Open ${record.code}`}>{record.code}</MaybeLink></>}</span>
            {record.outstanding && <span className="ib-amount-cell"><small>outstanding</small> {readable(record.outstanding)}</span>}
          </div>
        </div>
        <div className="ib-signals">
          <ul aria-label="Match signals">{signals.map((signal) => <li key={signal.key} className={signal.met ? "is-met" : "is-unmet"}>
            {signal.met ? <Check size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
            <span>{readable(signal.label)}</span><span className="ib-sr">{signal.met ? " (yes)" : " (no)"}</span>
          </li>)}</ul>
          <div className="ib-confidence">
            <Bar value={(met / signals.length) * 100} tone={strong ? "good" : "warn"} />
            <span>{met} of {signals.length} signals</span>
            {strong && <span className="ib-strong"><Zap size={12} aria-hidden="true" /> Strong</span>}
          </div>
        </div>
      </div>;
    }
    case "exceptions": {
      const { rows, more } = visual;
      return <ul className="ib-rows" aria-label="Documents with this exception">
        {rows.map((row, index) => <li key={`${row.code}-${index}`} className={row.old ? "is-old" : undefined}>
          <span className="ib-row-date">{formatDate(row.date) || "-"}</span>
          <span className="ib-row-party">{row.party || "-"}</span>
          <MaybeLink href={row.href} prefix={prefix} className="ib-code" label={`Open ${row.code}`}>{row.code}</MaybeLink>
          {row.age && <span className="ib-age">{row.age}</span>}
        </li>)}
        {more && <li className="ib-rows-more"><MaybeLink href={more.href} prefix={prefix}>{readable(more.value)}</MaybeLink></li>}
      </ul>;
    }
    case "close": {
      // Audit R1: the close assistant's checks for its period, not a second count of the current month's steps.
      const { score, checks, period } = visual;
      return <div className="ib-close">
        {score && <div className="ib-close-total">
          <strong>{score.passed} of {score.total}</strong>
          <span>checks pass for {period}</span>
          <Bar value={score.percent} />
        </div>}
        {checks.length > 0 && <div className="ib-missing"><FactList facts={checks} prefix={prefix} /></div>}
      </div>;
    }
    case "senior-review": return null; // drawn by AnomalyCard
    case "collections-promise":
      return <PromiseVisual card={card} />;
    case "plain":
      return <>
        <FactList facts={card.facts} prefix={prefix} />
        {card.draft && <details className="ib-draft"><summary>Show the drafted email</summary><DraftBlock draft={card.draft} /></details>}
      </>;
  }
}

// ---------------------------------------------------------------- the card

export interface CardProps {
  card: CardModel; prefix: string; busy: boolean;
  onAccept: (item: InboxItem, action: InboxAction) => void; onDismiss: (item: InboxItem) => void;
}

export function InboxCardView({ card, prefix, busy, onAccept, onDismiss }: CardProps) {
  if (card.visual.type === "senior-review") return <AnomalyCard card={card} prefix={prefix} busy={busy} onAccept={onAccept} />;
  const Icon = KIND_ICON[card.kind];
  const links = card.links.map((action) => ({ action, href: resolveEvidenceHref(action.path, prefix) })).filter((entry) => entry.href);
  const showFactsInWhy = card.visual.type !== "plain" && card.facts.length > 0;
  const count = card.visual.type === "exceptions" ? card.visual.count : undefined;
  return <article className="ib-card" aria-label={[card.headline, card.party, card.number].filter(Boolean).join(", ")}
    data-kind={card.kind} data-severity={card.severity} data-visual={card.visual.type}>
    <header className="ib-card-head">
      <span className="ib-kind-icon" aria-hidden="true"><Icon size={16} /></span>
      <div className="ib-card-title">
        <h3><SeverityPill severity={card.severity} /> <span className="ib-headline">{readable(card.headline)}</span></h3>
        {(card.party || card.number || card.amount || card.code || count) && <p className="ib-meta">
          {count !== undefined && <span className="ib-count">{count} {count === 1 ? "document" : "documents"}</span>}
          {card.party && <span>{card.party}</span>}
          {card.number && <strong className="ib-docno">{card.number}</strong>}
          {card.amount && <span className="ib-amount">{readable(card.amount)}</span>}
          {card.code && card.code !== card.number && <span className="ib-code">{card.code}</span>}
        </p>}
      </div>
    </header>
    <div className="ib-card-body"><Visual card={card} prefix={prefix} /></div>
    {card.visual.type === "bank-change" && card.draft && <details className="ib-draft">
      <summary>Read the drafted email</summary>
      <DraftBlock draft={card.draft} />
    </details>}
    <footer className="ib-actions">
      {card.accepts.map((action) => <button key={`${action.method}-${action.path}-${action.label}`} type="button" className="btn primary small"
        disabled={busy || !actionIsRunnable(action)} aria-label={`Accept: ${action.label}`} onClick={() => onAccept(card.item, action)}>{action.label}</button>)}
      {card.draft && <CopyButton text={draftClipboardText(card.draft)} label={card.visual.type === "bank-change" ? "Copy email to supplier" : "Copy email"} primary={card.visual.type === "bank-change"} />}
      {links.map(({ action, href }) => <Link key={`${action.path}-${action.label}`} className="btn small" href={href!}>{action.label}</Link>)}
      <button type="button" className="btn small ib-dismiss" disabled={busy} onClick={() => card.items.forEach((item) => onDismiss(item))}
        aria-label={`Dismiss: ${card.headline}${card.number ? ` ${card.number}` : ""}`}>Dismiss</button>
      {(card.why || showFactsInWhy) && <details className="ib-why">
        <summary>Why?</summary>
        <div className="ib-why-body">
          {card.why && <p>{readable(card.why)}</p>}
          {showFactsInWhy && <FactList facts={card.facts} prefix={prefix} />}
        </div>
      </details>}
    </footer>
  </article>;
}

/** One proposal as a card (kept for callers that have a single item). */
export function InboxCard({ item, prefix, busy, onAccept, onDismiss }: {
  item: InboxItem; prefix: string; busy: boolean;
  onAccept: (item: InboxItem, action: InboxAction) => void; onDismiss: (item: InboxItem) => void;
}) {
  const [card] = buildCards([item]);
  return <InboxCardView card={card} prefix={prefix} busy={busy} onAccept={onAccept} onDismiss={onDismiss} />;
}

// ---------------------------------------------------------------- confirm steps

/** The confirm step: names every call, in order, before anything runs. */
export function ConfirmAcceptDialog({ pending, userName, onConfirm, onCancel }: {
  pending: PendingAccept; userName?: string; onConfirm: () => void; onCancel: () => void;
}) {
  const { headline, confirm, calls, details, followUps } = describeAction(pending.action);
  return <Modal title="Confirm before running" onClose={onCancel} closeDisabled={pending.running}>
    <div className="ai-confirm">
      <p>You are about to run this{userName ? ` as ${userName}` : " as yourself"}:</p>
      <p className="ai-confirm-action"><strong>{headline}</strong></p>
      {confirm && <p className="ai-confirm-text">{confirm}</p>}
      {/* Every call is still named before it runs, but behind a disclosure: accountants read the sentence above,
          not "POST /api/…" (audit 2026-11-29). */}
      <details className="ai-confirm-technical">
        <summary>Technical details</summary>
        <p className="ai-confirm-call"><span>{calls.length === 1 ? "This calls" : "These calls run in order, and stop at the first one that fails:"}</span></p>
        <ol className="ai-confirm-calls" aria-label="Calls that will run">{calls.map((call, index) => <li key={`${call}-${index}`}><code>{call}</code></li>)}</ol>
        {details.length > 0 && <ul className="ai-confirm-details" aria-label="What will be sent">{details.map((line) => <li key={line}>{line}</li>)}</ul>}
        {followUps > 0 && <p><small>{followUps} follow-up {followUps === 1 ? "call" : "calls"} after the first.</small></p>}
      </details>
      <p><small>For: {readable(pending.item.title)}</small></p>
      {pending.error && <div role="alert" className="ai-confirm-error"><strong>That did not work.</strong> {pending.error}</div>}
      <div className="ai-confirm-buttons">
        <button type="button" className="btn" disabled={pending.running} onClick={onCancel}>Cancel</button>
        <button type="button" className="btn primary" disabled={pending.running} onClick={onConfirm}>
          {pending.running ? "Running…" : pending.error ? "Try again" : "Yes, run it"}
        </button>
      </div>
    </div>
  </Modal>;
}

/** "Confirm all strong matches": one confirmation that lists every match and its call before any of them runs. */
export function ConfirmBatchDialog({ batch, userName, onConfirm, onCancel }: {
  batch: PendingBatch; userName?: string; onConfirm: () => void; onCancel: () => void;
}) {
  const cards = buildCards(batch.entries.map((entry) => entry.item));
  const total = batch.entries.length;
  return <Modal title={`Confirm ${total} strong ${total === 1 ? "match" : "matches"}`} onClose={onCancel} closeDisabled={batch.running}>
    <div className="ai-confirm">
      <p>Each one below runs on its own{userName ? ` as ${userName}` : " as yourself"}, in this order, and they stop at the first that fails. They only match: posting the payments stays a separate step.</p>
      <ol className="ib-batch" aria-label="Matches that will be confirmed">
        {batch.entries.map((entry, index) => {
          const card = cards[index];
          return <li key={entry.item.id} className={index < batch.done ? "is-done" : undefined}>
            <span className="ib-batch-line">
              {index < batch.done ? <CheckCircle2 size={14} aria-label="Done" /> : <span className="ib-batch-no">{index + 1}</span>}
              <strong>{card?.number || card?.code || readable(entry.item.title)}</strong>
              {card?.party && <span>{card.party}</span>}
              {card?.amount && <span className="ib-amount">{readable(card.amount)}</span>}
            </span>
            <span className="ib-batch-calls">{callsOf(entry.action).map((call, i) => <code key={i}>{call.method} {call.path}</code>)}</span>
          </li>;
        })}
      </ol>
      {batch.error && <div role="alert" className="ai-confirm-error"><strong>That did not work.</strong> {batch.error}</div>}
      <div className="ai-confirm-buttons">
        <button type="button" className="btn" disabled={batch.running} onClick={onCancel}>{batch.done > 0 ? "Close" : "Cancel"}</button>
        <button type="button" className="btn primary" disabled={batch.running} onClick={onConfirm}>
          {batch.running ? `Running… ${batch.done} of ${total}` : batch.error ? "Try the rest" : `Yes, confirm ${total}`}
        </button>
      </div>
    </div>
  </Modal>;
}

// ---------------------------------------------------------------- summary strip and filters

function SummaryStrip({ cards, onPick, prefix }: { cards: CardModel[]; onPick: (filter: Filter) => void; prefix: string }) {
  const summary = summarise(cards);
  return <div className="ib-summary" role="group" aria-label="Inbox summary">
    <button type="button" className="ib-tile is-needs" onClick={() => onPick(summary.high > 0 ? "high" : "all")}
      aria-label={`Needs you now: ${summary.needsYou}, ${summary.high} high. Show ${summary.high > 0 ? "high priority" : "all"}.`}>
      <span className="ib-tile-label">Needs you now</span>
      <span className="ib-tile-value">{summary.needsYou}</span>
      <span className="ib-tile-sub">{summary.high > 0 ? <><AlertTriangle size={12} aria-hidden="true" /> {summary.high} high</> : "none high"}</span>
    </button>
    <button type="button" className="ib-tile is-ready" onClick={() => onPick("bank")}
      aria-label={`Ready to accept: ${summary.ready} strong bank ${summary.ready === 1 ? "match" : "matches"}. Show bank matches.`}>
      <span className="ib-tile-label">Ready to accept</span>
      <span className="ib-tile-value">{summary.ready}</span>
      <span className="ib-tile-sub"><Zap size={12} aria-hidden="true" /> strong bank {summary.ready === 1 ? "match" : "matches"}</span>
    </button>
    {summary.close && <Link className="ib-tile is-close" href={resolveEvidenceHref(summary.close.path, prefix) ?? `${prefix}/close`}
      aria-label={`${summary.close.period} close: ${summary.close.passed} of ${summary.close.total} checks pass${summary.close.blocking ? `, ${summary.close.blocking} blocking` : ""}. Open the month-end close.`}>
      <span className="ib-tile-label">{summary.close.period.split(" ")[0]} close</span>
      <span className="ib-tile-value">{summary.close.passed} of {summary.close.total}</span>
      <Bar value={summary.close.percent} />
      <span className="ib-tile-sub">checks pass{summary.close.blocking ? ` · ${summary.close.blocking} ${summary.close.blocking === 1 ? "blocks" : "block"}` : " · ready to sign off"}</span>
    </Link>}
  </div>;
}

// ---------------------------------------------------------------- the page

export interface InboxViewProps {
  state: InboxState; prefix: string; userName?: string;
  onRetry: () => void; onAccept: (item: InboxItem, action: InboxAction) => void; onConfirm: () => void; onCancel: () => void;
  onDismiss: (item: InboxItem) => void;
  /** "Confirm all strong matches": opens one confirmation for all of them. */
  onAcceptMany?: (entries: BatchEntry[]) => void;
  onConfirmBatch?: () => void;
  /** For the "months old" marks; tests pass a fixed date. */
  today?: Date;
  initialFilter?: Filter;
  /** FE-02: what the agents ask a person to decide, above the suggestions. */
  agentRows?: ReactNode;
  /** Whether the agents' lists are read and empty. Until then the page does not say that everything is done. */
  agents?: "clear" | "loading" | "open";
}

/** The page without its data source, so every state can be rendered and tested. */
export function InboxView({ state, prefix, userName, onRetry, onAccept, onConfirm, onCancel, onDismiss, onAcceptMany, onConfirmBatch, today, initialFilter = "all", agentRows, agents = "clear" }: InboxViewProps) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const listRef = useRef<HTMLDivElement>(null);
  const cards = useMemo(() => buildCards(state.items, today ?? new Date()), [state.items, today]);
  const visible = cards.filter((card) => matchesFilter(card, filter));
  const strong = strongMatches(cards);
  const byId = new Map(visible.map((card) => [card.id, card]));
  const groups = groupByKind(visible.map((card) => card.item)).map((group) => ({ kind: group.kind, cards: group.items.map((item) => byId.get(item.id)!) }));
  const pick = (next: Filter) => {
    setFilter(next);
    const list = listRef.current;
    if (list) { list.scrollIntoView?.({ behavior: "smooth", block: "start" }); list.focus({ preventScroll: true }); }
  };
  const confirmStrong = () => onAcceptMany?.(strong.map((card) => ({ item: card.item, action: card.accepts.find(actionIsRunnable)! })).filter((entry) => entry.action));
  return <div className="ai-inbox">
    <PageHeader eyebrow="AI INBOX" title="AI Inbox"
      description="Accept or dismiss. Nothing runs until you confirm, and no email is sent from here."
      actions={<button type="button" className="btn" onClick={onRetry} disabled={state.phase === "loading"}>Refresh</button>} />
    {agentRows}
    {state.phase === "off" && <Panel><EmptyState message="The AI assistant is not turned on for this workspace." /></Panel>}
    {(state.phase === "idle" || state.phase === "loading") && <LoadingState />}
    {state.phase === "error" && <ErrorState message={state.error} retry={onRetry} />}
    {state.phase === "ready" && <>
      {state.notice && <div className="ai-notice" role="status"><Check size={16} aria-hidden="true" /> {state.notice}</div>}
      {state.error && <ErrorState message={state.error} retry={onRetry} />}
      {cards.length === 0
        ? <Panel>{agents === "clear"
          ? <MascotCaughtUp message="Nothing to review. The assistant has no suggestions right now." />
          : <EmptyState message={`The assistant has no suggestions right now. ${agents === "loading" ? "Checking what the agents ask of you…" : "What the agents ask of you is above."}`} />}</Panel>
        : <>
          <SummaryStrip cards={cards} onPick={pick} prefix={prefix} />
          <div className="ib-filters" role="toolbar" aria-label="Filter suggestions">
            {FILTERS.map(({ key, label }) => {
              const count = cards.filter((card) => matchesFilter(card, key)).length;
              if (key !== "all" && count === 0) return null;
              return <button key={key} type="button" className="ib-chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label} <span className="ib-chip-count">{count}</span>
              </button>;
            })}
          </div>
          <div className="ib-list" ref={listRef} tabIndex={-1} aria-label="Suggestions">
            {groups.length === 0 && <Panel><EmptyState message="Nothing here for this filter." /></Panel>}
            {groups.map((group) => {
              const Icon = KIND_ICON[group.kind];
              return <section className="ai-group" key={group.kind} aria-label={KIND_LABEL[group.kind].title}>
                <div className="ib-group-head">
                  <h2><Icon size={16} aria-hidden="true" /> {KIND_LABEL[group.kind].title} <span className="ai-group-count">{group.cards.length}</span></h2>
                  {group.kind === "bank-match" && strong.length > 0 && onAcceptMany && <button type="button" className="btn primary small" onClick={confirmStrong}
                    disabled={!!state.batch || !!state.pending}>
                    <Zap size={14} aria-hidden="true" /> Confirm {strong.length === 1 ? "the strong match" : `all ${strong.length} strong matches`}
                  </button>}
                </div>
                {group.cards.map((card) => group.kind === "close" ? <CloseInboxCard key={card.id} item={card.item} prefix={prefix} busy={state.dismissing.has(card.item.id)} onDismiss={onDismiss} /> : <InboxCardView key={card.id} card={card} prefix={prefix}
                  busy={card.items.some((item) => state.dismissing.has(item.id))} onAccept={onAccept} onDismiss={onDismiss} />)}
              </section>;
            })}
          </div>
        </>}
    </>}
    {state.pending && <ConfirmAcceptDialog pending={state.pending} userName={userName} onConfirm={onConfirm} onCancel={onCancel} />}
    {state.batch && <ConfirmBatchDialog batch={state.batch} userName={userName} onConfirm={() => onConfirmBatch?.()} onCancel={onCancel} />}
  </div>;
}

export function AiInboxPage({ user }: { user: User }) {
  const state = useInbox();
  const prefix = user.role === "LOCAL_ADMIN" ? "company" : "workspace";
  useEffect(() => { void inboxFlow.refresh(); }, []);
  const agents = useAgentAttention(user);
  return <InboxView state={state} prefix={prefix} userName={user.name} agentRows={<AgentAttention user={user} rows={agents.rows} />}
    agents={agents.loading ? "loading" : agents.rows.length ? "open" : "clear"}
    onRetry={() => { void inboxFlow.refresh(); void agents.refresh(); }}
    onAccept={(item, action) => { inboxFlow.requestAccept(item, action); }}
    onAcceptMany={(entries) => { inboxFlow.requestAcceptMany(entries); }}
    onConfirm={() => void inboxFlow.confirm()} onConfirmBatch={() => void inboxFlow.confirmBatch()}
    onCancel={() => inboxFlow.cancel()}
    onDismiss={(item) => void inboxFlow.dismiss(item.id)} />;
}
