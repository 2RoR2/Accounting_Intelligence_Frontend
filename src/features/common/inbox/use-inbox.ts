"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { dismissInboxItem, getInbox, runInboxAction } from "@/lib/api/inbox.service";
import { buildCards } from "./inbox-cards";
import { InboxFlow, type InboxState } from "./inbox-flow";

/** One inbox for the whole tab: the menu badge and the page read the same list, so Accept updates both. */
export const inboxFlow = new InboxFlow({ load: getInbox, run: runInboxAction, dismiss: dismissInboxItem });

const serverState: InboxState = inboxFlow.getState();

export function useInbox(): InboxState {
  return useSyncExternalStore(inboxFlow.subscribe, inboxFlow.getState, () => serverState);
}

/**
 * For the menu. `available` is true only after the backend answered: a 403 (AI_ASSIST off), an error, or a
 * signed-out user all leave it false, so the AI links never point at a feature that is not there.
 */
export function useAiNav(enabled: boolean): { available: boolean; count: number } {
  const state = useInbox();
  useEffect(() => { if (enabled) void inboxFlow.ensureLoaded(); }, [enabled]);
  // The badge counts the page's cards, not raw items: a supplier email draft joins its bank-change warning on the page
  // (audit 2026-11-29: the menu said 16 while the page said "All 15").
  const count = useMemo(() => buildCards(state.items).length, [state.items]);
  return { available: enabled && state.phase === "ready", count };
}
