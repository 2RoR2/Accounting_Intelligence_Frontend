"use client";
import { useRef, type KeyboardEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/common/ui";
import { ActivityTab } from "./activity-tab";
import { ShadowReportTab } from "./shadow-report-tab";
import { TierMapTab } from "./tier-map-tab";
// Styles: ./agents.css, imported by both route-content files (a stylesheet cannot load under the node test runner).

/**
 * FE-01: the Agents page (plan 5.12) for a company's local admin and accountant. Three read-only tabs: Activity
 * (what agents proposed and why), Shadow report (how often people agreed, live and replay apart) and Tier map
 * (plan 5.8). Needs you, To approve, Daily batch and Settings are FE-02's: nothing on this page decides anything.
 */
export const AGENT_TABS = [
  ["activity", "Activity"],
  ["shadow", "Shadow report"],
  ["tiers", "Tier map"],
] as const;
export type AgentTab = (typeof AGENT_TABS)[number][0];

export const agentTabFrom = (value: string | null | undefined): AgentTab =>
  AGENT_TABS.find(([key]) => key === value)?.[0] ?? "activity";

export function AgentsPage() {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = agentTabFrom(search.get("tab"));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const choose = (key: AgentTab) => router.replace(key === "activity" ? pathname : `${pathname}?tab=${key}`, { scroll: false });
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
        description="What the agents proposed and why, how often people agreed with them, and how far each step may go. This page only shows: nothing here approves, rejects or posts."
      />
      <div className="workspace-tabs agents-tabs" role="tablist" aria-label="Agents" onKeyDown={onKeyDown}>
        {AGENT_TABS.map(([key, label], index) => (
          <button key={key} ref={(node) => { buttons.current[index] = node; }} type="button" role="tab"
            id={`agents-tab-${key}`} aria-controls={`agents-panel-${key}`} aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1} className={tab === key ? "active" : ""} onClick={() => choose(key)}>
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`agents-panel-${tab}`} aria-labelledby={`agents-tab-${tab}`}>
        {tab === "activity" && <ActivityTab />}
        {tab === "shadow" && <ShadowReportTab />}
        {tab === "tiers" && <TierMapTab />}
      </div>
    </div>
  );
}
