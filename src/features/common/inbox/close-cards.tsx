"use client";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, ClipboardList, Lock, Sparkles } from "lucide-react";
import { CopyRequestButton } from "@/features/common/close/close-page";
import { resolveEvidenceHref, type InboxItem } from "./inbox-contract";
import { readable } from "@/lib/format";

/**
 * The month-end close assistant's AI Inbox cards (backend services/close/inbox.py):
 *   CLOSE_MISSING_DOCS: documents to ask the client for, with the copy-only request list;
 *   CLOSE_READY: every blocking check passes, so a local admin can review and sign off.
 * Both open the Close page. Nothing is sent or posted from a card. Registered in ai-inbox-page.tsx for kind "close".
 */
export const CLOSE_KINDS = new Set(["CLOSE_MISSING_DOCS", "CLOSE_READY"]);
export const isCloseItem = (item: Pick<InboxItem, "rawKind">) => CLOSE_KINDS.has(item.rawKind.toUpperCase());

export function CloseInboxCard({ item, prefix, busy, onDismiss }: {
  item: InboxItem; prefix: string; busy: boolean; onDismiss: (item: InboxItem) => void;
}) {
  const ready = item.rawKind.toUpperCase() === "CLOSE_READY";
  const links = item.actions.filter((action) => action.method === "LINK")
    .map((action) => ({ action, href: resolveEvidenceHref(action.path, prefix) })).filter((entry) => entry.href);
  const Icon = ready ? CalendarCheck : ClipboardList;
  return <article className={`ib-card ib-close-card${ready ? " is-ready" : ""}`} data-kind="close" data-close-kind={item.rawKind}
    data-severity={item.severity} aria-label={item.title}>
    <header className="ib-card-head">
      <span className="ib-kind-icon" aria-hidden="true"><Icon size={16} /></span>
      <div className="ib-card-title">
        <h3>{ready
          ? <span className="ib-close-ready-pill"><CheckCircle2 size={12} aria-hidden="true" /> Ready</span>
          : <span className={`ib-sev is-${item.severity}`}>{item.severity === "high" ? "High" : item.severity === "low" ? "Low" : "Medium"}<span className="ib-sr"> priority</span></span>}
          {" "}<span className="ib-headline">{readable(item.title)}</span></h3>
        <p className="ib-meta"><span>{readable(item.why)}</span></p>
      </div>
    </header>
    <div className="ib-card-body">
      <ul className={ready ? "ib-close-checks" : "ib-close-missing"} aria-label={ready ? "Checks" : "What to ask the client for"}>
        {item.evidence.map((entry, index) => <li key={`${entry.label}-${index}`}>
          {ready && <CheckCircle2 size={14} aria-hidden="true" />}
          <strong>{readable(entry.label)}</strong>
          {!ready && entry.value && <span>{readable(entry.value)}</span>}
        </li>)}
      </ul>
      {item.basis.includes("Pattern") && <p className="ib-close-ai"><Sparkles size={12} aria-hidden="true" /> Includes an AI suggestion from the supplier&apos;s billing pattern. Check it before asking.</p>}
    </div>
    <footer className="ib-actions">
      {item.draft && <CopyRequestButton request={{ subject: readable(item.draft.subject), body: readable(item.draft.body), lines: [], count: 1,
        wording: item.draft.wording ?? "template", note: "" }} />}
      {links.map(({ action, href }) => <Link key={`${action.path}-${action.label}`} className={`btn small${ready ? " primary" : ""}`} href={href!}>
        {ready && <Lock size={14} aria-hidden="true" />} {action.label}
      </Link>)}
      <button type="button" className="btn small ib-dismiss" disabled={busy} onClick={() => onDismiss(item)} aria-label={`Dismiss: ${item.title}`}>Dismiss</button>
      {item.draft && <details className="ib-draft">
        <summary>Preview the request list</summary>
        <pre className="ai-draft-body">{readable(item.draft.body)}</pre>
        <small>Nothing is sent from here. Copy it into WhatsApp or your own email.</small>
      </details>}
    </footer>
  </article>;
}
