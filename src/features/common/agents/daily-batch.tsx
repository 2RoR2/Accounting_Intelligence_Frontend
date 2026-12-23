"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ChevronDown, Flag } from "lucide-react";
import type { Document, User } from "@/types";
import { DataTable, EmptyState, ErrorState, Field, LoadingState, Modal, Money, Panel } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  BATCH_REASON_MAX, closeReviewBatch, getReviewBatch, markBatchItem, prepareReviewBatches,
  type BatchEntry, type BatchList, type BatchView,
} from "@/lib/api/agent-supervision.service";
import { formatDate, formatMoney } from "@/lib/format";
import { laneName, words } from "./agent-words";
import { EvidenceSplit, JournalTable, loadEvidence, partyName, postedLines } from "./evidence-pane";
import { daysWithoutBatch, failureOutcome, firstBatch, itemsToCheck, nextToMark, pickedText } from "./supervision-logic";

/**
 * FE-02: the daily review batch (plan 5.10, AG-17). What the agents did by themselves on one day, in three parts:
 * picked by a rule, drawn at random, and not selected. Each item opens in place with its page and its journal, so a
 * whole batch is reviewed without leaving the screen.
 */
export function DailyBatchTab({ user, batches, documents, onChanged }: {
  user: User; batches: BatchList; documents: Map<string, Document>; onChanged: () => Promise<void>;
}) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [preparing, setPreparing] = useState(false);
  const [failure, setFailure] = useState("");
  const days = [...batches.items].sort((a, b) => b.date.localeCompare(a.date));
  const current = days.find((item) => item.id === search.get("batch")) ?? firstBatch(days);
  const without = daysWithoutBatch(batches.unreviewedDays, days);

  async function prepare() {
    setPreparing(true);
    setFailure("");
    try { await prepareReviewBatches(); } catch (error) { setFailure(failureOutcome(error).message); }
    await onChanged();
    setPreparing(false);
  }

  return <>
    {(batches.missing || batches.overdue) && <p className="agents-problem" role="status">
      <strong>{batches.missing ? "A daily batch is missing." : "A daily batch is overdue."}</strong> The lanes that are checked afterwards
      have stopped, and people do that work. They start again when {batches.missing ? "the batch is made" : "the batch is reviewed"}.</p>}
    {without.length > 0 && <div className="agents-notice agents-row">
      <span>No batch yet for {without.map((day) => formatDate(day)).join(", ")}. It is made after the day ends. If it is still missing at 12 noon the next day, the lanes that are checked afterwards stop.</span>
      <button type="button" className="btn small" disabled={preparing} onClick={() => void prepare()}>{preparing ? "Preparing…" : "Prepare the batch"}</button>
    </div>}
    {failure && <ErrorState message={failure} />}
    <Panel title="Daily batch" subtitle="What the agents did by themselves, checked by a person afterwards."
      action={days.length > 0 && <label className="agents-day">Day
        <select value={current?.id ?? ""} onChange={(event) => router.replace(`${pathname}?tab=batch&batch=${encodeURIComponent(event.target.value)}`, { scroll: false })}>
          {days.map((day) => <option key={day.id} value={day.id}>{formatDate(day.date)}{day.status === "closed" ? ", reviewed" : day.overdue ? ", overdue" : ""}</option>)}
        </select>
      </label>}>
      {current
        ? <Batch key={current.id} user={user} id={current.id} documents={documents} onChanged={onChanged} />
        : <EmptyState message="The agents have done nothing by themselves yet, so there is nothing to check." />}
    </Panel>
  </>;
}

function Batch({ user, id, documents, onChanged }: { user: User; id: string; documents: Map<string, Document>; onChanged: () => Promise<void> }) {
  const { data: batch, error, loading, refresh, setData } = useResource(() => getReviewBatch(id), `agent-batch:${id}`);
  const [openId, setOpenId] = useState<string>();
  const [flagging, setFlagging] = useState<BatchEntry>();
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const sending = useRef(false);
  if (loading) return <LoadingState variant="table" />;
  if (error || !batch) return <ErrorState message={error || "Unable to load this batch."} retry={refresh} />;

  /** One write at a time. After a refusal or a lost answer the batch is read again, so a verdict on screen is a stored one. */
  async function write(key: string, work: () => Promise<BatchView>, done: (view: BatchView) => void) {
    if (sending.current) return;
    sending.current = true;
    setBusy(key);
    setFailure("");
    setNotice("");
    try {
      const view = await work();
      setData(view);
      done(view);
      void onChanged();
    } catch (reason) {
      const outcome = failureOutcome(reason);
      setFlagging(undefined);
      const stored = await getReviewBatch(id).then((view) => { setData(view); return true; }, () => false);
      setFailure(outcome.kind === "unknown" && stored
        ? "The answer did not arrive. The batch was read again: it now shows what the server recorded."
        : outcome.message);
    } finally {
      sending.current = false;
      setBusy("");
    }
  }
  const mark = (entry: BatchEntry, verdict: "fine" | "flagged", reason?: string) =>
    write(`${verdict}:${entry.actionId}`, () => markBatchItem(id, entry.actionId, verdict, reason), (view) => {
      setFlagging(undefined);
      setOpenId(nextToMark(view, entry.actionId));
      setNotice(verdict === "fine" ? "Marked fine." : "Flagged. A local admin decides whether to reverse it.");
    });

  const nameOf = (entry: BatchEntry) => partyName(documents.get(entry.documentId ?? "")) ?? words(entry.action);
  const total = batch.counts.posted ?? itemsToCheck(batch).length + batch.notSelected.items;
  const toCheck = itemsToCheck(batch).length;
  const rates = [...new Set(batch.sample.map((entry) => entry.oneIn).filter(Boolean))];
  const closed = batch.status === "closed";
  const part = (entries: BatchEntry[]) => entries.map((entry) => (
    <Item key={entry.actionId} entry={entry} user={user} name={nameOf(entry)} closed={closed} busy={busy}
      open={openId === entry.actionId} onToggle={() => setOpenId(openId === entry.actionId ? undefined : entry.actionId)}
      onFine={() => void mark(entry, "fine")} onFlag={() => setFlagging(entry)} />
  ));
  return (
    <div className="agents-batch">
      <p className="agents-sum"><strong>{formatDate(batch.date)}</strong>: {total} automatic {total === 1 ? "item" : "items"}, {toCheck} to check
        {batch.counts.value ? `, ${formatMoney(batch.counts.value)} in all` : ""}.</p>
      <p className="agents-done" role="status">{notice && <><Check size={16} aria-hidden="true" /> {notice}</>}</p>
      {failure && <p className="agents-problem" role="alert">{failure}</p>}

      <h3 className="agents-subhead">Picked by rule ({batch.picked.length})</h3>
      {batch.picked.length ? <ul className="agents-items">{part(batch.picked)}</ul> : <p className="agents-muted">No rule picked an item.</p>}
      <h3 className="agents-subhead">Random sample ({batch.sample.length}){rates.length > 0 && <span className="agents-muted">{rates.map((rate) => `1 in ${rate}`).join(", ")}</span>}</h3>
      {batch.sample.length ? <ul className="agents-items">{part(batch.sample)}</ul> : <p className="agents-muted">Nothing was drawn.</p>}
      <h3 className="agents-subhead">Not selected ({batch.notSelected.items}){batch.notSelected.value && <span className="agents-muted">{formatMoney(batch.notSelected.value)}</span>}</h3>
      {batch.notSelected.list.length > 0 && <details className="agents-rest">
        <summary>Show all</summary>
        <DataTable rows={batch.notSelected.list.map((entry) => ({ ...entry, name: nameOf(entry) }))} rowKey={(entry) => entry.actionId} pageSizes={[25, 50, 100]} columns={[
          { label: "Item", render: (entry) => <span className="agents-name">{entry.name}</span> },
          { label: "Lane", render: (entry) => <span className="agents-name">{laneName(entry.lane)}</span> },
          { label: "Amount", render: (entry) => <Money value={entry.amount} />, sortValue: (entry) => Number(entry.amount ?? 0) },
          { label: "Posted", render: (entry) => formatDate(entry.executedAt) },
        ]} />
      </details>}

      <div className="agents-decide agents-close">
        {closed
          ? <p className="m-0"><Check size={16} aria-hidden="true" /> Reviewed on {formatDate(batch.closedAt)}{batch.closedBy === user.id ? " by you" : ""}.</p>
          : <>
            <button type="button" className="btn primary" disabled={batch.toMark > 0 || busy !== ""}
              onClick={() => void write("close", () => closeReviewBatch(id), () => setNotice("Batch reviewed."))}>
              {busy === "close" ? "Saving…" : "Mark batch reviewed"}
            </button>
            <span className="text-sm text-ink-muted">{batch.toMark > 0 ? `${batch.toMark} left to check` : "Every item is checked"}</span>
          </>}
      </div>
      {flagging && <FlagDialog busy={busy !== ""} onClose={() => setFlagging(undefined)} onFlag={(reason) => void mark(flagging, "flagged", reason)} />}
    </div>
  );
}

function Item({ entry, name, user, open, closed, busy, onToggle, onFine, onFlag }: {
  entry: BatchEntry; name: string; user: User; open: boolean; closed: boolean; busy: string;
  onToggle: () => void; onFine: () => void; onFlag: () => void;
}) {
  const row = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  // The next item opens by itself after a verdict: bring it into view and move the focus with it.
  useEffect(() => {
    if (open && !wasOpen.current) row.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    <li>
      <button ref={row} type="button" className="agents-item" aria-expanded={open} onClick={onToggle}>
        <span className="agents-item-main"><strong>{name}</strong>
          <span className="agents-muted">{entry.rules.length ? entry.rules.map(pickedText).join(" · ") : laneName(entry.lane)}</span></span>
        <Money value={entry.amount} />
        <span className={`agents-verdict${entry.verdict ? ` is-${entry.verdict}` : ""}`}>
          {entry.verdict === "fine" ? <><Check size={14} aria-hidden="true" /> Fine</> : entry.verdict === "flagged" ? <><Flag size={14} aria-hidden="true" /> Flagged</> : "To check"}
        </span>
        <ChevronDown size={16} aria-hidden="true" className={open ? "rotate-180" : ""} />
      </button>
      {open && <ItemEvidence entry={entry} user={user} closed={closed} busy={busy} onFine={onFine} onFlag={onFlag} />}
    </li>
  );
}

function ItemEvidence({ entry, user, closed, busy, onFine, onFlag }: {
  entry: BatchEntry; user: User; closed: boolean; busy: string; onFine: () => void; onFlag: () => void;
}) {
  const area = user.role === "LOCAL_ADMIN" ? "company" : "workspace";
  const { data, error, loading, refresh } = useResource(() => loadEvidence(user, entry.documentId, entry.journalId), `agent-batch-item:${entry.actionId}`);
  if (loading) return <LoadingState variant="review" />;
  if (error || !data) return <ErrorState message={error || "Unable to load this item."} retry={refresh} />;
  // "Fine" says a person looked at it: not offered while the page or the journal is missing. "Flag" always is.
  const missing = (entry.documentId && !(data.doc && data.extraction)) || (entry.journalId && !data.journal);
  return (
    <div className="agents-item-body">
      <EvidenceSplit evidence={data} documentId={entry.documentId} retry={() => void refresh()}>
        <p className="agents-by">{laneName(entry.lane)}, on {formatDate(entry.executedAt)}{entry.sourceChannel === "email" ? ", came by email" : ""}</p>
        {data.journal
          ? <JournalTable title="Posted journal" date={data.journal.date} lines={postedLines(data.journal)} />
          : entry.journalId ? <p className="agents-problem" role="alert">The journal could not be loaded. <button type="button" className="text-link" onClick={() => void refresh()}>Try again</button></p>
            : <p>This action wrote no journal.</p>}
        {entry.verdict === "flagged" && <p className="agents-notice"><strong>Flagged</strong> {entry.reviewedBy === user.id ? "by you " : ""}on {formatDate(entry.reviewedAt)}: {entry.reason}
          {entry.reversalActionId && <> <Link href={`/${area}/agents?tab=needs&proposal=${encodeURIComponent(entry.reversalActionId)}`}>Open the reversal proposal</Link></>}</p>}
        {!closed && entry.verdict !== "flagged" && <div className="agents-decide">
          {!entry.verdict && <button type="button" className="btn primary" disabled={busy !== "" || !!missing} onClick={onFine}>{busy === `fine:${entry.actionId}` ? "Saving…" : "Fine"}</button>}
          <button type="button" className="btn" disabled={busy !== ""} onClick={onFlag}>Flag</button>
        </div>}
      </EvidenceSplit>
    </div>
  );
}

function FlagDialog({ busy, onClose, onFlag }: { busy: boolean; onClose: () => void; onFlag: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim()) onFlag(reason);
    else setMissing(true);
  }
  return (
    <Modal title="Flag this item" onClose={onClose} closeDisabled={busy}>
      <form className="panel-body" onSubmit={submit} noValidate>
        <ul className="my-2 list-disc pl-5">
          <li>A flag is final: it cannot be taken back.</li>
          <li>A posted journal stays until a local admin approves its reversal.</li>
          <li>The lane goes on full review: its next 20 items are all checked.</li>
        </ul>
        <Field label="What is wrong *" error={missing && !reason.trim() ? "Say what is wrong." : undefined}>
          <textarea required rows={3} maxLength={BATCH_REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn danger" disabled={busy}>{busy ? "Flagging…" : "Flag"}</button>
        </div>
      </form>
    </Modal>
  );
}
