/**
 * The "month closed" moment, for anything that wants to celebrate it (the mascot session wires its animation here).
 *
 * After a successful sign-off the close page:
 *   1. dispatches `window` CustomEvent MONTH_CLOSED_EVENT with { period, label, score } (subscribe with onMonthClosed);
 *   2. sets `data-month-closed="true"` and the class `is-month-closed` on its root `.close-page`, and renders an empty
 *      `<div class="close-celebration-slot" data-slot="mascot">` in the hero, as a CSS / portal hook.
 * Nothing else depends on it; with no listener nothing happens.
 */

export const MONTH_CLOSED_EVENT = "accordai:month-closed";

export interface MonthClosedDetail { period: string; label: string; score: string }

export function emitMonthClosed(detail: MonthClosedDetail): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  window.dispatchEvent(new CustomEvent<MonthClosedDetail>(MONTH_CLOSED_EVENT, { detail }));
}

/** Subscribe to the month-closed moment. Returns the unsubscribe function. */
export function onMonthClosed(handler: (detail: MonthClosedDetail) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const listener = (event: Event) => handler((event as CustomEvent<MonthClosedDetail>).detail);
  window.addEventListener(MONTH_CLOSED_EVENT, listener);
  return () => window.removeEventListener(MONTH_CLOSED_EVENT, listener);
}
