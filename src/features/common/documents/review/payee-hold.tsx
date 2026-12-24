"use client";
/**
 * SEC-06 on the review page: why a bill with a changed bank account is held, the numbers on file, the calls made so
 * far, and the form that records one. Only the server lifts the hold; there is no way round it here.
 */
import { useRef, useState, type FormEvent } from "react";
import { Info, PhoneCall, ShieldAlert, ShieldCheck } from "lucide-react";
import { ErrorState, Field, Modal } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { ApiError } from "@/lib/api/client";
import { getPayeeCheck, recordCallBack, type PayeeCheck } from "@/lib/api/payee.service";
import { formatDate, formatDateTime } from "@/lib/format";
import { ANSWERED_BY_MAX, CALL_RESULTS, callBody, callErrors, callFailure, EMPTY_CALL, payeeNotice, resultWords, type CallForm } from "./payee-logic";

/** Null for someone the server does not show it to; approval is still the server's to refuse. */
const readCheck = (documentId: string) => getPayeeCheck(documentId).catch((error: unknown) => {
  if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return null;
  throw error;
});

/** FIXES-18E: what the server says about an account it could not compare. Its words are shown as they come, as plain text. */
function PayeeNote({ notice, heading: Heading }: { notice: NonNullable<PayeeCheck["notice"]>; heading: "h2" | "h3" }) {
  return <section className="payee-hold is-note" aria-label={notice.title}>
    <Heading><Info size={16} aria-hidden="true" /> {notice.title}</Heading>
    <p>{notice.text}</p>
  </section>;
}

/** The same line where an agent's proposal is approved. It informs: the decision's buttons do not wait for it. */
export function ProposalPayeeNote({ documentId, revision }: { documentId: string; revision?: number }) {
  const { data, error, refresh } = useResource(() => readCheck(documentId), `payee-note:${documentId}:${revision ?? ""}`);
  if (error) return <p className="payee-hold is-note" role="status">The bank account check could not be loaded.{" "}
    <button type="button" className="text-link" onClick={() => void refresh()}>Try again</button></p>;
  return data?.notice ? <PayeeNote notice={data.notice} heading="h3" /> : null;
}

/** `version` reads it again when the page has a reason to, such as a refused approval. */
export function PayeeHold({ documentId, revision, version, onStale }: {
  documentId: string; revision: number; version: number; onStale: () => Promise<unknown>;
}) {
  const { data, error, refresh } = useResource(() => readCheck(documentId), `payee:${documentId}:${revision}:${version}`);
  // The form keeps the check it opened with: a call about one account is never sent about another.
  const [calling, setCalling] = useState<PayeeCheck | null>(null);
  const [message, setMessage] = useState<{ failed: boolean; text: string } | null>(null);
  if (error) {
    return <p className="payee-hold is-open" role="status">The bank account check could not be loaded. The server still holds a bill whose account changed.{" "}
      <button type="button" className="text-link" onClick={() => void refresh()}>Try again</button></p>;
  }
  const notice = payeeNotice(data);
  if (!data) return null;
  const note = data.notice && <PayeeNote notice={data.notice} heading="h2" />;
  if (!notice) return note;
  const Icon = notice.tone === "clear" ? ShieldCheck : ShieldAlert;
  const closed = async (result: { failed: boolean; text: string } | null, stale = false) => {
    setCalling(null);
    setMessage(result);
    if (result) await refresh();
    if (stale) await onStale();
  };

  return <>
    {note}
    <section className={`payee-hold is-${notice.tone}`} aria-label="Bank account check">
      <h2><Icon size={16} aria-hidden="true" /> {notice.title}</h2>
      <p>{notice.text}</p>
      {data.numbers.length > 0 && <dl aria-label="Numbers on file">
        {data.numbers.map((number) => <div key={number.id}>
          <dt>{number.name || "Main number"}</dt>
          <dd><a href={`tel:${number.phone.replace(/[^\d+]/g, "")}`}>{number.phone}</a> <small>on file since {formatDate(number.onFileSince)}</small></dd>
        </div>)}
      </dl>}
      {data.callBacks.length > 0 && <>
        <h3>Calls so far</h3>
        <ul>{data.callBacks.map((call) => <li key={call.id}>
          <b>{resultWords(call.result)}</b>, account ending {call.accountLast4}
          <small>{formatDateTime(call.calledAt)} to {call.numberUsed}, by {call.calledByName ?? "a colleague"}{call.answeredBy ? `; ${call.answeredBy} answered` : ""}</small>
        </li>)}</ul>
      </>}
      {message && <p role={message.failed ? "alert" : "status"}><b>{message.text}</b></p>}
      {notice.canRecord && <button type="button" className="btn small" onClick={() => { setMessage(null); setCalling(data); }}>
        <PhoneCall size={14} aria-hidden="true" /> Record a call</button>}
    </section>
    {calling && <CallDialog check={calling} onClosed={closed} />}
  </>;
}

function CallDialog({ check, onClosed }: { check: PayeeCheck; onClosed: (result: { failed: boolean; text: string } | null, stale?: boolean) => Promise<void> }) {
  const [form, setForm] = useState<CallForm>(EMPTY_CALL);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const sending = useRef(false);
  const errors = tried ? callErrors(form) : {};
  const set = (change: Partial<CallForm>) => setForm((now) => ({ ...now, ...change }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    setTried(true);
    if (Object.keys(callErrors(form)).length) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      await recordCallBack(check.documentId, callBody(form, check));
      await onClosed({ failed: false, text: "Call recorded." });
    } catch (error) {
      const { stay, message } = callFailure(error);
      if (stay) { setFailure(message); setBusy(false); }
      else await onClosed({ failed: true, text: message }, true);
    } finally {
      sending.current = false;
    }
  }

  return <Modal title="Record a call to the supplier" onClose={() => void onClosed(null)} closeDisabled={busy}>
    <form className="panel-body payee-call" onSubmit={submit} noValidate>
      <p>Ask them to read out the account they want to be paid to. The bill says it ends <b>{check.accountLast4}</b>. Do not read it to them first.</p>
      <Field label="Number called" error={errors.numberId}>
        <select value={form.numberId} disabled={busy} onChange={(event) => set({ numberId: event.target.value })}>
          <option value="">Choose a number on file</option>
          {check.numbers.map((number) => <option key={number.id} value={number.id}>{number.name ? `${number.name}, ` : ""}{number.phone}</option>)}
        </select>
      </Field>
      <Field label="Date and time of the call" hint="Malaysian time." error={errors.calledAt}>
        <input type="datetime-local" value={form.calledAt} disabled={busy} onChange={(event) => set({ calledAt: event.target.value })} />
      </Field>
      <fieldset disabled={busy}>
        <legend>What happened</legend>
        {CALL_RESULTS.map(([value, label]) => <label key={value}><input type="radio" name="call-result" value={value} checked={form.result === value}
          onChange={() => set({ result: value })} /> {label}</label>)}
        {errors.result && <p role="alert">{errors.result}</p>}
      </fieldset>
      {form.result && form.result !== "no_answer" && <Field label="Who answered" error={errors.answeredBy}>
        <input type="text" value={form.answeredBy} maxLength={ANSWERED_BY_MAX} disabled={busy} onChange={(event) => set({ answeredBy: event.target.value })} />
      </Field>}
      <p><small>A recorded call cannot be changed or removed.</small></p>
      {failure && <ErrorState message={failure} />}
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => void onClosed(null)}>Cancel</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Recording…" : "Record call"}</button>
      </div>
    </form>
  </Modal>;
}
