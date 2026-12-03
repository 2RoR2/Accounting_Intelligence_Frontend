"use client";
/** Ready-made puppies for the places the app shows one, so each host file needs only a one-line change. */
import { useEffect, useState } from "react";
import { Mascot } from "./mascot";
import { REACTION_MS, turnMascotState, type MascotTurn } from "./mascot-state";
import { useAssistantMascot, useMascotBus } from "./use-mascot";

/**
 * The small avatar beside one Ask AccordAI reply, posed for that reply (thinking, happy, sorry, hello, books only).
 * Only the newest reply moves, and only while it is being worked on or for a few seconds after it arrives; older replies
 * hold a still pose, so a long conversation never runs many animations at once. Decorative.
 */
export function TurnMascot({ turn, live = false, size = 30 }: { turn: MascotTurn; live?: boolean; size?: number }) {
  const state = turnMascotState(turn);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!live || turn.state === "pending") return;
    setFresh(true);
    const timer = setTimeout(() => setFresh(false), REACTION_MS);
    return () => clearTimeout(timer);
  }, [live, turn.state]);
  const moving = live && (turn.state === "pending" || fresh);
  return <Mascot state={state} size={size} decorative still={!moving} className="ask-avatar-pup" />;
}

/** The Ask AccordAI puppy: follows the assistant (busy, answered, declined, off) and page signals. Decorative. */
export function AssistantMascot({ size = 40, greet = false, className }: { size?: number; greet?: "always" | "once" | false; className?: string }) {
  const state = useAssistantMascot({ greet });
  return <Mascot state={state} size={size} decorative className={className} />;
}

/** A tiny still puppy for buttons that open the assistant ("Explain this report"). Decorative, never animated. */
export function MascotChip({ size = 20 }: { size?: number }) {
  return <span className="mascot-chip" aria-hidden="true"><Mascot state="idle" size={size} decorative still /></span>;
}

/** "All caught up": a sleeping puppy over the empty-state message (it still celebrates or alerts on a page signal). */
export function MascotCaughtUp({ title = "All caught up", message }: { title?: string; message: string }) {
  const bus = useMascotBus();
  const state = bus.alerts > 0 ? "alert" : bus.signal ?? "sleeping";
  return (
    <div className="empty mascot-caught-up">
      <Mascot state={state} size={112} decorative />
      <h3>{title}</h3>
      <p>{message}</p>
    </div>
  );
}
