"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "@/types";
import { DataTable, ErrorState, Field, Modal, Panel, type Column } from "@/components/common/ui";
import { laneName, tierLabel } from "@/features/common/agents/agent-words";
import type { StopRequest } from "@/features/common/agents/pause-control";
import { useFreshCode } from "@/features/common/agents/step-up";
import {
  changedSettings, failureOutcome, FreshCodeCancelled, figureLines, laneLimitText, laneSampleText, laneState, needsNote, pauses, receiptTypes,
  SETTING_FIELDS, settingsErrors, settingsForm, stopTarget, stopTargetName, unconfirmsLanes, type SettingKey,
} from "@/features/common/agents/supervision-logic";
import { useResource } from "@/features/common/hooks/use-resource";
import { getShadowReport, type ShadowReport } from "@/lib/api/agents.service";
import {
  REASON_MAX, savePolicySettings, setLaneMode, setTwoPeopleAbove, type AgentPolicy, type LaneMode, type PolicyLane,
} from "@/lib/api/agent-supervision.service";
import { formatDateTime, formatMoney } from "@/lib/format";

/**
 * FE-02: how far the agents may go in this company (plan 5.6 to 5.11, AG-05). A local admin changes it; an accountant
 * reads it and can pause. Only what the server stores has a control here: what it cannot store yet (excluded suppliers
 * and customers, one account for receipts, a limit per lane) is listed in docs/specs/FE-02.md and shown nowhere.
 */
type Props = { user: User; policy: AgentPolicy; onChanged: () => Promise<void>; onMessage: (message: string) => void };
const MODES: Record<LaneMode, string> = { off: "Off", shadow: "Shadow", live: "Live" };

/** The mode, and what it means now; "Off: people do this work" already names its mode. */
const LaneModeText = ({ lane }: { lane: { mode: LaneMode; state: string } }) =>
  lane.state.startsWith(MODES[lane.mode]) ? <>{lane.state}</> : <>{MODES[lane.mode]}<span className="agents-muted">{lane.state}</span></>;

export function AutomationSettings({ onStop, ...props }: Props & { onStop: (request: StopRequest) => void }) {
  const { user, policy } = props;
  const admin = user.role === "LOCAL_ADMIN";
  const [changing, setChanging] = useState<PolicyLane>();
  const { data: report } = useResource(getShadowReport, `agent-settings-report:${user.id}`);
  const paused = pauses(policy);
  // Worked out in the row: the shared table keeps the first render functions it was given.
  const rows = policy.lanes.map((lane) => ({ ...lane, state: laneState(lane, policy), evidence: evidenceText(lane, report), lane }));
  const columns: Column<(typeof rows)[number]>[] = [
    { label: "Lane", render: (lane) => <div className="agents-proposal"><strong>{laneName(lane.name)}</strong>
      {/* A phone shows this column and the buttons, so the mode sits here and its own column is left out (agents.css). */}
      <span className="agents-lane-mode"><LaneModeText lane={lane} /></span>
      <span className="agents-muted">{tierLabel(lane.tier)}</span></div> },
    { label: "Mode", render: (lane) => <span className="agents-name"><LaneModeText lane={lane} /></span> },
    { label: "Limit", align: "left", render: (lane) => laneLimitText(lane.figures) },
    { label: "Checked", render: (lane) => laneSampleText(lane) },
    { label: "Evidence", render: (lane) => <span className="agents-name">{lane.evidence}</span> },
    { label: "Actions", render: (lane) => <div className="row-actions agents-lane-actions">
      {admin && <button type="button" className="btn small" onClick={() => setChanging(lane.lane)} aria-label={`Change ${laneName(lane.name)}`}>Change</button>}
      {!lane.paused && <button type="button" className="btn small" onClick={() => onStop({ target: { kind: "lane", name: lane.name }, resume: false })} aria-label={`Pause ${laneName(lane.name)}`}>Pause</button>}
    </div> },
  ];
  return <>
    {!admin && <p className="agents-notice" role="note">You can pause. A local admin resumes and changes these settings.</p>}
    <Panel title="Lanes" subtitle="A lane is one kind of work an agent may do by itself. Every lane starts off.">
      <div className="agents-lanes"><DataTable rows={rows} rowKey={(lane) => lane.name} columns={columns} pageSizes={[25]} emptyMessage="No lane is installed." /></div>
      {paused.length > 0 && <div className="panel-body">
        <h3 className="agents-subhead">Paused now</h3>
        <ul className="agents-items">{paused.map((stop) => {
          const target = stopTarget(stop.key), name = stopTargetName(target);
          return <li key={stop.key} className="agents-row">
            <span className="min-w-0 wrap-anywhere"><strong>{name}</strong><span className="agents-muted">{stop.pausedBy === user.id ? "You paused it" : "Paused"} on {formatDateTime(stop.pausedAt)}{stop.reason ? `: ${stop.reason}` : ""}</span></span>
            {admin && <button type="button" className="btn small" onClick={() => onStop({ target, resume: true })} aria-label={`Resume ${name}`}>Resume</button>}
          </li>;
        })}</ul>
      </div>}
    </Panel>
    <SettingsPanel key={policy.version} {...props} admin={admin} />
    <TwoPeoplePanel key={`two-${policy.twoPeopleAbove}`} {...props} admin={admin} />
    {changing && <LaneDialog {...props} lane={changing} report={report} onClose={() => setChanging(undefined)} />}
  </>;
}

/** What the shadow report says about a lane. It informs the person; the server does not enforce it. */
function evidenceText(lane: PolicyLane, report: ShadowReport | undefined): string {
  if (!report) return "—";
  const row = report.live.lanes.find((item) => item.lane === lane.name);
  if (!row?.decided) return "No decided items yet";
  return `${row.agreed} of ${row.decided} agreed${row.meetsThreshold ? ", enough evidence" : ", not enough yet"}`;
}

/** Saves once, whatever is clicked, asks for a fresh code when the server wants one (RBAC-05), and reads the server again after a refusal or a lost answer. */
function useSave({ onChanged, onMessage }: Pick<Props, "onChanged" | "onMessage">) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const sending = useRef(false);
  const alive = useRef(true);
  const freshCode = useFreshCode();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function save(work: () => Promise<unknown>, done: string): Promise<boolean> {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      await freshCode.run(work);
      onMessage(done);
      await onChanged();
      return true;
    } catch (error) {
      const outcome = failureOutcome(error);
      if (!(error instanceof FreshCodeCancelled)) await onChanged();
      // A changed version remounts the form, so a save that did go through shows its stored figures.
      if (alive.current) setFailure(outcome.message);
      else onMessage("The settings were read again. Check them before you change anything.");
      return false;
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return { busy, failure, save, codeDialog: freshCode.dialog };
}

function LaneDialog({ lane, report, onClose, ...props }: Props & { lane: PolicyLane; report: ShadowReport | undefined; onClose: () => void }) {
  const [mode, setMode] = useState<LaneMode>(lane.mode);
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const { busy, failure, save, codeDialog } = useSave(props);
  // A live lane whose figures changed is confirmed again at the new ones.
  const again = lane.mode === "live" && (lane.why === "unconfirmed" || lane.why === "owner_left");
  const same = mode === lane.mode && !again;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (same || (mode === "live" && !confirmed)) return;
    if (await save(() => setLaneMode(lane, mode, note), `${laneName(lane.name)}: ${MODES[mode].toLowerCase()}.`)) onClose();
  }
  return <>
    <Modal title={laneName(lane.name)} onClose={onClose} closeDisabled={busy}>
      <form className="panel-body" onSubmit={submit} noValidate>
        <p>{lane.description}</p>
        <fieldset className="agents-modes"><legend>Mode</legend>
          {([["off", "People do this work."], ["shadow", "The agent records what it would do. Nothing changes."], ["live", "The agent does it by itself, within the figures below."]] as const).map(([value, meaning]) => (
            <label key={value}><input type="radio" name="lane-mode" value={value} checked={mode === value} onChange={() => { setMode(value); setConfirmed(false); }} />
              <span><strong>{MODES[value]}</strong><span className="agents-muted">{meaning}</span></span></label>
          ))}
        </fieldset>
        {mode === "live" && <>
          <h3 className="agents-subhead">Figures you confirm</h3>
          <dl className="agents-pairs">{figureLines(lane).map(([name, value]) => <div className="agents-pair" key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
          <p className="agents-problem"><strong>This posts or changes real records without asking first.</strong> Evidence so far: {evidenceText(lane, report).toLowerCase()}. The
            server does not check the evidence for you.</p>
          <label className="agents-check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I confirm these figures and answer for this lane.</span></label>
        </>}
        <Field label="Note" hint="Optional. The audit log keeps it."><textarea rows={2} maxLength={REASON_MAX} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        {failure && <ErrorState message={failure} />}
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || same || (mode === "live" && !confirmed)}>
            {busy ? "Saving…" : mode === "live" ? "Switch the lane on" : "Save"}</button>
        </div>
      </form>
    </Modal>
    {codeDialog}
  </>;
}

function SettingsPanel({ policy, admin, ...props }: Props & { admin: boolean }) {
  const saved = policy.settings;
  const [form, setForm] = useState(() => settingsForm(saved));
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, failure, save, codeDialog } = useSave(props);
  const errors = settingsErrors(form);
  const invalid = Object.keys(errors).length > 0;
  const changes = invalid ? {} : changedSettings(form, saved);
  const changed = invalid || Object.keys(changes).length > 0;
  const noteMissing = needsNote(changes, saved) && !note.trim();
  const set = (key: SettingKey, value: string) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (invalid || !changed || noteMissing) return;
    await save(() => savePolicySettings(changes, note), "Settings saved.");
  }
  return <>
    <Panel title="Limits and checks" subtitle="One set of figures for the whole company. A lane is confirmed at these figures.">
      <form className="panel-body" onSubmit={submit} noValidate>
        {SETTING_FIELDS.map((group) => <fieldset key={group.title} className="agents-group" disabled={!admin || busy}>
          <legend>{group.title}</legend>
          <div className="agents-form">
            {group.fields.map((field) => <Field key={field.key} label={field.label} hint={field.hint(policy)} error={errors[field.key]}>
              <input type="text" inputMode={field.money ? "decimal" : "numeric"} value={form[field.key]} onChange={(event) => set(field.key, event.target.value)} />
            </Field>)}
          </div>
        </fieldset>)}
        <fieldset className="agents-group" disabled={!admin || busy}>
          <legend>Receipts that always wait for a person</legend>
          {receiptTypes(saved).map(([type, label]) => <label key={type} className="agents-check">
            <input type="checkbox" checked={form.excluded.includes(type)} onChange={(event) => setForm((current) => ({
              ...current, excluded: event.target.checked ? [...current.excluded, type] : current.excluded.filter((item) => item !== type),
            }))} /><span>{label}</span></label>)}
        </fieldset>
        {admin && changed && <>
          {unconfirmsLanes(changes, policy.lanes) && <p className="agents-problem">A live lane stops when these figures change, until a local admin confirms it again.</p>}
          <Field label={needsNote(changes, saved) ? "Note *" : "Note"} hint="The audit log keeps it with your name."
            error={tried && noteMissing ? "Say why this kind of receipt no longer waits for a person." : undefined}>
            <textarea rows={2} maxLength={REASON_MAX} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        </>}
        {failure && <ErrorState message={failure} />}
        {admin && <div className="agents-decide">
          {changed && <button type="button" className="btn" disabled={busy} onClick={() => { setForm(settingsForm(saved)); setNote(""); setTried(false); }}>Undo changes</button>}
          <button type="submit" className="btn primary" disabled={busy || !changed}>{busy ? "Saving…" : "Save settings"}</button>
        </div>}
      </form>
    </Panel>
    {codeDialog}
  </>;
}

function TwoPeoplePanel({ policy, admin, ...props }: Props & { admin: boolean }) {
  const [amount, setAmount] = useState(policy.twoPeopleAbove ?? "");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, failure, save, codeDialog } = useSave(props);
  const value = amount.trim();
  const valid = value === "" || (/^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0);
  const changed = value !== (policy.twoPeopleAbove ?? "");
  // The server asks why when the rule is switched off.
  const noteMissing = value === "" && policy.twoPeopleAbove !== null && !note.trim();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!valid || !changed || noteMissing) return;
    await save(() => setTwoPeopleAbove(value || null, note), value ? `Two people above ${formatMoney(value)}.` : "The two-people rule is off.");
  }
  return <>
    <Panel title="Two people" subtitle="From this amount no lane acts by itself. It is the same amount as the approval limit in Validation rules.">
      <form className="panel-body" onSubmit={submit} noValidate>
        <fieldset className="agents-group" disabled={!admin || busy}><div className="agents-form">
          <Field label="Amount (RM)" hint="Empty: the rule is off." error={valid ? undefined : "Enter an amount, such as 5000."}>
            <input type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
        </div></fieldset>
        {admin && changed && <Field label={value === "" ? "Note *" : "Note"} error={tried && noteMissing ? "Say why the rule is switched off." : undefined}>
          <textarea rows={2} maxLength={REASON_MAX} value={note} onChange={(event) => setNote(event.target.value)} /></Field>}
        {failure && <ErrorState message={failure} />}
        {admin && <div className="agents-decide"><button type="submit" className="btn primary" disabled={busy || !changed}>{busy ? "Saving…" : "Save amount"}</button></div>}
      </form>
    </Panel>
    {codeDialog}
  </>;
}
