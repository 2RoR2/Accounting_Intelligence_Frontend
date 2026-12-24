"use client";
import { formatDateTime } from "@/lib/format";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle, Banknote, CalendarClock, Check, CheckCircle2, Copy, FileQuestion, Lock, MinusCircle, RefreshCw,
  ShieldCheck, Sparkles, XCircle,
} from "lucide-react";
import { ErrorState, LoadingState, Modal, PageHeader } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { getClose, signOffClose } from "@/lib/api/close.service";
import type { User } from "@/types";
import {
  KIND_TEXT, headline, money, requestClipboardText, ringDash, scoreTone, shortDate, signOffButton,
  type CloseCheck, type CloseState, type MissingDocument, type RequestList,
} from "./close-contract";
import { openStepsNote, type BoardState } from "./board-contract";
import { BooksBalance } from "./books-balance";
import { CloseBoard } from "./close-board";
import { emitMonthClosed } from "./close-events";
import { EvidenceList, pageHref } from "./close-parts";
// Styles: src/styles/close.css, imported by both route-content files (a stylesheet cannot load under the node test runner).

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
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
    return ok;
  } catch { return false; }
}

/** Copies the request list. Nothing is sent: the text goes on the clipboard for WhatsApp or the person's own email. */
export function CopyRequestButton({ request, primary = true, copy = copyText }: { request: RequestList; primary?: boolean; copy?: (text: string) => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <>
    <button type="button" className={`btn small${primary ? " primary" : ""}`} disabled={!request.body}
      onClick={() => void copy(requestClipboardText(request)).then((ok) => setState(ok ? "copied" : "failed"))}>
      {state === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {state === "copied" ? "Copied" : "Copy request list"}
    </button>
    <span className="cl-sr" role="status">{state === "copied" ? "Request list copied to the clipboard." : state === "failed" ? "Could not copy. Select the text and copy it yourself." : ""}</span>
  </>;
}

// ---------------------------------------------------------------- the score ring

export function ScoreRing({ state }: { state: CloseState }) {
  const radius = 52;
  const { circumference, dash } = ringDash(state.score.percent, radius);
  const tone = state.period.status === "closed" ? "good" : scoreTone(state);
  return <div className={`cl-ring is-${tone}`} role="img" aria-label={`${state.score.label}. ${headline(state)}.`}>
    <svg viewBox="0 0 128 128" aria-hidden="true" focusable="false">
      <circle className="cl-ring-track" cx="64" cy="64" r={radius} />
      <circle className="cl-ring-value" cx="64" cy="64" r={radius} strokeDasharray={`${dash} ${circumference}`} transform="rotate(-90 64 64)" />
    </svg>
    <div className="cl-ring-text" aria-hidden="true">
      <strong>{state.score.passed}<span>/{state.score.total}</span></strong>
      <small>checks pass</small>
    </div>
  </div>;
}

// ---------------------------------------------------------------- checklist

const STATUS_ICON = { pass: CheckCircle2, fail: XCircle, off: MinusCircle } as const;
const STATUS_TEXT = { pass: "Pass", fail: "Fail", off: "Off" } as const;

export function CheckRow({ check, prefix }: { check: CloseCheck; prefix: string }) {
  const Icon = STATUS_ICON[check.status];
  const fixHref = check.fix ? pageHref(check.fix.path, prefix) : undefined;
  const tone = check.status === "fail" && !check.blocking ? "warn" : check.status;
  return <li className={`cl-check is-${tone}`} data-check={check.key}>
    <Icon className="cl-check-icon" size={20} aria-hidden="true" />
    <div className="cl-check-main">
      <div className="cl-check-title">
        <strong>{check.title}</strong>
        <span className="cl-sr"> — {STATUS_TEXT[check.status]}{check.status === "fail" ? (check.blocking ? ", blocks sign-off" : ", does not block sign-off") : ""}.</span>
        {check.status === "fail" && <span className={`cl-tag ${check.blocking ? "is-blocking" : "is-judgement"}`} aria-hidden="true">{check.blocking ? "Blocks sign-off" : "Your call"}</span>}
        {check.status === "off" && <span className="cl-tag is-off" aria-hidden="true">AI off</span>}
      </div>
      <p className="cl-check-detail">{check.detail}</p>
      {check.evidence.length > 0 && check.status !== "pass" && <details className="cl-more">
        <summary>Show {check.evidence.length === 1 ? "the item" : `${check.evidence.length} items`}</summary>
        <EvidenceList items={check.evidence} prefix={prefix} />
      </details>}
    </div>
    {fixHref && check.fix && <Link className="btn small cl-fix" href={fixHref}>{check.fix.label}</Link>}
  </li>;
}

// ---------------------------------------------------------------- missing documents

const KIND_ICON = { bank_payment: Banknote, cash_withdrawal: Banknote, recurring_bill: CalendarClock, other: FileQuestion } as const;

export function MissingRow({ item, prefix }: { item: MissingDocument; prefix: string }) {
  const Icon = KIND_ICON[item.kind];
  const fixHref = item.fix ? pageHref(item.fix.path, prefix) : undefined;
  return <li className={`cl-missing-item is-${item.severity}`} data-kind={item.kind}>
    <div className="cl-missing-head">
      <span className="cl-kind-icon" aria-hidden="true"><Icon size={16} /></span>
      <div className="cl-missing-title">
        <span className="cl-missing-kind">{KIND_TEXT[item.kind]}{item.basis === "Pattern" && <span className="cl-ai"><Sparkles size={11} aria-hidden="true" /> AI suggestion</span>}</span>
        <strong>{item.payee}</strong>
      </div>
      <div className="cl-missing-figures">
        <strong>{item.kind === "recurring_bill" ? "about " : ""}{money(item.amount, item.currency)}</strong>
        <small>{item.kind === "recurring_bill" ? "around " : ""}{shortDate(item.date)}</small>
      </div>
    </div>
    <p className="cl-missing-reason">{item.reason}</p>
    <p className="cl-missing-need"><FileQuestion size={13} aria-hidden="true" /> Ask for: <strong>{item.need}</strong></p>
    <div className="cl-missing-actions">
      {item.evidence.length > 0 && <details className="cl-more">
        <summary>Evidence</summary>
        <EvidenceList items={item.evidence} prefix={prefix} />
      </details>}
      {fixHref && item.fix && <Link className="btn small" href={fixHref}>{item.fix.label}</Link>}
    </div>
  </li>;
}

// ---------------------------------------------------------------- sign-off

export function SignOffDialog({ state, stepsNote, busy, error, onConfirm, onCancel }: {
  state: CloseState; stepsNote?: string | null; busy: boolean; error: string; onConfirm: (note: string) => void; onCancel: () => void;
}) {
  const [note, setNote] = useState("");
  const warnings = state.checks.filter((check) => check.status === "fail" && !check.blocking);
  return <Modal title={`Sign off ${state.period.label}?`} onClose={onCancel} closeDisabled={busy}>
    <div className="cl-dialog">
      <p>Signing off closes <strong>{state.period.label}</strong> in the ledger, so nothing more can be posted into it until it is reopened with a reason. It does not post, pay or send anything.</p>
      <p className="cl-dialog-score"><ShieldCheck size={16} aria-hidden="true" /> {state.score.label}; every blocking check passes.</p>
      {warnings.length > 0 && <div className="cl-dialog-warn" role="note">
        <AlertTriangle size={16} aria-hidden="true" /> <span>You are signing off with {warnings.length === 1 ? "one judgement check" : `${warnings.length} judgement checks`} open: {warnings.map((check) => check.title).join("; ")}.</span>
      </div>}
      {stepsNote && <div className="cl-dialog-warn" role="note"><AlertTriangle size={16} aria-hidden="true" /> <span>{stepsNote} You can still sign off.</span></div>}
      <label className="cl-note">Note for the audit trail (optional)
        <textarea value={note} maxLength={500} rows={3} onChange={(event) => setNote(event.target.value)} placeholder="For example: reviewed with the client on WhatsApp" />
      </label>
      {error && <p className="cl-error" role="alert">{error}</p>}
      <div className="cl-dialog-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn primary" onClick={() => onConfirm(note)} disabled={busy}>
          <Lock size={14} aria-hidden="true" /> {busy ? "Signing off…" : "Sign off and close the month"}
        </button>
      </div>
    </div>
  </Modal>;
}

// ---------------------------------------------------------------- the page

export interface CloseViewProps {
  state: CloseState; prefix: string; isLocalAdmin: boolean; closedNow?: boolean;
  onRefresh: () => void; onPeriod: (code: string) => void; onSignOff: () => void;
  /** FE-06: the close steps, above the score. With them the check list starts folded, unless `checksOpen`. */
  board?: ReactNode; checksOpen?: boolean;
  /** Said beside the sign-off button when the checks pass and steps are still open. It does not block. */
  stepsNote?: string | null;
  /** FE-14: whether the books agree for this month, above the close steps. */
  strip?: ReactNode;
  /** Dialogs, inside the page's own colours. */
  children?: ReactNode;
}

/** The page without its data source, so every state can be rendered and tested. */
export function CloseView({ state, prefix, isLocalAdmin, closedNow = false, onRefresh, onPeriod, onSignOff, board, checksOpen = !board, stepsNote, strip, children }: CloseViewProps) {
  const closed = state.period.status === "closed";
  const button = signOffButton(state, isLocalAdmin);
  const failing = state.checks.filter((check) => check.status === "fail");
  const periods = state.periods.some((p) => p.code === state.period.code) ? state.periods : [state.period, ...state.periods];
  const tone = closed ? "good" : scoreTone(state);
  return <div className={`close-page${closed ? " is-month-closed" : ""}`} data-month-closed={closed ? "true" : undefined}>
    <PageHeader eyebrow="MONTH-END CLOSE" title={`Close ${state.period.label}`}
      description="AccordAI checks the month and finds what is missing. You decide, and you sign off."
      actions={<div className="cl-header-actions">
        <label className="cl-period">
          <span className="cl-sr">Period</span>
          <select value={state.period.code} onChange={(event) => onPeriod(event.target.value)} aria-label="Period to close">
            {periods.map((p) => <option key={p.code} value={p.code}>{p.label}{p.status === "closed" ? " (closed)" : ""}</option>)}
          </select>
        </label>
        <button type="button" className="btn" onClick={onRefresh}><RefreshCw size={14} aria-hidden="true" /> Refresh</button>
      </div>} />

    {strip && <div className="mb-4">{strip}</div>}

    {board}

    <section className={`cl-hero is-${tone}`} aria-labelledby="cl-hero-title">
      <ScoreRing state={state} />
      <div className="cl-hero-text">
        <h2 id="cl-hero-title">{headline(state)}</h2>
        <p>{closed
          ? "Signed off. Posting into this period is locked; reopen it from the ledger with a reason to change it."
          : state.ready
            ? failing.length ? "Every blocking check passes. Review the judgement checks below, then sign off." : "Every check passes. Review the list and sign off."
            : `${state.score.label}. Fix the checks marked "Blocks sign-off" to close the month.`}</p>
        <ul className="cl-hero-facts">
          <li><strong>{state.missing.count}</strong> {state.missing.count === 1 ? "document" : "documents"} to ask the client for</li>
          <li><strong>{failing.length}</strong> {failing.length === 1 ? "check" : "checks"} failing</li>
          {!state.aiAssist && <li className="cl-muted">AI suggestions are off on this server</li>}
        </ul>
        <div className="cl-hero-actions">
          {button.show && <button type="button" className="btn primary" disabled={!button.enabled} onClick={onSignOff}
            aria-describedby={button.reason ? "cl-signoff-reason" : undefined}>
            <Lock size={15} aria-hidden="true" /> Sign off {state.period.label}
          </button>}
          {closed && <span className="cl-closed-pill"><Lock size={14} aria-hidden="true" /> Closed</span>}
          {button.show && button.reason && !button.enabled && <small id="cl-signoff-reason" className="cl-reason">{button.reason}</small>}
        </div>
        {stepsNote && state.ready && !closed && <p className="cl-steps-note">{stepsNote} You can still sign off.</p>}
        {closedNow && <p className="cl-success" role="status"><CheckCircle2 size={16} aria-hidden="true" /> {state.period.label} is signed off and closed.</p>}
      </div>
      {/* The mascot's "Month closed" celebration attaches here (see close-events.ts). */}
      <div className="close-celebration-slot" data-slot="mascot" aria-hidden="true" />
    </section>

    <section className="panel cl-panel" id="missing" aria-labelledby="cl-missing-title">
      <div className="panel-heading">
        <div><h2 id="cl-missing-title">Missing documents</h2><p>{state.missing.count ? state.missing.summary : "Nothing to ask the client for."}</p></div>
        {state.requestList.count > 0 && <CopyRequestButton request={state.requestList} />}
      </div>
      {state.missing.items.length > 0
        ? <ul className="cl-missing">{state.missing.items.map((item) => <MissingRow key={item.id} item={item} prefix={prefix} />)}</ul>
        : <p className="cl-empty"><CheckCircle2 size={18} aria-hidden="true" /> Every bank payment has a document{state.aiAssist ? " and every regular bill has arrived" : ""}.</p>}
      {state.requestList.count > 0 && <details className="cl-request">
        <summary>Preview the request list ({state.requestList.count} {state.requestList.count === 1 ? "line" : "lines"})</summary>
        <pre className="cl-request-body">{state.requestList.body}</pre>
        <p className="cl-request-note">{state.requestList.note || "Nothing is sent from here. Copy it into WhatsApp or your own email."}</p>
      </details>}
    </section>

    <section className="panel cl-panel" aria-label="All pre-close checks">
      <details className="cl-all-checks" open={checksOpen}>
        <summary><strong>All pre-close checks</strong> <span className="cl-muted">{state.score.label}</span></summary>
        <ol className="cl-checks">{state.checks.map((check) => <CheckRow key={check.key} check={check} prefix={prefix} />)}</ol>
      </details>
    </section>

    {state.signOff.history.length > 0 && <section className="panel cl-panel" aria-labelledby="cl-history-title">
      <div className="panel-heading"><div><h2 id="cl-history-title">Sign-off history</h2></div></div>
      <ul className="cl-history">{state.signOff.history.map((entry, index) => <li key={`${entry.at}-${index}`}>
        <strong>{entry.action === "signed_off" ? "Signed off" : entry.action === "closed" ? "Period closed" : "Reopened"}</strong>
        <span>{entry.by}</span>
        <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
        {entry.score && <span className="cl-muted">{entry.score}</span>}
        {entry.note && <span className="cl-muted">“{entry.note}”</span>}
      </li>)}</ul>
    </section>}
    {children}
  </div>;
}

export function ClosePage({ user }: { user: User }) {
  const search = useSearchParams();
  const period = search.get("period") ?? undefined;
  // A new company or month starts afresh: nothing of the last one may show while the next one loads.
  return <CloseMonth key={`${user.tenantId}:${period ?? "suggested"}`} user={user} period={period} pack={search.get("pack")} />;
}

function CloseMonth({ user, period, pack }: { user: User; period: string | undefined; pack: string | null }) {
  const router = useRouter();
  const prefix = user.role === "LOCAL_ADMIN" ? "company" : "workspace";
  const close = useResource(() => getClose(period), `close:${user.tenantId}:${period ?? "suggested"}`);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [closedNow, setClosedNow] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const [board, setBoard] = useState<BoardState | "failed" | undefined>();
  // `?pack=<id>` opens one pack, so another screen can link to it.
  const [packId, setPackId] = useState(pack);
  useEffect(() => setPackId(pack), [pack]);
  const showPack = useCallback((id: string | null) => {
    setPackId(id);
    if (!id && pack) router.replace(`/${prefix}/close${period ? `?period=${encodeURIComponent(period)}` : ""}`);
  }, [pack, period, prefix, router]);

  if (close.error && !close.data) return <ErrorState message={close.error} retry={() => void close.refresh()} />;
  if (!close.data) return <LoadingState />;
  const state = close.data;
  const loaded = board === "failed" ? undefined : board;
  const stepsNote = openStepsNote(loaded);
  const refresh = () => { setRefreshes((count) => count + 1); return close.refresh(); };
  const confirm = async (note: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await signOffClose(state.period.code, note);
      setDialog(false);
      setClosedNow(true);
      await refresh();
      emitMonthClosed({ period: state.period.code, label: state.period.label, score: result.score?.label ?? state.score.label });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The month could not be signed off.");
      void close.refresh();
    } finally {
      setBusy(false);
    }
  };
  return <CloseView state={state} prefix={prefix} isLocalAdmin={user.role === "LOCAL_ADMIN"} closedNow={closedNow}
    onRefresh={() => void refresh()} onSignOff={() => { setError(""); setDialog(true); }}
    onPeriod={(code) => router.push(`/${prefix}/close?period=${encodeURIComponent(code)}`)}
    strip={<BooksBalance user={user} period={state.period} signal={state} />}
    stepsNote={stepsNote} checksOpen={board === "failed" || loaded?.steps.length === 0}
    board={<CloseBoard key={state.period.code} user={user} period={state.period.code} prefix={prefix} refreshes={refreshes} packId={packId} onPack={showPack} onBoard={setBoard} />}>
    {dialog && <SignOffDialog state={state} stepsNote={stepsNote} busy={busy} error={error} onConfirm={(note) => void confirm(note)} onCancel={() => setDialog(false)} />}
  </CloseView>;
}
