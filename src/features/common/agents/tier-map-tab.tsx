"use client";
import { DataTable, Panel, type Column } from "@/components/common/ui";
import { TIER_MAP, type TierMapRow } from "./agent-words";

const columns: Column<TierMapRow>[] = [
  { label: "Workflow", render: (row) => row.workflow, sortValue: (row) => row.workflow },
  { label: "Step", render: (row) => row.step },
  { label: "Today", render: (row) => row.today },
  { label: "Target tier", render: (row) => <strong>{row.target}</strong> },
  { label: "Human steps: today, then target", align: "left", render: (row) => row.humanSteps || "—" },
];

/** Plan 5.8, read-only: the agreed target, not this company's settings. */
export function TierMapTab() {
  return (
    <Panel title="Target tier map" subtitle="How far each step may go once its lane has earned it (plan 5.8). This is the agreed target, not this company's settings: a lane moves only when a local admin switches it on, after its live shadow evidence clears the gate.">
      <ul className="agents-legend">
        <li><strong>Tier 1</strong>: automatic, because none of it touches the ledger.</li>
        <li><strong>Tier 2</strong>: the agent posts, and a person checks afterwards in the daily batch.</li>
        <li><strong>Tier 3</strong>: a person approves each entry, as today.</li>
        <li><strong>Person</strong>: a person does it on their own screen; no agent proposes it.</li>
      </ul>
      <DataTable rows={[...TIER_MAP]} rowKey={(row) => `${row.workflow}:${row.step}`} columns={columns} pageSizes={[40]} density="compact" />
    </Panel>
  );
}
