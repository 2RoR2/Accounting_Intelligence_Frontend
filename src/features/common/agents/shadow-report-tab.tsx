"use client";
import {
  Badge, DataTable, ErrorState, LoadingState, Panel, formatDate, type Column,
} from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  getShadowReport,
  type ShadowAgentRow, type ShadowLaneRow, type ShadowNumbers, type ShadowReport, type ShadowSection,
  type ShadowSupplierRow, type SupplierLevel,
} from "@/lib/api/agents.service";
import { agentName, laneName, levelReasonText, notCountedText, rateText } from "./agent-words";

/**
 * The three measures (plan 4.4 point 7), the same columns for an agent, a lane and a supplier. "Errors" is AG-12's
 * would-be-automatic errors; the short label keeps every column in view, and MEASURES_TEXT spells each one out.
 */
function measures<T extends ShadowNumbers>(): Column<T>[] {
  return [
    { label: "Decided", align: "right", render: (row) => row.decided, sortValue: (row) => row.decided },
    { label: "Agreement", align: "right", render: (row) => rateText(row.agreementRate), sortValue: (row) => (row.agreementRate === null ? null : Number(row.agreementRate)) },
    { label: "Errors", align: "right", render: (row) => row.wouldBeAutomaticErrors, sortValue: (row) => row.wouldBeAutomaticErrors },
    { label: "Coverage", align: "right", render: (row) => rateText(row.coverage), sortValue: (row) => (row.coverage === null ? null : Number(row.coverage)) },
  ];
}

const MEASURES_TEXT = "Agreement: how often the person did what the agent proposed. Errors: would-be-automatic errors, items a lane would have done on its own where the person decided differently. Coverage: the share of decided work a lane would have done on its own.";

/** A name that wraps, so the figures beside it stay in view. */
const Name = ({ text, title }: { text: string; title?: string }) => <span className="agents-name" title={title}>{text}</span>;

function gateText(report: ShadowReport): string {
  const { agreement, minDecided, minDecidedByLane, maxWouldBeAutomaticErrors } = report.threshold;
  const exceptions = Object.entries(minDecidedByLane).map(([lane, count]) => `${count} for ${laneName(lane).toLowerCase()}`);
  return `A local admin may switch a lane on only when its live evidence shows at least ${rateText(agreement)} agreement over at least ${minDecided} decided items${exceptions.length ? ` (${exceptions.join(", ")})` : ""}, with ${maxWouldBeAutomaticErrors === 0 ? "no" : `at most ${maxWouldBeAutomaticErrors}`} would-be-automatic errors. Nothing switches a lane by itself.`;
}

function EvidencePanel({ section }: { section: ShadowSection }) {
  const live = section.evidence === "live";
  const laneColumns: Column<ShadowLaneRow>[] = [
    { label: "Lane", render: (row) => <Name text={laneName(row.lane)} title={row.lane} />, sortValue: (row) => laneName(row.lane) },
    ...measures<ShadowLaneRow>(),
    ...(live ? [{
      label: "Gate",
      render: (row: ShadowLaneRow) => <span title="At least the agreement and decided items above, and no would-be-automatic error"><Badge>{row.meetsThreshold ? "Passes" : "Not yet"}</Badge></span>,
      sortValue: (row: ShadowLaneRow) => (row.meetsThreshold ? 1 : 0),
    }] : []),
  ];
  return (
    <Panel
      className="agents-evidence-panel"
      title={live ? "Live evidence" : "Replay evidence"}
      subtitle={live
        ? "From this company's own people. Only this evidence counts towards switching a lane on."
        : "From seeded demo data with known answers. Shown apart: it never counts towards a lane."}
    >
      <h3 className="agents-subhead">By lane</h3>
      <DataTable<ShadowLaneRow> rows={section.lanes} rowKey={(row) => row.lane} columns={laneColumns} density="compact" pageSizes={[20]}
        emptyMessage="No lane has any evidence yet." />
      <h3 className="agents-subhead">By agent</h3>
      <DataTable<ShadowAgentRow> rows={section.agents} rowKey={(row) => row.agent} density="compact"
        columns={[{ label: "Agent", render: (row) => agentName(row.agent), sortValue: (row) => agentName(row.agent) }, ...measures<ShadowAgentRow>()]}
        emptyMessage="No agent has any evidence yet." />
      <h3 className="agents-subhead">By supplier</h3>
      <DataTable<ShadowSupplierRow> rows={section.suppliers} rowKey={(row) => row.supplierId} density="compact" pageSizes={[10, 25, 50]}
        columns={[{ label: "Supplier", render: (row) => <Name text={row.supplierName || "Unnamed supplier"} />, sortValue: (row) => row.supplierName ?? "" }, ...measures<ShadowSupplierRow>()]}
        emptyMessage="No supplier has a decided proposal yet." />
    </Panel>
  );
}

const levelColumns: Column<SupplierLevel>[] = [
  { label: "Supplier", render: (row) => <Name text={row.supplierName || "Unnamed supplier"} />, sortValue: (row) => row.supplierName ?? "" },
  { label: "Level", align: "right", render: (row) => row.level, sortValue: (row) => row.level },
  { label: "Why", render: (row) => <Name text={levelReasonText(row.reason)} /> },
  { label: "Since", render: (row) => formatDate(row.changedAt), sortValue: (row) => row.changedAt ?? "" },
];

export function ShadowReportTab() {
  const { data, error, loading, refresh } = useResource(getShadowReport, "agent-shadow-report");
  if (loading) return <LoadingState variant="table" />;
  if (error || !data) return <ErrorState message={error || "Unable to load the shadow report."} retry={refresh} />;
  const pending = Object.entries(data.pending);
  const notCounted = Object.entries(data.notCounted);
  return (
    <div className="agents-report">
      <div className="agents-notice" role="note">
        {data.notice && <p>{data.notice}</p>}
        <p>
          This company&apos;s evidence is <strong>{data.companyEvidence === "replay" ? "replay" : "live"}</strong>
          {data.companyEvidence === "replay" ? ": it is a demo company, so its numbers can never clear a live gate." : "."}
          {" "}{gateText(data)}
        </p>
        <p>{MEASURES_TEXT}</p>
      </div>
      <div className="agents-evidence">
        <EvidencePanel section={data.live} />
        <EvidencePanel section={data.replay} />
      </div>
      <div className="agents-evidence">
        <Panel title="Not counted yet" subtitle="Shadow proposals nobody has decided, and outcomes left out of the numbers.">
          <dl className="agents-facts agents-counts">
            {pending.length
              ? pending.map(([agent, count]) => <div key={agent} className="agents-pair"><dt>{agentName(agent)}, not decided yet</dt><dd className="num">{count}</dd></div>)
              : <div className="agents-pair"><dt>Not decided yet</dt><dd className="num">0</dd></div>}
            {notCounted.map(([code, count]) => <div key={code} className="agents-pair"><dt>Left out: {notCountedText(code)}</dt><dd className="num">{count}</dd></div>)}
          </dl>
        </Panel>
        <Panel title="Supplier levels" subtitle="Level 1: people posted the supplier's last 3 bills exactly as the agent proposed.">
          <DataTable<SupplierLevel> rows={data.levels} rowKey={(row) => row.supplierId} columns={levelColumns} density="compact" pageSizes={[10, 25, 50]}
            emptyMessage="No supplier has a level yet." />
        </Panel>
      </div>
    </div>
  );
}
