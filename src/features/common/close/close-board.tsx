"use client";
/**
 * FE-06: the close steps of a month, on the Close page: what needs attention first, then the other steps, each with its
 * owner, due day, status, proof and action. The backend decides every status and who may sign (AG-34); this file shows
 * it. Signing a step never closes the month.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, FileText } from "lucide-react";
import { DataTable, ErrorState, LoadingState, Modal, Panel, type Column } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { agentName } from "@/features/common/agents/agent-words";
import {
  buildEvidencePack, downloadPackPage, downloadPackWorkbook, getCloseBoard, getEvidencePack, getEvidencePacks, openPackPage,
  reopenCloseStep, signCloseStep,
} from "@/lib/api/close.service";
import { ApiError } from "@/lib/api/client";
import { getBankAccounts, type BankAccountOption } from "@/lib/api/report-pack";
import { formatDateTime } from "@/lib/format";
import type { BadgeTone } from "@/lib/glossary";
import {
  boardSummary, dueText, mayBuildPack, packTemplate, packUse, packsForPeriod, sameBooks, splitSteps, stepPacks, stepStatus,
  templateText, type BoardState, type BoardStep, type EvidencePack,
} from "./board-contract";
import { shortDate } from "./close-contract";
import { EvidenceList, pageHref } from "./close-parts";
import { PackFiguresView } from "./pack-figures";
import type { User } from "@/types";

const reason = (failure: unknown, fallback: string) => (failure instanceof Error && failure.message ? failure.message : fallback);
/** The server may have done it all the same: a timeout, a dropped connection or a server error. */
const uncertain = (failure: unknown) => !(failure instanceof ApiError) || !failure.status || failure.status >= 500;

const Pill = ({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) =>
  <span className={`badge ${tone}`}><span className="badge-dot" />{children}</span>;

// ---------------------------------------------------------------- one step

function StepCell({ step, prefix }: { step: BoardStep; prefix: string }) {
  const by = step.doneBy;
  const waiting = step.status === "ready" && !step.check ? "A person signs this step."
    : step.waitingFor === "earlier_steps" ? "Waits for the earlier steps."
      : step.waitingFor === "period_end" ? "Waits for the month to end." : "";
  return <div className="cl-step" data-step={step.key}>
    <strong>{step.title}</strong>
    {step.status === "done" && by?.kind === "agent" && <span className="cl-step-by">
      <Pill tone="ai">Ticked by the {by.name || agentName(by.agentKey)}</Pill> <span className="cl-muted">{formatDateTime(step.doneAt)}</span>
    </span>}
    {step.status === "done" && by?.kind !== "agent" && <span className="cl-muted">Signed by {by?.name || "a person"}, {formatDateTime(step.doneAt)}</span>}
    {step.reopenReason && step.status !== "done" && <span className="cl-muted">Reopened: {step.reopenReason}</span>}
    {step.status !== "done" && step.check?.detail && <span className="cl-muted">{step.check.detail}</span>}
    {waiting && <span className="cl-muted">{waiting}</span>}
    {!step.blocking && step.status !== "done" && step.status !== "off" && <span className="cl-muted">This step does not have to be done before sign-off.</span>}
    {step.status !== "done" && step.check && step.check.evidence.length > 0 && <details className="cl-more">
      <summary>Show {step.check.evidence.length === 1 ? "the item" : `${step.check.evidence.length} items`}</summary>
      <EvidenceList items={step.check.evidence} prefix={prefix} />
    </details>}
  </div>;
}

export interface BoardActions {
  onSign: (key: string) => void; onReopen: (key: string) => void; onPack: (id: string) => void; onBuild: () => void;
}

function ProofCell({ step, board, packs, building, onPack, onBuild }: {
  step: BoardStep; board: BoardState; packs: EvidencePack[] | null; building: BuildState;
} & Pick<BoardActions, "onPack" | "onBuild">) {
  if (!packTemplate(step)) return <span className="cl-muted">No pack for this step</span>;
  const shown = stepPacks(step, packs ?? [], board.period.endsOn);
  return <div className="cl-proof">
    {shown.map((pack) => {
      const use = packUse(step, pack);
      return <span key={pack.id} className="cl-pack">
        <button type="button" className="btn small" onClick={() => onPack(pack.id)} aria-label={`Open pack v${pack.version}, ${pack.bankAccountRef}`}>
          <FileText size={14} aria-hidden="true" /> Pack v{pack.version}
        </button>
        <Pill tone={use.tone}>{use.label}</Pill>
        <span className="cl-muted">{pack.bankAccountRef}</span>
      </span>;
    })}
    {packs === null && <span className="cl-muted">The list of packs could not be read. Press Refresh to try again.</span>}
    {packs !== null && !shown.length && <span className="cl-muted">No pack yet</span>}
    {mayBuildPack(board, step) && <button type="button" className="btn small" disabled={building !== "idle"} onClick={onBuild}>
      {building === "building" ? "Building…" : "Build pack"}
    </button>}
    {building === "unsure" && <span className="cl-muted">A pack may still be on its way. Press Refresh to look for it.</span>}
  </div>;
}

function ActionCell({ step, board, prefix, onSign, onReopen }: { step: BoardStep; board: BoardState; prefix: string } & Pick<BoardActions, "onSign" | "onReopen">) {
  const fix = step.status !== "done" ? step.check?.fix : null, href = fix ? pageHref(fix.path, prefix) : undefined;
  if (step.canSign) return <button type="button" className="btn small primary" aria-label={`Sign ${step.title}`} onClick={() => onSign(step.key)}>Sign</button>;
  if (step.canReopen) return <button type="button" className="btn small" aria-label={`Reopen ${step.title}`} onClick={() => onReopen(step.key)}>Reopen</button>;
  if (href && fix) return <Link className="btn small" href={href}>{fix.label}</Link>;
  return board.live && step.owner.role === "local_admin" && step.status !== "done" ? <span className="cl-muted">Local admin signs</span> : null;
}

/** "unsure": a build failed in a way that may still have stored a pack, so the button waits for a refresh. */
export type BuildState = "idle" | "building" | "unsure";

export interface BoardViewProps extends BoardActions {
  board: BoardState; packs: EvidencePack[] | null; prefix: string; building?: BuildState; notice?: string;
}

/** The two panels, without their data source, so every state can be rendered and tested. */
export function CloseBoardView({ board, packs, prefix, building = "idle", notice = "", ...actions }: BoardViewProps) {
  const { exceptions, others } = splitSteps(board);
  const unread = board.sources.filter((source) => !source.read);
  const said = useRef<HTMLParagraphElement>(null);
  // The button that opened the dialog is gone once the step changes, so the message takes the focus.
  useEffect(() => { if (notice) said.current?.focus(); }, [notice]);
  const columns: Column<BoardStep>[] = [
    { label: "Step", className: "cl-c-step", render: (step) => <StepCell step={step} prefix={prefix} /> },
    { label: "Owner", className: "cl-c-owner", render: (step) => step.owner.name },
    { label: "Due", align: "left", className: "cl-c-due", render: (step) => <>
      <span className="cl-due">{dueText(step)}</span>{step.overdue && <> <Pill tone="red">Overdue</Pill></>}
    </> },
    { label: "Status", className: "cl-c-status", render: (step) => { const { label, tone } = stepStatus(step); return <Pill tone={tone}>{label}</Pill>; } },
    { label: "Proof", className: "cl-c-proof", render: (step) => <ProofCell step={step} board={board} packs={packs} building={building} {...actions} /> },
    { label: "Action", className: "cl-c-action", render: (step) => <ActionCell step={step} board={board} prefix={prefix} {...actions} /> },
  ];
  const table = (rows: BoardStep[]) =>
    <DataTable columns={columns} rows={rows} rowKey={(step) => step.key} pageSizes={[100]} className="cl-steps max-h-none" />;
  const empty = !board.period.periodId
    ? `There is no accounting period for ${board.period.label}. Create one in the ledger first.` : `No steps were kept for ${board.period.label}.`;
  return <>
    {exceptions.length > 0 && <Panel className="cl-panel cl-attention" title={`Needs attention (${exceptions.length})`}
      subtitle="Overdue, failing or reopened.">{table(exceptions)}</Panel>}
    <Panel className="cl-panel" title="Close steps" subtitle={board.steps.length ? boardSummary(board) : undefined}>
      <p ref={said} tabIndex={-1} role="status" className={notice ? "cl-notice" : "cl-sr"}>{notice}</p>
      {unread.length > 0 && <div className="cl-dialog-warn cl-unread" role="note"><AlertTriangle size={16} aria-hidden="true" />
        <span>Could not be read just now: {unread.map((source) => source.title).join("; ")}. Do not take it as nothing to do. Press Refresh to try again.</span></div>}
      {others.length > 0 ? table(others) : <p className="cl-steps-empty">{board.steps.length ? "Every other step is listed above." : empty}</p>}
    </Panel>
  </>;
}

// ---------------------------------------------------------------- dialogs

export function StepDialog({ mode, step, busy, error, onConfirm, onCancel }: {
  mode: "sign" | "reopen"; step: BoardStep; busy: boolean; error: string; onConfirm: (text: string) => void; onCancel: () => void;
}) {
  const [words, setWords] = useState("");
  const sign = mode === "sign", allowed = sign ? step.canSign : step.canReopen;
  const needed = !sign || step.noteRequired, missing = needed && !words.trim();
  // A refusal already says why, so the same sentence does not stand twice.
  const why = sign && step.noteRequired && step.noteReason && !error.includes(step.noteReason) ? step.noteReason : "";
  return <Modal title={`${sign ? "Sign" : "Reopen"} "${step.title}"?`} onClose={onCancel} closeDisabled={busy}>
    <form className="cl-dialog" onSubmit={(event) => { event.preventDefault(); if (allowed && !busy && !missing) onConfirm(words); }}>
      <p>{sign ? "Your name and the time are recorded. This does not close the month or post anything."
        : step.owner.agentKey ? `The ${step.owner.name} will not tick it again; a person signs it.` : "The step goes back on the list, and a person signs it again."}</p>
      {sign && step.check?.detail && <p className="cl-muted">{step.check.detail}</p>}
      {why && <div className="cl-dialog-warn" role="note"><AlertTriangle size={16} aria-hidden="true" /><span>{why}</span></div>}
      <label className="cl-note">{sign ? `Note (${needed ? "needed" : "optional"})` : "Reason (needed)"}
        <textarea value={words} maxLength={500} rows={3} required={needed} onChange={(event) => setWords(event.target.value)}
          placeholder={sign ? (needed ? "Why do you sign this step?" : "For example: checked against the EPF statement") : "Why is this step not finished?"} />
      </label>
      {error && <p className="cl-error" role="alert">{error}</p>}
      <div className="cl-dialog-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn primary" disabled={busy || !allowed || missing}>
          {busy ? "Saving…" : sign ? "Sign this step" : "Reopen step"}
        </button>
      </div>
    </form>
  </Modal>;
}

/** One stored pack: what it covers, who reviewed it, and its two files. */
export function PackFacts({ pack }: { pack: EvidencePack }) {
  return <>
    <dl className="cl-facts" data-pack-id={pack.id}>
      <dt>Task</dt><dd>{templateText(pack.template)}</dd>
      <dt>Bank account</dt><dd>{pack.bankAccountRef}</dd>
      <dt>Up to</dt><dd>{shortDate(pack.periodEnd)}</dd>
      <dt>Review</dt><dd>{pack.reviewStatus === "reviewed"
        ? <><Pill tone="green">Reviewed</Pill> {[pack.reviewer, pack.reviewedOn && shortDate(pack.reviewedOn)].filter(Boolean).join(", ")}</>
        : <Pill tone="amber">Review pending</Pill>}</dd>
      <dt>Built</dt><dd>{formatDateTime(pack.createdAt)}{pack.agentKey ? `, by the ${agentName(pack.agentKey)}` : ""}</dd>
    </dl>
    {pack.reviewStatus !== "reviewed" && <p className="cl-muted">It does not count as proof until a person signs off the bank period and a new pack is built.</p>}
    <details className="cl-more"><summary>Show the three file hashes</summary>
      <EvidenceList prefix="" items={[["Books read", pack.inputSha256], ["Workbook", pack.workbookSha256], ["PDF", pack.pdfSha256]].map(([label, value]) => ({ label: label!, value: value! }))} />
    </details>
  </>;
}

export function PackDialog({ id, user, onClose }: { id: string; user: User; onClose: () => void }) {
  const { data: pack, error, refresh } = useResource(() => getEvidencePack(id), `pack:${id}`);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const run = async (action: (pack: EvidencePack) => Promise<void>) => {
    if (!pack || busy) return;
    setBusy(true); setFailure("");
    try { await action(pack); } catch (problem) { setFailure(reason(problem, "The file could not be opened.")); } finally { setBusy(false); }
  };
  return <Modal title={pack ? `Evidence pack v${pack.version}` : "Evidence pack"} onClose={onClose}>
    <div className="cl-dialog">
      {!pack && (error ? <ErrorState message={error} retry={() => void refresh()} /> : <LoadingState />)}
      {pack && <>
        <PackFacts pack={pack} />
        {failure && <p className="cl-error" role="alert">{failure}</p>}
        <div className="cl-dialog-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run(openPackPage)}>Open the PDF</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void run(downloadPackPage)}>Download PDF</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void run(downloadPackWorkbook)}>Download workbook</button>
        </div>
        <PackFiguresView packId={pack.id} user={user} />
      </>}
    </div>
  </Modal>;
}

/**
 * Every build stores one more pack for good: the backend never reuses one, even when the books are the same. So the
 * dialog names the pack that is already there, and the button says which version it would add.
 */
export function BuildForm({ accounts, packs, endsOn, busy, error, blocked, onBuild, onCancel }: {
  accounts: Pick<BankAccountOption, "bankAccountRef" | "name">[]; packs: EvidencePack[]; endsOn: string; busy: boolean; error: string; blocked?: boolean;
  onBuild: (account: string, seen: EvidencePack | undefined) => void; onCancel: () => void;
}) {
  const [account, setAccount] = useState(accounts.length === 1 ? accounts[0]!.bankAccountRef : "");
  const existing = packsForPeriod(packs, "bank_reconciliation", endsOn).find((pack) => pack.bankAccountRef === account);
  if (!accounts.length) return <p className="cl-dialog">There is no bank account with statement lines yet, so there is nothing to reconcile. Import a bank statement first.</p>;
  return <form className="cl-dialog" onSubmit={(event) => { event.preventDefault(); if (account && !busy && !blocked) onBuild(account, existing); }}>
    <p>The pack holds the bank reconciliation up to {shortDate(endsOn)}, as a PDF and a workbook. It is stored for good and cannot be removed.</p>
    <label className="cl-note">Bank account
      <select value={account} disabled={busy} required onChange={(event) => setAccount(event.target.value)}>
        {accounts.length > 1 && <option value="">Choose a bank account</option>}
        {accounts.map((item) => <option key={item.bankAccountRef} value={item.bankAccountRef}>{item.name || item.bankAccountRef} ({item.bankAccountRef})</option>)}
      </select>
    </label>
    {existing && <div className="cl-dialog-warn" role="alert"><AlertTriangle size={16} aria-hidden="true" />
      <span>Pack v{existing.version} for {existing.bankAccountRef} up to {shortDate(existing.periodEnd)} already exists. {existing.reviewStatus === "reviewed"
        ? `It is reviewed${existing.reviewer ? ` by ${existing.reviewer}` : ""}` : "Its review is pending"}, built {formatDateTime(existing.createdAt)}. Build another only if the books or the review changed since then.</span>
    </div>}
    {error && <p className="cl-error" role="alert">{error}</p>}
    <div className="cl-dialog-actions">
      <button type="button" className="btn" onClick={onCancel} disabled={busy}>{existing ? `Keep v${existing.version}` : "Cancel"}</button>
      <button type="submit" className="btn primary" disabled={busy || blocked || !account}>
        {busy ? "Building…" : existing ? `Build another pack, v${existing.version + 1}` : "Build pack"}
      </button>
    </div>
  </form>;
}

function BuildDialog({ endsOn, onState, onBuilt, onClose }: {
  endsOn: string; onState: (state: BuildState) => void; onBuilt: (pack: EvidencePack, words: string) => void; onClose: () => void;
}) {
  // Read again on opening: another person or an agent may have built one since the page loaded.
  const { data, error, refresh, setData } = useResource(async () => {
    const [accounts, packs] = await Promise.all([getBankAccounts(), getEvidencePacks()]);
    return { accounts: accounts.accounts, packs };
  }, `build:${endsOn}`);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [blocked, setBlocked] = useState(false);
  const running = useRef(false);
  const newest = (packs: EvidencePack[], account: string) => packsForPeriod(packs, "bank_reconciliation", endsOn).find((pack) => pack.bankAccountRef === account);
  const build = async (account: string, seen: EvidencePack | undefined) => {
    if (running.current || !data) return;
    running.current = true;
    setBusy(true); setFailure(""); onState("building");
    let after: BuildState = "idle", sent = false;
    try {
      const packs = await getEvidencePacks(), current = newest(packs, account);
      if (current && current.id !== seen?.id) {
        setData({ ...data, packs });
        setFailure("This pack was built while the box was open. Nothing more was built.");
        return;
      }
      sent = true;
      const pack = await buildEvidencePack(endsOn, account);
      onBuilt(pack, sameBooks(pack, seen)
        ? `Pack v${pack.version} is built. The books have not changed since v${seen!.version}, so both hold the same figures.` : `Pack v${pack.version} is built.`);
    } catch (problem) {
      const words = reason(problem, "The pack could not be built.");
      if (!sent) { setFailure(`${words} Nothing was built.`); return; }
      if (!uncertain(problem)) { setFailure(words); return; }
      // It may be stored although no answer came: look before anyone presses again.
      const found = await getEvidencePacks().then((packs) => newest(packs, account), () => undefined);
      if (found && found.id !== seen?.id) { onBuilt(found, `Pack v${found.version} is built.`); return; }
      after = "unsure";
      setBlocked(true);
      setFailure(`${words} The pack may still be on its way. Close this box and press Refresh before you build again.`);
    } finally {
      running.current = false;
      setBusy(false);
      onState(after);
    }
  };
  return <Modal title="Build an evidence pack" onClose={onClose} closeDisabled={busy}>
    {data ? <BuildForm accounts={data.accounts} packs={data.packs} endsOn={endsOn} busy={busy} error={failure} blocked={blocked}
      onBuild={(account, seen) => void build(account, seen)} onCancel={onClose} />
      : error ? <ErrorState message={error} retry={() => void refresh()} /> : <LoadingState />}
  </Modal>;
}

// ---------------------------------------------------------------- the section with its data

type Loaded = { board: BoardState; packs: EvidencePack[] | null };
async function load(period: string): Promise<Loaded> {
  // The board is still worth showing when only the list of packs fails.
  const [board, packs] = await Promise.all([getCloseBoard(period), getEvidencePacks().catch(() => null)]);
  return { board, packs };
}

/** Mount it with a key of the company and the month, so nothing of one shows under another. */
export function CloseBoard({ user, period, prefix, refreshes, packId, onPack, onBoard }: {
  user: User;
  period: string; prefix: string;
  /** Goes up by one each time the page's Refresh is pressed. */
  refreshes: number;
  packId: string | null; onPack: (id: string | null) => void;
  /** The board, "failed" when it cannot be read, or undefined while it loads. */
  onBoard: (board: BoardState | "failed" | undefined) => void;
}) {
  const { data, error, refresh, setData } = useResource(() => load(period), `close-board:${period}`);
  const [open, setOpen] = useState<{ mode: "sign" | "reopen"; key: string } | "build" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [building, setBuilding] = useState<BuildState>("idle");
  const running = useRef(false);
  const failed = Boolean(error) && !data;
  useEffect(() => { onBoard(failed ? "failed" : data?.board); }, [data, failed, onBoard]);
  const seen = useRef(refreshes);
  useEffect(() => {
    if (seen.current === refreshes) return;
    seen.current = refreshes;
    setNotice("");
    void refresh().then(() => setBuilding((now) => (now === "unsure" ? "idle" : now)));
  }, [refreshes, refresh]);

  const view = (mode: "sign" | "reopen", key: string) => { setFailure(""); setNotice(""); setOpen({ mode, key }); };
  const change = async (mode: "sign" | "reopen", step: BoardStep, words: string) => {
    if (running.current || !data) return;
    running.current = true;
    setBusy(true); setFailure("");
    const wanted = (item?: BoardStep) => (mode === "sign" ? item?.status === "done" : item !== undefined && item.status !== "done");
    try {
      const board = await (mode === "sign" ? signCloseStep : reopenCloseStep)(period, step.key, step.revision, words);
      setData({ ...data, board });
      setOpen(null);
      setNotice(mode === "sign" ? `"${step.title}" is signed.` : `"${step.title}" is open again.`);
      void refresh();
    } catch (problem) {
      const words = reason(problem, "The step could not be changed.");
      // Refused or unanswered: read the board again, because the step may have changed, or the answer may have been lost.
      const fresh = await load(period).catch(() => null);
      if (fresh) {
        setData(fresh);
        const now = fresh.board.steps.find((item) => item.key === step.key);
        if (wanted(now)) {
          setOpen(null);
          setNotice(mode === "sign" ? `"${step.title}" is already done${now?.doneBy?.name ? `, by ${now.doneBy.name}` : ""}.` : `"${step.title}" is already open.`);
          return;
        }
      }
      setFailure(fresh ? `${words} The board was read again and is up to date.` : `${words} Close this box and press Refresh before you try again.`);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const step = open && open !== "build" && data ? data.board.steps.find((item) => item.key === open.key) : undefined;
  return <>
    {data ? <CloseBoardView board={data.board} packs={data.packs} prefix={prefix} building={building} notice={notice}
      onSign={(key) => view("sign", key)} onReopen={(key) => view("reopen", key)} onPack={onPack}
      onBuild={() => { setNotice(""); setOpen("build"); }} />
      : <Panel className="cl-panel" title="Close steps">
        {failed ? <><p className="cl-steps-empty">The close steps could not be loaded. The check list below still works.</p><ErrorState message={error} retry={() => void refresh()} /></> : <LoadingState />}
      </Panel>}
    {step && open && open !== "build" && <StepDialog key={`${open.mode}:${open.key}`} mode={open.mode} step={step} busy={busy} error={failure}
      onConfirm={(words) => void change(open.mode, step, words)} onCancel={() => setOpen(null)} />}
    {open === "build" && data && <BuildDialog endsOn={data.board.period.endsOn} onState={setBuilding} onClose={() => setOpen(null)}
      onBuilt={(pack, words) => {
        setData({ ...data, packs: [pack, ...(data.packs ?? []).filter((item) => item.id !== pack.id)] });
        setOpen(null); setNotice(words); void refresh();
      }} />}
    {packId && <PackDialog key={packId} id={packId} user={user} onClose={() => onPack(null)} />}
  </>;
}
