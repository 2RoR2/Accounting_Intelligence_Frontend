"use client";
/**
 * FE-11: the platform stop (docs/specs/FE-11.md). A Super Admin stops automatic agent actions for one company or for
 * all, sees every stop in force and the past ones, and lifts one. It can only halt: nothing here switches a lane on or
 * changes a company's settings, and a company shows as counts of lanes by mode only.
 */
import { useState, type FormEvent } from "react";
import { OctagonX } from "lucide-react";
import type { User } from "@/types";
import {
  Badge, DataTable, EmptyState, ErrorState, Field, LoadingState, Modal, PageHeader, Panel, SearchInput, Toast, type Column,
} from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { getTenants } from "@/lib/api/tenant.service";
import {
  HOLD_LIST_LIMIT, HOLD_REASON_MAX, getCompanyLanes, getPlatformHolds, liftHold, stopAllCompanies, stopCompany,
  type LaneCounts, type PlatformHold,
} from "@/lib/api/platform-hold.service";
import { formatCount, formatDateTime } from "@/lib/format";
import { allCompaniesHold, companyRows, heldLanes, holdScope, inForce, lifted, noLanes, withHold, type CompanyRow } from "./model";

type Action = { kind: "all"; active: number } | { kind: "company"; id: string; name: string } | { kind: "lift"; hold: PlatformHold };
const plural = (count: number, one: string, many: string) => `${formatCount(count)} ${count === 1 ? one : many}`;

export function PlatformStop({ user }: { user: User }) {
  const { data, error, loading, refresh, setData } = useResource(
    async () => {
      const [holds, tenants] = await Promise.all([getPlatformHolds(), getTenants(user)]);
      return { holds, tenants };
    },
    user.id,
  );
  // Apart from the holds: if the counts cannot be read, a company can still be stopped.
  const lanes = useResource(getCompanyLanes, user.id);
  const [action, setAction] = useState<Action>();
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState("");
  if (loading) return <LoadingState variant="table" />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;

  const { holds, tenants } = data;
  const current = inForce(holds);
  const past = lifted(holds);
  const everyCompany = allCompaniesHold(holds);
  const query = search.trim().toLowerCase();
  const rows = companyRows(tenants, holds, lanes.data).filter((row) => row.name.toLowerCase().includes(query));
  const reload = () => void Promise.all([refresh(), lanes.refresh()]);
  const done = (hold: PlatformHold, message: string) => {
    setData((now) => now && { ...now, holds: withHold(now.holds, hold) });
    setAction(undefined);
    setToast(message);
    reload();
  };

  return (
    <>
      <PageHeader
        title="Platform stop"
        description="Stop automatic agent actions for one company or for all. A stop changes none of a company's settings."
        actions={!everyCompany && (
          <button type="button" className="btn danger" onClick={() => {
            setToast("");
            setAction({ kind: "all", active: tenants.filter((tenant) => tenant.status === "ACTIVE").length });
          }}>
            <OctagonX size={16} aria-hidden="true" /> Stop all companies
          </button>
        )}
      />
      {everyCompany && (
        <p role="status" className="mb-4 rounded-container border border-warn-line bg-warn-bg px-4 py-3 text-base text-ink">
          <strong>Every company is stopped.</strong> No agent acts for any company until this stop is lifted.
        </p>
      )}
      <Panel title="Stops in force" subtitle="Agents do nothing for these companies until the stop is lifted.">
        {current.length ? (
          <DataTable
            rows={current}
            rowKey={(hold) => hold.id}
            columns={[
              { label: "Stopped", render: (hold) => <strong>{holdScope(hold)}</strong> },
              { label: "Reason", render: (hold) => <Reason text={hold.reason} /> },
              { label: "Since", render: (hold) => <When at={hold.placedAt} by={hold.placedByName} /> },
              { label: "Action", render: (hold) => (
                <button type="button" className="btn" aria-label={`Lift the stop on ${holdScope(hold)}`} onClick={() => {
                  setToast("");
                  setAction({ kind: "lift", hold });
                }}>Lift</button>
              ) },
            ]}
          />
        ) : <EmptyState message="No stop is in force. Agents follow each company's own settings." />}
      </Panel>
      <Panel title="Companies" subtitle="Lanes by the mode each company chose. A stop holds shadow and live lanes; it does not change their mode.">
        {lanes.error && (
          <div className="panel-body">
            <ErrorState message={`The lane counts could not be loaded. You can still stop a company. ${lanes.error}`} retry={lanes.refresh} />
          </div>
        )}
        <div className="filter-bar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search companies…" />
        </div>
        <DataTable
          rows={rows}
          rowKey={(row) => row.id}
          emptyMessage={query ? "No company matches your search." : "No company is registered yet."}
          columns={[
            { label: "Company", sortValue: (row) => row.name, render: (row) => (
              <><strong>{row.name}</strong>{row.suspended && <span className="block text-ink-muted">Suspended company</span>}<PhoneSummary row={row} /></>
            ) },
            { label: "Platform stop", render: (row) => <HoldState row={row} /> },
            ...(["off", "shadow", "live"] as const).map((mode) => laneColumn(mode, lanes.loading)),
            { label: "Action", render: (row) => {
              const own = row.own;
              return own ? (
                <button type="button" className="btn" aria-label={`Lift the stop on ${row.name}`} onClick={() => {
                  setToast("");
                  setAction({ kind: "lift", hold: { ...own, companyName: row.name } });
                }}>Lift</button>
              ) : (
                <button type="button" className="btn danger" aria-label={`Stop ${row.name}`} onClick={() => {
                  setToast("");
                  setAction({ kind: "company", id: row.id, name: row.name });
                }}>Stop</button>
              );
            } },
          ]}
        />
      </Panel>
      <Panel title="Past stops" subtitle="Stops that were lifted, newest first.">
        {past.length ? (
          <DataTable
            rows={past}
            rowKey={(hold) => hold.id}
            columns={[
              { label: "Stopped", render: (hold) => <strong>{holdScope(hold)}</strong> },
              { label: "Placed", render: (hold) => <When at={hold.placedAt} by={hold.placedByName} /> },
              { label: "Reason", render: (hold) => <Reason text={hold.reason} /> },
              { label: "Lifted", render: (hold) => <When at={hold.liftedAt} by={hold.liftedByName} /> },
              { label: "Reason for lifting", render: (hold) => <Reason text={hold.liftReason} /> },
            ]}
          />
        ) : <EmptyState message="No stop has been lifted yet." />}
        {holds.length >= HOLD_LIST_LIMIT && (
          <p className="panel-body text-ink-muted">This page shows the latest {formatCount(HOLD_LIST_LIMIT)} stops. Older ones are in the audit logs.</p>
        )}
      </Panel>
      {action && <StopDialog action={action} everyCompany={everyCompany} onClose={() => setAction(undefined)} onDone={done} onFailed={reload} />}
      <Toast message={toast} />
    </>
  );
}

const Reason = ({ text }: { text: string | null }) => <span className="block min-w-40 max-w-80 whitespace-normal break-words">{text ?? "—"}</span>;

const When = ({ at, by }: { at: string | null; by?: string | null }) => (
  <span className="whitespace-nowrap">{formatDateTime(at)}{by && <span className="block text-ink-muted">{by}</span>}</span>
);

function HoldState({ row }: { row: CompanyRow }) {
  if (!row.held) return <span className="text-ink-muted">Not stopped{noLanes(row) && <span className="block">No lanes yet</span>}</span>;
  const count = heldLanes(row);
  return (
    <>
      <Badge>Held</Badge>
      <span className="block text-ink-muted">
        {noLanes(row) ? "No lanes yet" : row.lanes ? `${plural(count, "lane", "lanes")} held` : "All lanes held"}{!row.own && ", with every company"}
      </span>
    </>
  );
}

/** On a phone the state and count columns sit behind a sideways scroll, so the company's cell says both. */
const PhoneSummary = ({ row }: { row: CompanyRow }) => (
  <span className="block whitespace-normal text-ink-muted sm:hidden">
    {row.held ? <strong className="text-ink">Held</strong> : "Not stopped"}
    {noLanes(row) ? " · No lanes yet" : row.lanes && ` · ${formatCount(row.lanes.off)} off, ${formatCount(row.lanes.shadow)} shadow, ${formatCount(row.lanes.live)} live`}
  </span>
);

const MODE_LABEL = { off: "Off", shadow: "Shadow", live: "Live" } as const;
const laneColumn = (mode: keyof LaneCounts, loading: boolean): Column<CompanyRow> => ({
  label: MODE_LABEL[mode],
  align: "right",
  render: (row) => (row.lanes ? formatCount(row.lanes[mode]) : loading ? "…" : "—"),
});

/** One dialog for the three actions: what will happen, the reason, one button. Never a dialog on a dialog. */
function StopDialog({ action, everyCompany, onClose, onDone, onFailed }: {
  action: Action;
  everyCompany?: PlatformHold;
  onClose: () => void;
  onDone: (hold: PlatformHold, message: string) => void;
  onFailed: () => void;
}) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const lifting = action.kind === "lift";
  const target = action.kind === "lift" ? holdScope(action.hold) : action.kind === "all" ? "Every company" : action.name;
  const title = lifting ? "Lift the stop" : action.kind === "all" ? "Stop all companies" : `Stop ${target}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!reason.trim()) return setMissing(true);
    setBusy(true);
    setFailure("");
    try {
      const hold = action.kind === "lift" ? await liftHold(action.hold.id, reason)
        : action.kind === "all" ? await stopAllCompanies(reason)
          : { ...(await stopCompany(action.id, reason)), companyName: action.name };
      onDone(hold, lifting ? `Stop lifted: ${target}.` : `Stopped: ${target}.`);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "The request failed.");
      setBusy(false);
      // The answer may have been lost after the backend acted, or another admin acted first: show what is true now.
      onFailed();
    }
  }

  return (
    <Modal title={title} onClose={onClose} closeDisabled={busy}>
      <form className="panel-body" onSubmit={submit} noValidate>
        {action.kind === "lift" ? (
          <>
            <p>Company: <strong>{target}</strong></p>
            <p>
              {action.hold.scope === "company" && everyCompany
                ? "The stop on every company stays in force, so this company stays stopped until that one is lifted too."
                : action.hold.scope === "all"
                  ? "Each company goes back to exactly what it had chosen. A company with its own stop stays stopped."
                  : "The company goes back to exactly what it had chosen. If it set its own stop switch, that stays on."}
            </p>
          </>
        ) : (
          <>
            <p>
              {action.kind === "all"
                ? <>This stops agents for <strong>every company</strong>, {plural(action.active, "active company", "active companies")} now:</>
                : <>This stops agents for <strong>{target}</strong>:</>}
            </p>
            <ul className="my-2 list-disc pl-5">
              <li>From the next run, no agent acts in any shadow or live lane.</li>
              <li>Work the agents would have done waits for a person.</li>
              <li>People can still work as usual, and no setting changes.</li>
            </ul>
          </>
        )}
        <Field label="Reason *" hint={`${(action.kind === "lift" ? action.hold.scope === "all" : action.kind === "all") ? "Each" : "The"} company's audit log records it with your name.`} error={missing && !reason.trim() ? "Give a reason." : undefined}>
          <textarea required maxLength={HOLD_REASON_MAX} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        {failure && <ErrorState message={failure} />}
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className={`btn ${lifting ? "primary" : "danger"}`} disabled={busy}>
            {busy ? (lifting ? "Lifting…" : "Stopping…") : lifting ? "Lift stop" : action.kind === "all" ? "Stop all companies" : "Stop company"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
