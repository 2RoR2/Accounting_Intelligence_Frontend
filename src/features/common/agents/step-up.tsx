"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ErrorState, Field, Modal } from "@/components/common/ui";
import { sendStepUpCode } from "@/lib/api/agent-supervision.service";
import { codeProblem, withFreshCode } from "./supervision-logic";

/**
 * FE-02 for RBAC-05: the prompt for a fresh authenticator code. The server decides when one is needed and refuses the
 * change before writing anything; the change is then sent once more, and only after the server took the code. The code
 * lives in this dialog's own state until it is sent, and nowhere else.
 */
export function useFreshCode() {
  const [open, setOpen] = useState(false);
  const answer = useRef<((given: boolean) => void) | null>(null);
  const settle = useCallback((given: boolean) => { answer.current?.(given); answer.current = null; }, []);
  // A page left while the dialog is open counts as a cancel.
  useEffect(() => () => settle(false), [settle]);
  const run = useCallback(<T,>(work: () => Promise<T>) => withFreshCode(work, () => new Promise<boolean>((resolve) => {
    answer.current = resolve;
    setOpen(true);
  })), []);
  const done = (given: boolean) => { setOpen(false); settle(given); };
  return { run, dialog: open ? <FreshCodeDialog onDone={done} /> : null };
}

function FreshCodeDialog({ onDone }: { onDone: (given: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  return <Modal title="Confirm it is you" onClose={() => onDone(false)} closeDisabled={busy}>
    <CodeForm busy={busy} setBusy={setBusy} onDone={onDone} />
  </Modal>;
}

/** Its own component, so that it mounts with the open dialog and can take the focus. */
function CodeForm({ busy, setBusy, onDone }: { busy: boolean; setBusy: (busy: boolean) => void; onDone: (given: boolean) => void }) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  const sending = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const valid = /^\d{6}$/.test(code);
  useEffect(() => { input.current?.focus(); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (!valid) return setProblem("Enter the 6 digits from your authenticator app.");
    sending.current = true;
    setBusy(true);
    setProblem("");
    try {
      await sendStepUpCode(code);
      onDone(true);
    } catch (error) {
      setCode(""); // a code works once
      setProblem(codeProblem(error));
      setBusy(false);
      input.current?.focus();
    } finally {
      sending.current = false;
    }
  }

  return (
    <form className="panel-body agents-code" onSubmit={submit} noValidate>
      <p>This change needs a fresh code from your authenticator app. Nothing has been changed yet.</p>
      <Field label="Authenticator code" hint="6 digits. If you just used one, wait for the next.">
        <input ref={input} type="text" inputMode="numeric" autoComplete="off" maxLength={6} value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
      </Field>
      {problem && <ErrorState message={problem} />}
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => onDone(false)}>Cancel</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Checking…" : "Confirm"}</button>
      </div>
    </form>
  );
}
