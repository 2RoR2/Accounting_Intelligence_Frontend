/**
 * The AccordAI puppy mascot. Styles: src/styles/mascot.css (global, loaded by the root layout, so the Node test runner
 * never imports CSS). Month closed? Call `celebrate()`. A high fraud warning on screen? `useMascotAlert(true)`.
 */
export { Mascot, MASCOT_PARTS } from "./mascot";
export { AssistantMascot, MascotCaughtUp } from "./placements";
export { useAssistantMascot, useMascotAlert, useMascotBus } from "./use-mascot";
export { CELEBRATE_MS, MASCOT_EVENT, MASCOT_LABELS, MASCOT_STATES, REACTION_MS, celebrate, signalMascot, turnMascotState, type MascotState } from "./mascot-state";
