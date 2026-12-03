/**
 * The AccordAI puppy's states and the rules that pick one. Pure logic plus a tiny signal bus, so it runs under the
 * Node test runner and any page can trigger a reaction (`celebrate()`, a held Fraud Shield alert) without a provider.
 * Nothing here animates: the CSS in src/styles/mascot.css does that with transform and opacity only.
 */

export const MASCOT_STATES = ["idle", "hello", "thinking", "answered", "sorry", "alert", "sleeping", "celebrate", "offline"] as const;
export type MascotState = (typeof MASCOT_STATES)[number];

/** How long a reaction (hello, answered, sorry, a fallback answer) shows before the puppy settles back to idle. */
export const REACTION_MS = 3500;
/** How long `celebrate()` shows the party hat and confetti. */
export const CELEBRATE_MS = 5000;

/** Plain-language labels, used when the puppy is not decorative. */
export const MASCOT_LABELS: Record<MascotState, string> = {
  idle: "AccordAI puppy",
  hello: "AccordAI puppy waving hello",
  thinking: "AccordAI puppy looking through your books",
  answered: "AccordAI puppy, happy: your answer is ready",
  sorry: "AccordAI puppy, sorry: it can't do that",
  alert: "AccordAI puppy, alert: a high fraud warning is on screen",
  sleeping: "AccordAI puppy asleep: all caught up",
  celebrate: "AccordAI puppy celebrating: the month is closed",
  offline: "AccordAI puppy resting: AI is off, so answers come from your books only",
};

/* ---------- Mapping the Ask AccordAI store to a state ---------- */

/** The slice of the assistant store the puppy reads (structurally the same as AssistantState / Turn). */
export type MascotTurn = { id: string; state: "pending" | "done" | "error"; answer?: { refused: boolean; fallback: boolean; kind?: string } };
export type MascotAssistantSnapshot = { availability: "checking" | "on" | "off"; open: boolean; turns: readonly MascotTurn[] };

/** What the puppy does while nothing has just happened. */
export function baseMascotState(snapshot: MascotAssistantSnapshot): MascotState {
  if (snapshot.availability === "off") return "offline";
  if (snapshot.turns.some((turn) => turn.state === "pending")) return "thinking";
  return "idle";
}

/**
 * The pose for one turn: busy, answered, declined or "not yet" (kind `unknown`), failed, small talk, or answered from
 * the books without the AI model.
 */
export function turnMascotState(turn: MascotTurn): MascotState {
  if (turn.state === "pending") return "thinking";
  if (turn.state === "error") return "sorry";
  const answer = turn.answer;
  if (!answer) return "idle";
  if (answer.refused || answer.kind === "refused" || answer.kind === "unknown") return "sorry";
  if (answer.fallback) return "offline";
  if (answer.kind === "smalltalk") return "hello";
  return "answered";
}

/** The short reaction to a change in the store, or null when nothing worth reacting to happened. */
export function reactionBetween(previous: MascotAssistantSnapshot, next: MascotAssistantSnapshot): MascotState | null {
  for (const turn of next.turns) {
    const before = previous.turns.find((item) => item.id === turn.id);
    if (before?.state === "pending" && turn.state !== "pending") return turnMascotState(turn);
  }
  if (!previous.open && next.open) return "hello";
  return null;
}

/** Priority: a high fraud warning on screen, then a page signal (celebrate), then "busy", then a reaction, then rest. */
export function pickMascotState({ alert, signal, reaction, base }: { alert: boolean; signal: MascotState | null; reaction: MascotState | null; base: MascotState }): MascotState {
  if (alert) return "alert";
  if (signal) return signal;
  if (base === "thinking") return "thinking";
  return reaction ?? base;
}

/* ---------- The signal bus ---------- */

/** Window event other code may dispatch instead of importing: `new CustomEvent(MASCOT_EVENT, { detail: "celebrate" })`. */
export const MASCOT_EVENT = "accordai:mascot";

export type MascotBusState = { signal: MascotState | null; alerts: number };

type Schedule = (run: () => void, ms: number) => unknown;
type Cancel = (handle: unknown) => void;

export function createMascotBus(
  schedule: Schedule = (run, ms) => setTimeout(run, ms),
  cancel: Cancel = (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
) {
  let state: MascotBusState = { signal: null, alerts: 0 };
  let timer: unknown = null;
  let windowHooked = false;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<MascotBusState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  function signal(next: MascotState, ms: number = next === "celebrate" ? CELEBRATE_MS : REACTION_MS) {
    if (timer !== null) cancel(timer);
    set({ signal: next });
    timer = schedule(() => {
      timer = null;
      set({ signal: null });
    }, ms);
  }

  function onWindowEvent(event: Event) {
    const detail = (event as CustomEvent<unknown>).detail;
    if (typeof detail === "string" && (MASCOT_STATES as readonly string[]).includes(detail)) signal(detail as MascotState);
  }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      if (!windowHooked && typeof window !== "undefined") {
        windowHooked = true;
        window.addEventListener(MASCOT_EVENT, onWindowEvent);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    signal,
    /** Hold the alert pose while something is on screen. Returns the release function (safe to call twice). */
    holdAlert(): () => void {
      set({ alerts: state.alerts + 1 });
      let released = false;
      return () => {
        if (released) return;
        released = true;
        set({ alerts: Math.max(0, state.alerts - 1) });
      };
    },
  };
}

export type MascotBus = ReturnType<typeof createMascotBus>;

/** The bus the app uses. */
export const mascotBus = createMascotBus();
export const SERVER_BUS_STATE: MascotBusState = { signal: null, alerts: 0 };

/** Month closed: party hat, confetti and a hop on every puppy on screen for a few seconds. */
export function celebrate(): void {
  mascotBus.signal("celebrate", CELEBRATE_MS);
}

/** A short reaction on every puppy on screen (for example `signalMascot("sorry")`). */
export function signalMascot(state: MascotState, ms?: number): void {
  mascotBus.signal(state, ms);
}
