"use client";
import { useRef, useState, type FormEvent } from "react";
import { OctagonX } from "lucide-react";
import type { User } from "@/types";
import { ErrorState, Field, Modal, StatusBadge } from "@/components/common/ui";
import {
  REASON_MAX, resumeAutomation, stopAutomation, type AgentPolicy, type StopTarget,
} from "@/lib/api/agent-supervision.service";
import { formatDateTime } from "@/lib/format";
import { failureOutcome, ownStop, stopTargetName } from "./supervision-logic";

/**
 * FE-02: the company's stop switch (plan 5.11). An accountant and a local admin can both stop; only a local admin
 * resumes, and both give a reason. The server holds the rule; here the button is simply not shown to an accountant.
 */
export type StopRequest = { target: StopTarget; resume: boolean };

/** The header button. While the company is stopped the notice below it carries the way back. */
export function PauseButton({ policy, onRequest }: { policy: AgentPolicy; onRequest: (request: StopRequest) => void }) {
  if (ownStop(policy)) return null;
  return (
    <button type="button" className="btn danger" onClick={() => onRequest({ target: { kind: "company" }, resume: false })}>
      <OctagonX size={16} aria-hidden="true" /> Pause all automatic actions
    </button>
  );
}

export function StopNotice({ policy, user, onRequest }: { policy: AgentPolicy; user: User; onRequest: (request: StopRequest) => void }) {
  const stop = ownStop(policy);
  if (!stop && !policy.stops.platformHold) return null;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-container border border-warn-line bg-warn-bg px-4 py-3 text-base text-ink">
      <div className="min-w-0">
        {stop && <>
          <p className="m-0"><StatusBadge status="PAUSED" /> <strong>All automatic actions are paused.</strong> People can work as usual.</p>
          <p className="m-0 mt-1 text-sm wrap-anywhere">
            {stop.pausedBy === user.id ? "You paused them" : "Paused"} on {formatDateTime(stop.pausedAt)}{stop.reason ? `: ${stop.reason}` : "."}
          </p>
        </>}
        {policy.stops.platformHold && (
          <p className={stop ? "m-0 mt-2" : "m-0"}><strong>The platform has stopped the agents for this company.</strong> Only the platform&apos;s admin can lift that.</p>
        )}
      </div>
      {stop && (user.role === "LOCAL_ADMIN"
        ? <button type="button" className="btn" onClick={() => onRequest({ target: { kind: "company" }, resume: true })}>Resume</button>
        : <span className="text-sm text-ink-muted">A local admin can resume them.</span>)}
    </div>
  );
}

/** One dialog for stopping and resuming the company, a lane or an agent: what will happen, the reason, one button. */
export function StopDialog({ request, policy, onClose, onDone, onFailed }: {
  request: StopRequest; policy: AgentPolicy; onClose: () => void; onDone: (message: string) => void; onFailed: () => void;
}) {
  const { target, resume } = request;
  const company = target.kind === "company";
  const name = stopTargetName(target);
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (!reason.trim()) return setMissing(true);
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      if (resume) {
        await resumeAutomation(target, reason);
        onDone(`${name}: resumed.`);
      } else {
        const answer = await stopAutomation(target, reason);
        onDone(answer.alreadyPaused ? `${name}: already paused. The first reason was kept.` : `${name}: paused.`);
      }
    } catch (error) {
      setFailure(failureOutcome(error).message);
      setBusy(false);
      // The answer may be lost after the server acted, or a colleague acted first: show what is true now.
      onFailed();
    } finally {
      sending.current = false;
    }
  }

  const title = company ? (resume ? "Resume automatic actions" : "Pause all automatic actions") : `${resume ? "Resume" : "Pause"}: ${name}`;
  return (
    <Modal title={title} onClose={onClose} closeDisabled={busy}>
      <form className="panel-body" onSubmit={submit} noValidate>
        {resume
          ? <p>{company
            ? "Every lane goes back to the mode it had. A lane or an agent with its own pause stays paused."
            : "It goes back to the mode it had."}{policy.stops.platformHold && " The platform's own stop stays in force."}</p>
          : <ul className="my-2 list-disc pl-5">
            <li>{company ? "No agent acts in any lane from the next step on." : "It stops acting from the next step on."}</li>
            <li>The work waits for a person. Nothing already done is undone.</li>
            <li>Only a local admin can resume.</li>
          </ul>}
        <Field label="Reason *" hint="The audit log keeps it with your name." error={missing && !reason.trim() ? "Give a reason." : undefined}>
          <textarea required maxLength={REASON_MAX} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        {failure && <ErrorState message={failure} />}
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className={`btn ${resume ? "primary" : "danger"}`} disabled={busy}>
            {busy ? (resume ? "Resuming…" : "Pausing…") : resume ? "Resume" : "Pause"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
