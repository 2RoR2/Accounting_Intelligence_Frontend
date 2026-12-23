"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Badge, DataTable, ErrorState, Filter, LoadingState, Modal, Panel, formatDate, type Column,
} from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  AGENT_ACTION_STATUSES, getAgentAction, getAgentActions, isShadowRecord,
  type AgentAction, type AgentActionStatus,
} from "@/lib/api/agents.service";
import {
  actionText, eventText, laneName, modeLabel, outcomeText, proposerName, reasonText, statusText, tierLabel, words,
} from "./agent-words";

const MODES = ["shadow", "live"];
const STATUS_WORDS: Record<string, string> = {
  pending: "Waiting or recorded", approved: "Approved", rejected: "Rejected", executed: "Done", failed: "Failed",
};

/** What the proposal is about, e.g. "Document 3f2a…", with a link where the app has a page for it. */
function Subject({ action }: { action: AgentAction }) {
  const area = usePathname().split("/")[1] || "workspace";
  const subject = action.subject;
  if (!subject?.type) return <span className="agents-muted">—</span>;
  const label = `${words(subject.type)}${subject.id ? ` ${subject.id.slice(0, 8)}` : ""}`;
  if (subject.type === "document" && subject.id) {
    return <Link className="agents-muted" href={`/${area}/documents/${encodeURIComponent(subject.id)}`}>{label}</Link>;
  }
  return <span className="agents-muted">{label}</span>;
}

/** The policy engine's reasons in plain words; `max` shows the first few and counts the rest. */
export function ReasonList({ reasons, max }: { reasons: string[]; max?: number }) {
  if (!reasons.length) return <span className="agents-muted">No reason recorded</span>;
  const shown = max ? reasons.slice(0, max) : reasons;
  return (
    <ul className="agents-reasons">
      {shown.map((code, index) => <li key={`${code}-${index}`} title={code}>{reasonText(code)}</li>)}
      {reasons.length > shown.length && <li>and {reasons.length - shown.length} more</li>}
    </ul>
  );
}

export function ActivityTab() {
  const [status, setStatus] = useState<AgentActionStatus | "">("");
  const [mode, setMode] = useState("");
  const [openId, setOpenId] = useState<string>();
  const { data, error, loading, refresh } = useResource(() => getAgentActions({ status }), `agent-actions:${status}`);
  const rows = useMemo(
    () => (data ?? []).filter((action) => !mode || (mode === "shadow") === isShadowRecord(action)),
    [data, mode],
  );
  // What, how it stands and why come first: on a phone the table scrolls sideways and these are what shows.
  const columns: Column<AgentAction>[] = [
    {
      label: "Proposal",
      render: (action) => <div className="agents-proposal"><strong>{action.description || actionText(action.action)}</strong><Subject action={action} /></div>,
    },
    { label: "Status", render: (action) => <Badge>{statusText(action)}</Badge>, sortValue: (action) => statusText(action) },
    { label: "Why", render: (action) => <ReasonList reasons={action.reasons} max={2} /> },
    { label: "Agent", render: (action) => proposerName(action.proposedBy), sortValue: (action) => proposerName(action.proposedBy) },
    { label: "Mode", render: (action) => <Badge>{modeLabel(action.mode)}</Badge>, sortValue: (action) => action.mode },
    { label: "Tier", render: (action) => <span className="agents-name">{tierLabel(action.tier)}</span>, sortValue: (action) => action.tier ?? "" },
    { label: "Proposed", render: (action) => formatDate(action.createdAt), sortValue: (action) => action.seq },
    {
      label: "Actions",
      render: (action) => (
        <button type="button" className="btn" onClick={() => setOpenId(action.id)}
          aria-label={`Details of ${action.description || actionText(action.action)}`}>Details</button>
      ),
    },
  ];
  const filtered = Boolean(status || mode);

  return (
    <Panel title="Activity" subtitle="Every proposal an agent made in this company, newest first, with the reasons the policy gave.">
      <div className="filter-bar agents-filters">
        <Filter label="Statuses" value={status} onChange={(value) => setStatus(value as AgentActionStatus | "")}
          options={[...AGENT_ACTION_STATUSES]} format={(value) => STATUS_WORDS[value] ?? words(value)} />
        <Filter label="Modes" value={mode} onChange={setMode} options={MODES} format={modeLabel} />
      </div>
      {loading ? <LoadingState variant="table" />
        : error || !data ? <ErrorState message={error || "Unable to load the agents' proposals."} retry={refresh} />
          : <DataTable rows={rows} rowKey={(action) => action.id} columns={columns} pageSizes={[25, 50, 100]}
            emptyMessage={filtered
              ? "No proposals match these filters. Choose All statuses or All modes to see more."
              : "No agent has proposed anything in this company yet. Agents start in shadow: they record what they would do, and nothing changes."} />}
      {openId && <ActionDetail id={openId} onClose={() => setOpenId(undefined)} />}
    </Panel>
  );
}

function ActionDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, loading, refresh } = useResource(() => getAgentAction(id), `agent-action:${id}`);
  return (
    <Modal title="Proposal" onClose={onClose}>
      {loading ? <LoadingState variant="form" />
        : error || !data ? <ErrorState message={error || "Unable to load this proposal."} retry={refresh} />
          : (
            <div className="agents-detail">
              {isShadowRecord(data)
                ? <p className="agents-notice" role="note"><strong>Shadow record.</strong> This is what the agent would have done. Nothing was changed, and it cannot be approved or rejected.</p>
                : <p className="agents-notice" role="note">This list only shows proposals. Decide them under Needs you or To approve.</p>}
              <dl className="agents-facts">
                <dt>Proposal</dt><dd>{data.description || actionText(data.action)} <span className="agents-muted">{data.action}</span></dd>
                <dt>Agent</dt><dd>{proposerName(data.proposedBy)}</dd>
                <dt>About</dt><dd><Subject action={data} /></dd>
                <dt>Mode</dt><dd>{modeLabel(data.mode)}</dd>
                <dt>Tier</dt><dd>{tierLabel(data.tier)}</dd>
                <dt>Lane</dt><dd>{laneName(data.lane)}</dd>
                <dt>Status</dt><dd>{statusText(data)}</dd>
                <dt>Proposed</dt><dd>{formatDate(data.createdAt)}</dd>
                {data.undo && <><dt>Undo</dt><dd>{data.undo}</dd></>}
              </dl>
              <h3 className="agents-subhead">Why</h3>
              <ReasonList reasons={data.reasons} />
              <h3 className="agents-subhead">What happened</h3>
              {data.events.length ? (
                <ol className="agents-events">
                  {data.events.map((event) => (
                    <li key={event.id}>
                      <strong>{eventText(event.type)}</strong>
                      <span className="agents-muted">{proposerName(event.actor)} · {formatDate(event.createdAt)}</span>
                      {event.reason && <p>{event.reason}</p>}
                      {outcomeText(event.detail) && <p>{outcomeText(event.detail)}</p>}
                    </li>
                  ))}
                </ol>
              ) : <p className="agents-muted">Nothing recorded yet.</p>}
              <details className="agents-technical">
                <summary>Technical detail</summary>
                <pre>{JSON.stringify({ arguments: data.arguments, proposal: data.proposal, evidence: data.evidence }, null, 2)}</pre>
              </details>
            </div>
          )}
    </Modal>
  );
}
