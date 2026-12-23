"use client";
import { Sparkles } from "lucide-react";
import type { User } from "@/types";
import { useResource } from "@/features/common/hooks/use-resource";
import { AttentionList, AttentionRow } from "@/features/common/today/dashboard-parts";
import { getAgentActions } from "@/lib/api/agents.service";
import { getReviewBatches } from "@/lib/api/agent-supervision.service";
import { attentionRows, type AgentAttentionRow } from "./supervision-logic";

/**
 * FE-02: what the agents need from this person, as rows for the dashboard and the AI Inbox. It loads beside the page
 * and never holds it up: nothing waiting, or a failed load, shows no row.
 */
export function useAgentAttention(user: User): AgentAttentionRow[] {
  const { data } = useResource(async () => {
    const [actions, batches] = await Promise.all([getAgentActions({ status: "pending" }).catch(() => []), getReviewBatches().catch(() => null)]);
    return attentionRows(actions, batches);
  }, `agent-attention:${user.id}`);
  return data ?? [];
}

export function AgentRows({ user, rows }: { user: User; rows: AgentAttentionRow[] }) {
  const area = user.role === "LOCAL_ADMIN" ? "company" : "workspace";
  return rows.map((row) => <AttentionRow key={row.tab} count={row.count} title={row.title} detail={row.detail} href={`/${area}/agents?tab=${row.tab}`}
    mark={<><Sparkles size={14} aria-hidden="true" className="text-ai" /><span className="sr-only">Agents: </span></>} />);
}

/** The same rows on their own, for the top of the AI Inbox. */
export function AgentAttention({ user }: { user: User }) {
  const rows = useAgentAttention(user);
  if (!rows.length) return null;
  return <section aria-label="From the agents" className="mb-4"><AttentionList><AgentRows user={user} rows={rows} /></AttentionList></section>;
}
