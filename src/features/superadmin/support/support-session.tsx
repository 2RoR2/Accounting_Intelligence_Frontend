"use client";
/**
 * FIX-01: the Super Admin's support session on screen. The rules live in src/lib/api/support.service.ts; this file
 * draws the dialog that opens one, the banner that shows it, and the gate a company screen shows when it is refused.
 */
import Link from "next/link";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import type { User } from "@/types";
import { ErrorState, Field, LoadingState, Modal, Panel } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { getTenants } from "@/lib/api/tenant.service";
import {
  SUPPORT_DURATIONS,
  SUPPORT_REASON_MAX,
  SUPPORT_REASON_MIN,
  closeSupportDialog,
  endSupportSession,
  getSupportState,
  isSupportSessionPage,
  requestSupportSession,
  setSupportScreen,
  startSupportSession,
  subscribeSupportSession,
  supportDialogCause,
  supportScreenTenant,
  validateSupportReason,
  type SupportDialogRequest,
  type SupportSession,
} from "@/lib/api/support.service";

export function useSupportState() {
  return useSyncExternalStore(subscribeSupportSession, getSupportState, getSupportState);
}

/** "14:05" for 14 minutes 5 seconds. */
export function timeLeft(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Wraps every Super Admin route: tells the client which company's screen is on view, shows the banner while a
 * session is open and the dialog when one is asked for. Records, Processing, Performance and Audit are company screens
 * as a whole.
 */
export function SupportSessionLayer({ user, path, children }: { user: User; path: string[]; children: ReactNode }) {
  const state = useSupportState();
  const screen = supportScreenTenant(path, state.session?.tenantId ?? null);
  // A layout effect runs before any child's data effect, so the first request of a screen already has its scope.
  useLayoutEffect(() => {
    setSupportScreen(screen);
  }, [screen]);
  useLayoutEffect(() => () => setSupportScreen(null), []);
  return (
    <>
      {state.session && <SupportSessionBanner user={user} session={state.session} onCompanyScreen={screen === state.session.tenantId} />}
      {isSupportSessionPage(path) ? <SupportSessionScreen tenantId={screen}>{children}</SupportSessionScreen> : children}
      {state.dialog && <SupportSessionDialog key={`${state.dialog.tenantId}:${state.dialog.cause}`} user={user} request={state.dialog} />}
    </>
  );
}

/**
 * A company screen. Its content loads again whenever a session starts or ends. When the backend refuses it for
 * want of a session, it shows why and a way to open one, instead of the error box, and asks for the dialog. With no
 * company in the address (`tenantId` null) only a session says which one to read, so nothing is requested without it.
 */
export function SupportSessionScreen({ tenantId, children }: { tenantId: string | null; children: ReactNode }) {
  const state = useSupportState();
  const session = state.session && (!tenantId || state.session.tenantId === tenantId) ? state.session : null;
  const sessionKey = session?.id ?? "none";
  // Refusals counted before this content (re)loaded belong to another screen.
  const [baseline, setBaseline] = useState(state.refusals);
  const [asked, setAsked] = useState(baseline);
  const [seenKey, setSeenKey] = useState(sessionKey);
  if (seenKey !== sessionKey) {
    setSeenKey(sessionKey);
    setBaseline(state.refusals);
    setAsked(state.refusals);
  }
  const unnamed = !session && !tenantId;
  const refused = unnamed || (!session && state.refusals > baseline);
  // The dialog opens by itself once for each refusal, and once for a page that needs a session before it can ask.
  const due = state.refusals + (unnamed ? 1 : 0);
  const autoOpen = refused && asked < due && state.lastEnded?.reason !== "user" && !state.dialog;
  useEffect(() => {
    if (!autoOpen) return;
    setAsked(due);
    requestSupportSession(tenantId, supportDialogCause(getSupportState().lastEnded));
  }, [autoOpen, due, tenantId]);
  if (refused) {
    const other = state.session && tenantId && state.session.tenantId !== tenantId ? state.session : null;
    const ended = state.lastEnded && (!tenantId || state.lastEnded.tenantId === tenantId) ? state.lastEnded.reason : null;
    return (
      <Panel title="Support session needed">
        <div className="panel-body flex flex-col items-start gap-3">
          <p>
            {other
              ? `Your support session is for ${other.tenantName}. This screen shows another company's records: open a session for that company to read them.`
              : ended === "expired"
                ? "Your support session ended. Open a new one to keep reading this company's records."
                : ended === "user"
                  ? "You ended the support session. Open a new one to read this company's records again."
                  : !tenantId
                    ? "This screen shows one company's data. A Super Admin reads it only inside a support session."
                    : "This screen shows the company's financial records. A Super Admin reads them only inside a support session."}
          </p>
          <p>A session is read-only and lasts 15 or 30 minutes. The reason and every page you open are written to the company&apos;s audit log.</p>
          <button type="button" className="btn primary" onClick={() => requestSupportSession(tenantId, "manual")}>
            <ShieldCheck size={16} aria-hidden="true" /> Open support session
          </button>
        </div>
      </Panel>
    );
  }
  return <SupportContent key={sessionKey}>{children}</SupportContent>;
}

function SupportContent({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** The company page's header action: open a session for this company, or end the one that is open for it. */
export function SupportSessionButton({ user, tenantId }: { user: User; tenantId: string }) {
  const { session } = useSupportState();
  const [failure, setFailure] = useState("");
  if (session?.tenantId === tenantId) {
    return (
      <>
        <button type="button" className="btn" onClick={() => {
          setFailure("");
          endSupportSession(user).catch((error: Error) => setFailure(error.message));
        }}>End support session</button>
        {failure && <ErrorState message={failure} dismissible onClose={() => setFailure("")} />}
      </>
    );
  }
  return (
    <button type="button" className="btn primary" onClick={() => requestSupportSession(tenantId, "manual")}>
      <ShieldCheck size={16} aria-hidden="true" /> Open support session
    </button>
  );
}

const CAUSE_TEXT: Record<SupportDialogRequest["cause"], string | null> = {
  manual: null,
  refused: "This screen shows the company's financial records, so it needs a support session.",
  expired: "Your support session ended. Open a new one to continue.",
  invalid: "Your support session is no longer active. Open a new one to continue.",
};

export function SupportSessionDialog({ user, request }: { user: User; request: SupportDialogRequest }) {
  const { session } = useSupportState();
  const companies = useResource(() => getTenants(user), `support-companies:${user.id}`);
  const [tenantId, setTenantId] = useState(request.tenantId ?? "");
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState<number>(SUPPORT_DURATIONS[0]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const active = (companies.data ?? []).filter((company) => company.status === "ACTIVE");
  const fixed = request.tenantId ? (companies.data ?? []).find((company) => company.id === request.tenantId) : undefined;
  const replaces = session && session.tenantId !== tenantId ? session : null;
  const close = () => { if (!busy) closeSupportDialog(); };
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = !tenantId ? "Choose a company." : validateSupportReason(reason);
    if (problem) { setFailure(problem); return; }
    setBusy(true);
    setFailure("");
    try {
      await startSupportSession(user, { tenantId, reason, durationMinutes: minutes });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "The support session could not be opened.");
      setBusy(false);
    }
  }
  // With no company in its address the page speaks of "one company's data", and so does this.
  const cause = request.cause === "refused" && !request.tenantId
    ? "This screen shows one company's data, so it needs a support session."
    : CAUSE_TEXT[request.cause];
  return (
    <Modal title="Open a support session" onClose={close} closeDisabled={busy}>
      {companies.loading ? <LoadingState variant="form" /> : companies.error ? (
        <div className="panel-body"><ErrorState message={companies.error} retry={companies.refresh} /></div>
      ) : request.tenantId && fixed?.status !== "ACTIVE" ? (
        <div className="panel-body">
          <ErrorState message={fixed ? `${fixed.name} is not active, so a support session cannot be opened for it.` : "This company was not found."} />
          <div className="modal-actions"><button type="button" className="btn" onClick={close}>Close</button></div>
        </div>
      ) : !active.length ? (
        <div className="panel-body">
          <p>There is no active company to open a support session for.</p>
          <div className="modal-actions"><button type="button" className="btn" onClick={close}>Close</button></div>
        </div>
      ) : (
        <form className="panel-body" onSubmit={submit} noValidate>
          {cause && <p role="status"><strong>{cause}</strong></p>}
          <p>
            A support session lets you read one company&apos;s financial records for a short time. It is read-only. The
            company&apos;s audit log records the reason, the start and end, and every page you open, without amounts.
          </p>
          {fixed ? (
            <p>Company: <strong>{fixed.name}</strong></p>
          ) : (
            <Field label="Company *">
              <select required value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
                <option value="">Choose a company</option>
                {active.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Reason *" hint={`At least ${SUPPORT_REASON_MIN} characters. The company's audit log keeps it.`}>
            <textarea required minLength={SUPPORT_REASON_MIN} maxLength={SUPPORT_REASON_MAX} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <Field label="Length">
            <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
              {SUPPORT_DURATIONS.map((option) => <option key={option} value={option}>{option} minutes</option>)}
            </select>
          </Field>
          {replaces && <p>This ends your support session for {replaces.tenantName}.</p>}
          {failure && <ErrorState message={failure} />}
          <div className="modal-actions">
            <button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button>
            <button type="submit" className="btn primary" disabled={busy}>{busy ? "Opening…" : "Open session"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Shown on every Super Admin screen while a session is open: the company, read-only, and the time left. */
export function SupportSessionBanner({ user, session, onCompanyScreen }: { user: User; session: SupportSession; onCompanyScreen: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [failure, setFailure] = useState("");
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = session.endsAt - now;
  return (
    <section
      aria-label="Support session"
      className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--fin-radius-sm)] border border-[var(--fin-warn-line)] bg-[var(--fin-warn-bg)] px-4 py-3 text-sm text-[var(--fin-ink)]"
    >
      <span className="flex items-center gap-2 font-semibold text-[var(--fin-warn)]">
        <ShieldCheck size={18} aria-hidden="true" /> Support session
      </span>
      <strong>{session.tenantName}</strong>
      <span>Read-only</span>
      <span>
        Ends in <span className="num font-semibold">{timeLeft(left)}</span>
        {left <= 60_000 && <strong className="text-[var(--fin-warn)]"> · Ending soon</strong>}
      </span>
      <span className="ml-auto flex flex-wrap gap-2">
        {!onCompanyScreen && <Link className="btn" href={`/admin/tenants/${session.tenantId}`}>Open company</Link>}
        <button type="button" className="btn" onClick={() => {
          setFailure("");
          endSupportSession(user).catch((error: Error) => setFailure(error.message));
        }}>End session</button>
      </span>
      {failure && <p role="alert" className="basis-full">{failure}</p>}
    </section>
  );
}
