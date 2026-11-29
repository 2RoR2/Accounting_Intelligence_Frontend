"use client";
/**
 * Hooks that turn app events into a puppy state. They only read: the Ask AccordAI store (availability, open, turns)
 * and the mascot bus (celebrate signals, held Fraud Shield alerts). Reactions end on a timer, not an animation loop.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAssistantState } from "@/features/common/assistant/assistant-store";
import { REACTION_MS, SERVER_BUS_STATE, baseMascotState, mascotBus, pickMascotState, reactionBetween, type MascotBusState, type MascotState } from "./mascot-state";

export function useMascotBus(): MascotBusState {
  return useSyncExternalStore(mascotBus.subscribe, mascotBus.get, () => SERVER_BUS_STATE);
}

let greetedOnce = false;

/**
 * The puppy state for the Ask AccordAI launcher and panel: thinking while a question is out, a short reaction when an
 * answer arrives (happy, sorry, or "books only" for a rule-based fallback), hello when the panel opens, then idle.
 * `greet`: wave when this puppy first appears ("always"), or only the first time in this tab ("once").
 */
export function useAssistantMascot({ greet = false }: { greet?: "always" | "once" | false } = {}): MascotState {
  const state = useAssistantState();
  const bus = useMascotBus();
  const previous = useRef(state);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reaction, setReaction] = useState<MascotState | null>(null);

  const react = (next: MascotState) => {
    if (timer.current) clearTimeout(timer.current);
    setReaction(next);
    timer.current = setTimeout(() => {
      timer.current = null;
      setReaction(null);
    }, REACTION_MS);
  };

  useEffect(() => {
    if (greet === "always" || (greet === "once" && !greetedOnce)) {
      greetedOnce = true;
      react("hello");
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setReaction(null);
    };
    // Mount only: the greeting is for when this puppy first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const next = reactionBetween(previous.current, state);
    previous.current = state;
    if (next) react(next);
  }, [state]);

  return pickMascotState({ alert: bus.alerts > 0, signal: bus.signal, reaction, base: baseMascotState(state) });
}

/** Holds the alert pose on every puppy while `active` is true (for example a high Fraud Shield warning on screen). */
export function useMascotAlert(active: boolean): void {
  useEffect(() => (active ? mascotBus.holdAlert() : undefined), [active]);
}
