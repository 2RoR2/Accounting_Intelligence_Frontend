"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { User } from "@/types";
import { ErrorState, LoadingState, PageHeader, Toast } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { AutomationSettings } from "@/features/common/settings/automation-settings";
import { getAgentPolicy, getReviewBatches } from "@/lib/api/agent-supervision.service";
import { ActivityTab } from "./activity-tab";
import { DailyBatchTab } from "./daily-batch";
import { PauseButton, StopDialog, StopNotice, type StopRequest } from "./pause-control";
import { loadProposals, ProposalsTab } from "./proposals";
import { ShadowReportTab } from "./shadow-report-tab";
import { countText, splitProposals } from "./supervision-logic";
import { TierMapTab } from "./tier-map-tab";
// Styles: ./agents.css, imported by both route-content files (a stylesheet cannot load under the node test runner).

/**
 * The Agents page (plan 5.12) for a company's local admin and accountant. FE-02 put the work first: Needs you,
 * To approve and Daily batch, with the stop switch in the header and the settings at the end. Activity, Shadow report
 * and Tier map (FE-01) only show. The server decides who may do what; the page asks it and shows its answer.
 */
export const AGENT_TABS = [
  ["needs", "Needs you"],
  ["approve", "To approve"],
  ["batch", "Daily batch"],
  ["activity", "Activity"],
  ["shadow", "Shadow report"],
  ["tiers", "Tier map"],
  ["settings", "Settings"],
] as const;
/** The space kept beside the chosen tab when the bar scrolls to it. */
const TAB_EDGE = 16;
export type AgentTab = (typeof AGENT_TABS)[number][0];

export const agentTabFrom = (value: string | null | undefined): AgentTab =>
  AGENT_TABS.find(([key]) => key === value)?.[0] ?? "needs";

export function AgentsPage({ user }: { user: User }) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = agentTabFrom(search.get("tab"));
  const proposals = useResource(() => loadProposals(user), `agent-proposals:${user.id}`);
  const batches = useResource(getReviewBatches, `agent-batches:${user.id}`);
  const policy = useResource(getAgentPolicy, `agent-policy:${user.id}`);
  const [request, setRequest] = useState<StopRequest>();
  const [message, setMessage] = useState("");
  const { needs, approve } = splitProposals(proposals.data?.actions ?? []);
  const openBatches = batches.data?.items.filter((item) => item.status === "open").length;
  const counts: Partial<Record<AgentTab, number>> = proposals.data ? { needs: needs.length, approve: approve.length, batch: openBatches } : { batch: openBatches };
  const full = (key: AgentTab) => key !== "batch" && !!proposals.data?.full;

  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const bar = useRef<HTMLDivElement>(null);
  // On a phone the tab bar scrolls: the chosen tab stays in view, also when a count that loads later widens the tabs
  // before it. Only the bar moves, never the page.
  useEffect(() => {
    const strip = bar.current, chosen = buttons.current[AGENT_TABS.findIndex(([key]) => key === tab)];
    if (!strip || !chosen) return;
    const show = () => {
      const outer = strip.getBoundingClientRect(), inner = chosen.getBoundingClientRect();
      if (inner.left < outer.left) strip.scrollLeft += inner.left - outer.left - TAB_EDGE;
      else if (inner.right > outer.right) strip.scrollLeft += inner.right - outer.right + TAB_EDGE;
    };
    const watcher = new ResizeObserver(show);
    [strip, ...buttons.current].forEach((element) => { if (element) watcher.observe(element); });
    return () => watcher.disconnect();
  }, [tab]);
  const choose = (key: AgentTab) => router.replace(key === "needs" ? pathname : `${pathname}?tab=${key}`, { scroll: false });
  // Arrow keys, Home and End move between the tabs, as a tab list does.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = AGENT_TABS.findIndex(([key]) => key === tab);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: AGENT_TABS.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = (next + AGENT_TABS.length) % AGENT_TABS.length;
    choose(AGENT_TABS[target][0]);
    buttons.current[target]?.focus();
  };

  return (
    <div className="agents-page">
      <PageHeader
        title="Agents"
        description="What the agents ask you to decide, what they did by themselves, and how far each step may go."
        actions={policy.data && <PauseButton policy={policy.data} onRequest={setRequest} />}
      />
      {policy.data && <StopNotice policy={policy.data} user={user} onRequest={setRequest} />}
      {!policy.data && policy.error && tab !== "settings" && <p className="agents-problem agents-row" role="alert">
        <span>The stop switch could not be loaded.</span><button type="button" className="btn small" onClick={() => void policy.refresh()}>Try again</button></p>}
      <div ref={bar} className="workspace-tabs agents-tabs" role="tablist" aria-label="Agents" onKeyDown={onKeyDown}>
        {AGENT_TABS.map(([key, label], index) => (
          <button key={key} ref={(node) => { buttons.current[index] = node; }} type="button" role="tab"
            id={`agents-tab-${key}`} aria-controls={`agents-panel-${key}`} aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1} className={tab === key ? "active" : ""} onClick={() => choose(key)}>
            {label}{counts[key] ? ` (${countText(counts[key], full(key))})` : ""}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`agents-panel-${tab}`} aria-labelledby={`agents-tab-${tab}`}>
        {(tab === "needs" || tab === "approve") && (
          proposals.loading ? <LoadingState variant="table" />
            : proposals.error || !proposals.data ? <ErrorState message={proposals.error || "Unable to load the agents' proposals."} retry={proposals.refresh} />
              : <ProposalsTab key={tab} user={user} kind={tab} proposals={proposals.data} items={tab === "needs" ? needs : approve} onChanged={proposals.refresh} />
        )}
        {tab === "batch" && (
          batches.loading ? <LoadingState variant="table" />
            : batches.error || !batches.data ? <ErrorState message={batches.error || "Unable to load the daily batches."} retry={batches.refresh} />
              : <DailyBatchTab user={user} batches={batches.data} documents={proposals.data?.documents ?? new Map()}
                // A flag makes a reversal proposal, so both lists are read again.
                onChanged={async () => { await Promise.all([batches.refresh(), proposals.refresh()]); }} />
        )}
        {tab === "activity" && <ActivityTab />}
        {tab === "shadow" && <ShadowReportTab />}
        {tab === "tiers" && <TierMapTab />}
        {tab === "settings" && (
          policy.loading ? <LoadingState variant="form" />
            : policy.error || !policy.data ? <ErrorState message={policy.error || "Unable to load the settings."} retry={policy.refresh} />
              : <AutomationSettings user={user} policy={policy.data} onChanged={policy.refresh} onStop={setRequest} onMessage={setMessage} />
        )}
      </div>
      {request && policy.data && <StopDialog request={request} policy={policy.data} onClose={() => setRequest(undefined)}
        onFailed={() => void policy.refresh()} onDone={(done) => { setRequest(undefined); setMessage(done); void policy.refresh(); }} />}
      <Toast message={message} />
    </div>
  );
}
