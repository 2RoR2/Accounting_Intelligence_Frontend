"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Sparkles, X } from "lucide-react";
import type { Document, User } from "@/types";
import { placeText, readFields, SourceLink } from "@/components/common/documents/source-link";
import { DataTable, EmptyState, ErrorState, Field, LoadingState, Modal, Money, Panel, type Column } from "@/components/common/ui";
import { ProposalPayeeNote } from "@/features/common/documents/review/payee-hold";
import { useResource } from "@/features/common/hooks/use-resource";
import { useReviewTimer } from "@/features/common/reports/use-review-timer";
import { AGENT_ACTIONS_LIMIT, getAgentAction, getAgentActions, type AgentAction, type AgentActionDetail } from "@/lib/api/agents.service";
import { approveAgentAction, REASON_MAX, rejectAgentAction } from "@/lib/api/agent-supervision.service";
import { getDocuments } from "@/lib/api/document.service";
import { documentDisplayName } from "@/lib/document-display-name";
import { formatDate } from "@/lib/format";
import { proposerName, reasonText, words } from "./agent-words";
import { EvidenceSplit, JournalTable, loadEvidence, partyName, postedLines, type Evidence } from "./evidence-pane";
import {
  approvalBlock, approvedOutcome, bankFacts, canApprove, cannotDecideText, checkText, failureOutcome, invoiceNumber, isCleanBill,
  fieldText, notAutomaticReasons, proposalChecks, proposalDocumentId, proposalJournalId, proposalNote, proposalRevision, proposedJournal,
  recordedOutcome, verifiedFields, type Outcome,
} from "./supervision-logic";

/** FE-02: the open proposals, read once for both lists and their counts. `full`: the server had more than it gave. */
export interface Proposals { actions: AgentAction[]; documents: Map<string, Document>; full: boolean }
export async function loadProposals(user: User): Promise<Proposals> {
  // An approved proposal that never finished is still open: approving it again finishes it.
  const [pending, approved, documents] = await Promise.all([
    getAgentActions({ status: "pending" }), getAgentActions({ status: "approved" }),
    getDocuments(user).catch(() => [] as Document[]), // names only: the lists work without them
  ]);
  return {
    actions: [...pending, ...approved.filter((action) => !pending.some(({ id }) => id === action.id))],
    documents: new Map(documents.map((doc) => [doc.id, doc])),
    full: [pending, approved].some((list) => list.length >= AGENT_ACTIONS_LIMIT),
  };
}

const titleOf = (action: AgentAction, documents: Map<string, Document>) =>
  partyName(documents.get(proposalDocumentId(action) ?? "")) ?? action.description ?? words(action.action);
/** The one account a bill is charged to; "3 accounts" when it is split. */
function accountOf(action: AgentAction): string {
  const debits = proposedJournal(action)?.lines.filter((line) => Number(line.debit)) ?? [];
  return debits.length === 1 ? `${debits[0].code}${debits[0].name ? ` ${debits[0].name}` : ""}` : debits.length ? `${debits.length} accounts` : "—";
}
function CheckSummary({ action }: { action: AgentAction }) {
  const failed = proposalChecks(action).filter((check) => !check.passed);
  const count = verifiedFields(action).length;
  return (
    <span className="agents-name">
      {count > 0 && <span className="agents-muted">{count} {count === 1 ? "field" : "fields"} found on the page</span>}
      {failed.length
        ? <span>{failed.length} not met: {checkText(failed[0].key)}{failed.length > 1 ? `, and ${failed.length - 1} more` : ""}</span>
        : <span className="agents-muted">No check failed</span>}
    </span>
  );
}

export function ProposalsTab({ user, kind, proposals, items, onChanged }: {
  user: User; kind: "needs" | "approve"; proposals: Proposals; items: AgentAction[]; onChanged: () => Promise<void>;
}) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [notice, setNotice] = useState("");
  const openId = search.get("proposal");
  const open = (id?: string) => router.replace(`${pathname}?tab=${kind}${id ? `&proposal=${encodeURIComponent(id)}` : ""}`, { scroll: false });
  const index = items.findIndex((action) => action.id === openId);

  async function decided(message: string) {
    // The next one in the list as the person saw it, before the reload takes the decided one out.
    const next = items[index + 1] ?? items[index - 1];
    setNotice(message);
    await onChanged();
    open(index >= 0 ? next?.id : undefined);
  }

  const noticeLine = <p className="agents-done" role="status">{notice && <><Check size={16} aria-hidden="true" /> {notice}</>}</p>;
  if (openId) {
    return <>
      {noticeLine}
      {/* The key starts every proposal from nothing: no page, journal or answer of the one before can stay on screen. */}
      <ProposalReview key={openId} user={user} id={openId} position={index >= 0 ? `${index + 1} of ${items.length}` : ""}
        onBack={() => open()} onDecided={decided} onChanged={onChanged}
        onPrevious={index > 0 ? () => open(items[index - 1].id) : undefined}
        onNext={index >= 0 && index < items.length - 1 ? () => open(items[index + 1].id) : undefined} />
    </>;
  }

  const { documents } = proposals;
  // What a cell shows is worked out here, in the row: the shared table keeps the first render functions it was given.
  const rows = items.map((action) => {
    const title = titleOf(action, documents), doc = documents.get(proposalDocumentId(action) ?? "");
    return { action, title, detail: action.status === "approved" ? "Approved, not finished"
      : isCleanBill(action) ? doc ? invoiceNumber(documentDisplayName(doc, doc.name)) : null
        : bankFacts(action)[0]?.[1] ?? (title === action.description ? null : action.description),
      total: proposedJournal(action)?.debit ?? doc?.totalAmount };
  });
  const columns: Column<(typeof rows)[number]>[] = [
    { label: kind === "approve" ? "Supplier" : "Proposal", sortValue: ({ title }) => title, render: ({ title, detail }) => (
      <div className="agents-proposal"><strong>{title}</strong>{detail && <span className="agents-muted">{detail}</span>}</div>
    ) },
    { label: "Total", sortValue: ({ total }) => Number(total ?? 0), render: ({ total }) => <Money value={total} /> },
    ...(kind === "approve" ? [{ label: "Account", render: ({ action }: (typeof rows)[number]) => <span className="agents-name">{accountOf(action)}</span> }] : []),
    { label: "Checks", render: ({ action }) => <CheckSummary action={action} /> },
    { label: "Agent", render: ({ action }) => proposerName(action.proposedBy), sortValue: ({ action }) => proposerName(action.proposedBy) },
    { label: "Proposed", render: ({ action }) => formatDate(action.createdAt), sortValue: ({ action }) => action.seq },
    { label: "Actions", render: ({ action, title }) => (
      <button type="button" className="btn small" onClick={() => open(action.id)} aria-label={`Review ${title}`}>Review</button>
    ) },
  ];
  return <>
    {noticeLine}
    {proposals.full && <p className="agents-notice" role="note">Only the newest {AGENT_ACTIONS_LIMIT} proposals are read. Older ones show here as these are decided.</p>}
    <Panel title={kind === "approve" ? "To approve" : "Needs you"}
      subtitle={kind === "approve"
        ? "Clean bills the Bills agent has checked. A local admin approves and posts each one, with the page and the journal in view."
        : "Everything else an agent asks a person to decide, with the checks that were not met."}>
      {items.length
        ? <DataTable rows={rows} rowKey={({ action }) => action.id} columns={columns} pageSizes={[25, 50, 100]} />
        : <EmptyState message={kind === "approve" ? "No clean bill is waiting for approval." : "No agent is waiting for a decision."} />}
    </Panel>
  </>;
}

function ProposalReview(props: {
  user: User; id: string; position: string; onBack: () => void; onPrevious?: () => void; onNext?: () => void;
  onDecided: (message: string) => Promise<void>; onChanged: () => Promise<void>;
}) {
  const { user, id, position, onBack, onPrevious, onNext } = props;
  const { data, error, loading, refresh, setData } = useResource(async () => {
    const action = await getAgentAction(id);
    return { action, evidence: await loadEvidence(user, proposalDocumentId(action), proposalJournalId(action)) };
  }, `agent-proposal:${id}`);
  const heading = useRef<HTMLHeadingElement>(null);
  // The review replaces the list, so the focus goes to its heading: a keyboard or screen reader user starts there.
  useEffect(() => { heading.current?.focus(); }, []);
  useReviewTimer(data ? proposalDocumentId(data.action) : undefined);
  const title = data ? partyName(data.evidence.doc) ?? data.action.description ?? words(data.action.action) : "Proposal";
  return (
    <section aria-labelledby="agents-review-title" className="agents-review">
      <div className="agents-review-bar">
        <button type="button" className="btn small" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" /> Back to the list</button>
        {position && <div className="agents-review-steps">
          <span className="agents-muted">{position}</span>
          <button type="button" className="btn small" disabled={!onPrevious} onClick={onPrevious}>Previous</button>
          <button type="button" className="btn small" disabled={!onNext} onClick={onNext}>Next <ArrowRight size={14} aria-hidden="true" /></button>
        </div>}
      </div>
      <h2 id="agents-review-title" ref={heading} tabIndex={-1}>{title}</h2>
      {loading ? <LoadingState variant="review" />
        : error || !data ? <ErrorState message={error || "Unable to load this proposal."} retry={refresh} />
          : <Decision {...props} action={data.action} evidence={data.evidence} retry={() => void refresh()}
            onAction={(action) => setData((current) => current && { ...current, action })} />}
    </section>
  );
}

function Decision({ user, action, evidence, retry, onAction, onDecided, onChanged }: {
  user: User; action: AgentActionDetail; evidence: Evidence; retry: () => void; onAction: (action: AgentActionDetail) => void;
  onDecided: (message: string) => Promise<void>; onChanged: () => Promise<void>;
}) {
  const area = user.role === "LOCAL_ADMIN" ? "company" : "workspace";
  const [busy, setBusy] = useState<"" | "approve" | "reject" | "check">("");
  const [outcome, setOutcome] = useState<Outcome>();
  const [rejecting, setRejecting] = useState(false);
  const [field, setField] = useState<string>();
  // Set before the request leaves, so a second click in the same moment sends nothing.
  const sending = useRef(false);
  const clean = isCleanBill(action);
  const documentId = proposalDocumentId(action);
  const journal = proposedJournal(action);
  // The boxes belong to the reading of one revision: a document changed since the proposal is not outlined.
  const revision = proposalRevision(action);
  const stale = revision !== undefined && evidence.doc?.contentRevision !== undefined && evidence.doc.contentRevision !== revision;
  const shown = stale && evidence.extraction ? { ...evidence, extraction: { ...evidence.extraction, fields: {} } } : evidence;
  const fields = readFields(shown.extraction, verifiedFields(action));
  const source = useSourceReturn(setField);
  const checks = proposalChecks(action);
  const why = notAutomaticReasons(action);
  const facts = bankFacts(action);
  const block = approvalBlock(action, evidence);
  const unknown = outcome?.kind === "unknown";
  const mayDecide = canApprove(action);

  /** Reads what the server recorded. Until it answers, neither button comes back. */
  async function check() {
    setBusy("check");
    try {
      const now = await getAgentAction(action.id);
      const recorded = recordedOutcome(now.status, now);
      if (recorded?.kind === "done") return await onDecided(recorded.message);
      onAction(now);
      setOutcome(recorded ?? {
        kind: "refused",
        message: now.status === "approved"
          ? "The server recorded the approval, but not the result. You can approve again to finish it: it runs at most once."
          : "The server has not recorded a decision. You can try again: it runs at most once.",
      });
    } catch {
      setOutcome({ kind: "unknown", message: "The server could not be reached, so it is still not known whether this went through." });
    } finally {
      setBusy("");
    }
  }

  async function decide(kind: "approve" | "reject", reason = "") {
    if (sending.current || unknown) return;
    sending.current = true;
    setBusy(kind);
    setOutcome(undefined);
    try {
      const answer = kind === "approve" ? await approveAgentAction(action.id) : await rejectAgentAction(action.id, reason);
      const result: Outcome = kind === "approve" ? approvedOutcome(answer) : { kind: "done", message: "Rejected. Nothing was posted." };
      if (result.kind === "done") return await onDecided(result.message);
      setOutcome(result);
      await check();
    } catch (error) {
      const failure = failureOutcome(error);
      setRejecting(false);
      setOutcome(failure);
      if (failure.kind === "unknown") await check();
      else {
        // Refused or failed: show the proposal as it is now, and take it out of the list if it is no longer open.
        await getAgentAction(action.id).then(onAction, () => undefined);
        void onChanged();
      }
    } finally {
      sending.current = false;
      setBusy("");
    }
  }

  return (
    <EvidenceSplit evidence={shown} documentId={documentId} fields={fields} selected={field} onSelect={setField} retry={retry}
      onBack={field ? source.back : undefined}>
      <p className="agents-by"><Sparkles size={14} aria-hidden="true" className="text-ai" /> {proposerName(action.proposedBy)} proposed this on {formatDate(action.createdAt)}</p>
      <p className="agents-ask">{action.description}</p>
      {facts.length > 0 && <dl className="agents-pairs">{facts.map(([name, value]) => <div className="agents-pair" key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
      {documentId && <ProposalPayeeNote documentId={documentId} revision={evidence.doc?.contentRevision} />}
      {proposalNote(action) && <p>Reason given when it was flagged: {proposalNote(action)}</p>}
      {journal && <JournalTable title={clean ? "Journal to post" : "Journal"} date={journal.date} lines={journal.lines} />}
      {evidence.journal && <JournalTable title="Posted journal to reverse" date={evidence.journal.date} lines={postedLines(evidence.journal)} />}

      {outcome && <p className={outcome.kind === "failed" || outcome.kind === "unknown" ? "agents-problem" : "agents-notice"} role="alert">
        {outcome.kind === "unknown" && <strong>Outcome not known. </strong>}{outcome.message}</p>}
      {mayDecide ? <>
        {block && !unknown && <p className="agents-problem" role="alert">{block}</p>}
        <div className="agents-decide">
          {unknown || busy === "check"
            ? <button type="button" className="btn" disabled={busy !== ""} onClick={() => void check()}>{busy ? "Checking…" : "Check again"}</button>
            : <>
              <button type="button" className="btn primary" disabled={busy !== "" || !!block} onClick={() => void decide("approve")}>
                {busy === "approve" ? (clean ? "Posting…" : "Approving…") : clean ? "Approve and post" : "Approve"}
              </button>
              <button type="button" className="btn" disabled={busy !== ""} onClick={() => setRejecting(true)}>Reject proposal</button>
            </>}
          {documentId && <Link className="text-link" href={`/${area}/documents/${encodeURIComponent(documentId)}`}>Open the document</Link>}
        </div>
      </> : <p className="agents-notice">{action.status === "pending" || action.status === "approved" ? cannotDecideText(action) : `This proposal is closed: ${words(action.status).toLowerCase()}.`}</p>}

      {checks.length > 0 && <section aria-label="Checks">
        <h3 className="agents-subhead">Checks</h3>
        <ul className="agents-checks">
          {checks.map((item) => (
            <li key={item.key} className={item.passed ? "" : "is-failed"}>
              {item.passed ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
              <span>{item.passed ? "Met" : "Not met"}: {checkText(item.key)}{!item.passed && item.detail ? ` (${item.detail})` : ""}</span>
            </li>
          ))}
        </ul>
      </section>}
      {why.length > 0 && <section aria-label="Why a person decides">
        <h3 className="agents-subhead">Why a person decides</h3>
        <ul className="agents-reasons">{why.map((code) => <li key={code}>{reasonText(code)}</li>)}</ul>
      </section>}
      {fields.length > 0 && <section aria-label="Fields found on the page">
        <h3 className="agents-subhead">Fields found on the page<span className="agents-muted">Choose one to see where it was read</span></h3>
        <ul className="agents-fields">
          {fields.map((item) => (
            <li key={item.key}>
              <SourceLink ref={source.ref(item.key)} selected={field === item.key} onSelect={() => source.open(item.key)}
                label={shown.extraction?.fields[item.key]?.label ?? words(item.key)}
                value={fieldText(item.key, item.value, shown.extraction?.fields.currency?.value)}
                place={placeText(shown.extraction?.fields[item.key]?.evidence, item.pages)} />
            </li>
          ))}
        </ul>
      </section>}
      {rejecting && <RejectDialog clean={clean} busy={busy === "reject"} onClose={() => setRejecting(false)} onReject={(reason) => void decide("reject", reason)} />}
    </EvidenceSplit>
  );
}

/**
 * Where the page sits above the list (a narrow screen), choosing a field brings the page into view, and the button
 * under it gives the focus back to the field.
 */
function useSourceReturn(select: (key: string) => void) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const last = useRef("");
  return {
    ref: (key: string) => (element: HTMLButtonElement | null) => { if (element) buttons.current.set(key, element); else buttons.current.delete(key); },
    open: (key: string) => {
      last.current = key;
      select(key);
      const page = buttons.current.get(key)?.closest(".agents-split")?.querySelector(".agents-source");
      const box = page?.getBoundingClientRect();
      if (page && box && (box.bottom < 120 || box.top > window.innerHeight - 120)) page.scrollIntoView({ block: "start" });
    },
    back: () => {
      const button = buttons.current.get(last.current);
      button?.scrollIntoView({ block: "center" });
      button?.focus();
    },
  };
}

function RejectDialog({ clean, busy, onClose, onReject }: { clean: boolean; busy: boolean; onClose: () => void; onReject: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim()) onReject(reason);
    else setMissing(true);
  }
  return (
    <Modal title="Reject proposal" onClose={onClose} closeDisabled={busy}>
      <form className="panel-body" onSubmit={submit} noValidate>
        <p>{clean
          ? "Nothing is posted. The bill itself stays in review: to return it to the accountant, open the document afterwards."
          : "Nothing is changed. The work stays with a person."}</p>
        <Field label="Reason *" hint="The agent log keeps it with your name." error={missing && !reason.trim() ? "Give a reason." : undefined}>
          <textarea required rows={3} maxLength={REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Rejecting…" : "Reject proposal"}</button>
        </div>
      </form>
    </Modal>
  );
}
