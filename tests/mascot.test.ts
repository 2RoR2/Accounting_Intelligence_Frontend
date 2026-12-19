/** AccordAI puppy: state mapping, the signal bus, accessible markup, size budget, and CSS that animates only transform/opacity. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the components rely on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { MASCOT_PARTS, Mascot, watchVisibility } from "../src/components/mascot/mascot";
import { MascotCaughtUp, MascotChip, TurnMascot } from "../src/components/mascot/placements";
import {
  CELEBRATE_MS, MASCOT_LABELS, MASCOT_STATES, REACTION_MS, baseMascotState, createMascotBus, pickMascotState, reactionBetween, turnMascotState,
  type MascotAssistantSnapshot, type MascotTurn,
} from "../src/components/mascot/mascot-state";
import { AskButtonView } from "../src/features/common/assistant/assistant-panel";

const css = readFileSync(new URL("../src/styles/mascot.css", import.meta.url), "utf8");
const snap = (patch: Partial<MascotAssistantSnapshot> = {}): MascotAssistantSnapshot => ({ availability: "on", open: false, turns: [], ...patch });
const turn = (state: MascotTurn["state"], answer?: MascotTurn["answer"], id = "t1"): MascotTurn => ({ id, state, answer });
const ok = { refused: false, fallback: false };

test("base state: offline when AI_ASSIST is off, thinking while a question is out, otherwise idle", () => {
  assert.equal(baseMascotState(snap({ availability: "off" })), "offline");
  assert.equal(baseMascotState(snap({ turns: [turn("done", ok, "a"), turn("pending", undefined, "b")] })), "thinking");
  assert.equal(baseMascotState(snap({ turns: [turn("done", ok)] })), "idle");
  assert.equal(baseMascotState(snap({ availability: "checking" })), "idle");
});

test("a turn maps to answered, sorry (refused or failed) or offline (rule-based fallback from the books)", () => {
  assert.equal(turnMascotState(turn("pending")), "thinking");
  assert.equal(turnMascotState(turn("done", ok)), "answered");
  assert.equal(turnMascotState(turn("done", { refused: true, fallback: false })), "sorry");
  assert.equal(turnMascotState(turn("done", { refused: false, fallback: true })), "offline");
  assert.equal(turnMascotState(turn("error")), "sorry");
  // Answer kinds from the smart Ask contract: "not yet" (unknown) and refused are sorry, small talk waves, guide is happy.
  assert.equal(turnMascotState(turn("done", { ...ok, kind: "unknown" })), "sorry");
  assert.equal(turnMascotState(turn("done", { ...ok, kind: "refused" })), "sorry");
  assert.equal(turnMascotState(turn("done", { ...ok, kind: "smalltalk" })), "hello");
  assert.equal(turnMascotState(turn("done", { ...ok, kind: "help" })), "answered");
  assert.equal(turnMascotState(turn("done", { ...ok, kind: "answer" })), "answered");
  assert.equal(turnMascotState(turn("done")), "idle");
});

test("reactions: an answer arriving, a refusal, an error, and the panel opening", () => {
  const asking = snap({ open: true, turns: [turn("pending")] });
  assert.equal(reactionBetween(asking, snap({ open: true, turns: [turn("done", ok)] })), "answered");
  assert.equal(reactionBetween(asking, snap({ open: true, turns: [turn("done", { refused: true, fallback: false })] })), "sorry");
  assert.equal(reactionBetween(asking, snap({ open: true, turns: [turn("error")] })), "sorry");
  assert.equal(reactionBetween(snap(), snap({ open: true })), "hello");
  // Nothing new happened: no reaction (a page change, an already-finished turn, closing the panel).
  assert.equal(reactionBetween(snap({ open: true, turns: [turn("done", ok)] }), snap({ open: true, turns: [turn("done", ok)] })), null);
  assert.equal(reactionBetween(snap({ open: true }), snap({ open: false })), null);
  // A reload turns a cut-off question into an error, but it was never "pending" in this tab's previous snapshot.
  assert.equal(reactionBetween(snap(), snap({ turns: [turn("error")] })), null);
});

test("priority: alert beats a signal, a signal beats busy, busy beats a reaction, a reaction beats rest", () => {
  assert.equal(pickMascotState({ alert: true, signal: "celebrate", reaction: "answered", base: "thinking" }), "alert");
  assert.equal(pickMascotState({ alert: false, signal: "celebrate", reaction: "answered", base: "thinking" }), "celebrate");
  assert.equal(pickMascotState({ alert: false, signal: null, reaction: "hello", base: "thinking" }), "thinking");
  assert.equal(pickMascotState({ alert: false, signal: null, reaction: "sorry", base: "idle" }), "sorry");
  assert.equal(pickMascotState({ alert: false, signal: null, reaction: null, base: "offline" }), "offline");
});

test("bus: celebrate shows for a while then returns to rest; a newer signal replaces the timer; alerts are held and released once", () => {
  const timers: { run: () => void; ms: number; cancelled: boolean }[] = [];
  const bus = createMascotBus((run, ms) => { const entry = { run, ms, cancelled: false }; timers.push(entry); return entry; }, (handle) => { (handle as { cancelled: boolean }).cancelled = true; });
  let emits = 0;
  bus.subscribe(() => { emits += 1; });
  bus.signal("celebrate");
  assert.equal(bus.get().signal, "celebrate");
  assert.equal(timers[0].ms, CELEBRATE_MS);
  bus.signal("sorry");
  assert.equal(timers[0].cancelled, true);
  assert.equal(timers[1].ms, REACTION_MS);
  timers[1].run();
  assert.equal(bus.get().signal, null);
  const release = bus.holdAlert();
  const release2 = bus.holdAlert();
  assert.equal(bus.get().alerts, 2);
  release();
  release();
  assert.equal(bus.get().alerts, 1);
  release2();
  assert.equal(bus.get().alerts, 0);
  assert.ok(emits >= 6);
});

test("every state renders one small SVG with its parts, under the 8 KB budget", () => {
  const sizes: Record<string, number> = {};
  for (const state of MASCOT_STATES) {
    const html = renderToStaticMarkup(createElement(Mascot, { state, size: 120 }));
    sizes[state] = Buffer.byteLength(html);
    assert.equal((html.match(/<svg/g) ?? []).length, 1, state);
    assert.match(html, new RegExp(`class="mascot is-${state}"`));
    assert.ok(sizes[state] < 8192, `${state} is ${sizes[state]} bytes`);
    assert.doesNotMatch(html, /<image|<foreignObject|<text|filter=|<script/);
  }
  const all = Object.values(sizes).reduce((sum, value) => sum + value, 0);
  assert.ok(all < 9 * 8192);
  const extra = (state: (typeof MASCOT_STATES)[number]) => renderToStaticMarkup(createElement(Mascot, { state }));
  assert.match(extra("hello"), /m-badge/);
  assert.match(extra("hello"), /m-wave/);
  assert.match(extra("thinking"), /m-glass/);
  assert.match(extra("answered"), /m-tongue/);
  assert.match(extra("sorry"), /m-sweat/);
  assert.match(extra("alert"), /m-bubble/);
  assert.match(extra("sleeping"), /m-zs/);
  assert.match(extra("celebrate"), /m-conf/);
  assert.match(extra("offline"), /m-batt/);
  assert.doesNotMatch(extra("idle"), /m-badge|m-glass|m-sweat|m-bubble|m-zs|m-conf|m-batt/);
  assert.equal(Object.keys(MASCOT_PARTS).length, MASCOT_STATES.length);
  console.log(`  mascot markup bytes per state: ${JSON.stringify(sizes)}; css ${Buffer.byteLength(css)} bytes`);
});

test("accessibility: decorative puppies are hidden; otherwise a labelled image", () => {
  const hidden = renderToStaticMarkup(createElement(Mascot, { state: "thinking", decorative: true }));
  assert.match(hidden, /^<span class="mascot is-thinking" data-state="thinking" style="[^"]*" aria-hidden="true">/);
  assert.doesNotMatch(hidden, /role="img"|aria-label/);
  const labelled = renderToStaticMarkup(createElement(Mascot, { state: "sleeping" }));
  assert.match(labelled, /^<span class="mascot is-sleeping"[^>]*role="img"/);
  // The drawing inside is never announced on its own.
  assert.match(labelled, /<svg viewBox="0 0 120 120" width="40" height="40" aria-hidden="true" focusable="false">/);
  assert.match(labelled, new RegExp(`aria-label="${MASCOT_LABELS.sleeping}"`));
  assert.match(renderToStaticMarkup(createElement(Mascot, { state: "idle", label: "Custom" })), /aria-label="Custom"/);
});

test("still pose: the still prop adds is-still, and CSS stops all motion for it and for prefers-reduced-motion", () => {
  assert.match(renderToStaticMarkup(createElement(Mascot, { state: "celebrate", still: true })), /class="mascot is-celebrate is-still"/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(Mascot, { state: "celebrate" })), /is-still/);
  assert.match(css, /\.mascot\.is-still, \.mascot\.is-still \* \{ animation: none !important;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.mascot, \.mascot \* \{ animation: none !important;/);
  assert.match(css, /\.mascot-paused \.mascot, \.mascot-paused \.mascot \* \{ animation-play-state: paused !important; \}/);
});

test("CSS keyframes animate only transform and opacity, and transitions only transform", () => {
  const frames = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\}\s*\}/g)];
  assert.ok(frames.length >= 14, `found ${frames.length} keyframes`);
  for (const [, name, body] of frames) {
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((match) => match[1]);
    for (const prop of props) assert.ok(prop === "transform" || prop === "opacity", `${name} animates ${prop}`);
  }
  // UI-03 put the timing on the motion tokens.
  for (const [, value] of css.matchAll(/transition:\s*([^;]+);/g)) {
    assert.match(value, /^(transform ([\d.]+s|var\(--duration-[a-z]+\)) (ease|var\(--ease-[a-z-]+\))|none !important)$/);
  }
  // Every animation named in a rule is defined.
  const defined = new Set(frames.map((frame) => frame[1]));
  for (const [, list] of css.matchAll(/animation(?:-name)?:\s*([^;]+);/g)) {
    for (const part of list.split(",")) {
      const name = part.trim().split(/\s+/).find((word) => word.startsWith("m-"));
      if (name) assert.ok(defined.has(name), `missing @keyframes ${name}`);
    }
  }
});

test("long-lived poses (idle, sleeping, alert, offline) move parts only during the tick; whole-puppy motion is on the HTML wrapper", () => {
  for (const state of ["idle", "sleeping", "alert", "offline"]) {
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*animation[^{}]*)\}/g)) {
      const parts = selector.split(",").map((part) => part.trim()).filter((part) => part.includes(`.is-${state}`));
      for (const part of parts) {
        // ".mascot.is-idle .m-tail" (a part) rather than ".mascot.is-idle" (the whole puppy, on the HTML wrapper).
        const inner = /\.is-[a-z]+(\[data-tick\])?\s+\S/.test(part);
        if (inner && body.includes("infinite")) assert.ok(part.includes("[data-tick]"), `${part} animates a part forever`);
      }
    }
  }
  assert.ok(css.includes(".mascot.is-idle, .mascot.is-hello { animation: m-bob"));
  assert.ok(css.includes(".mascot.is-sleeping { animation: m-breathe"));
  assert.ok(css.includes(".mascot.is-idle[data-tick] .m-eyes { animation: m-blink"));
});

test("pauses while the tab is hidden: one listener toggles html.mascot-paused and is removed with the last puppy", () => {
  const classes = new Set<string>();
  const listeners = new Map<string, () => void>();
  const fake = {
    hidden: false,
    documentElement: { classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)), remove: (name: string) => classes.delete(name) } },
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  const holder = globalThis as { document?: unknown };
  const before = holder.document;
  holder.document = fake;
  try {
    const stopA = watchVisibility();
    const stopB = watchVisibility();
    assert.equal(listeners.size, 1);
    fake.hidden = true;
    listeners.get("visibilitychange")?.();
    assert.ok(classes.has("mascot-paused"));
    fake.hidden = false;
    listeners.get("visibilitychange")?.();
    assert.ok(!classes.has("mascot-paused"));
    stopA?.();
    assert.equal(listeners.size, 1);
    stopB?.();
    assert.equal(listeners.size, 0);
  } finally {
    holder.document = before;
  }
});

test("placements: the Ask button keeps its text with the puppy beside it; the AI Inbox empty state sleeps", () => {
  const button = renderToStaticMarkup(createElement(AskButtonView, { availability: "on", hosted: true, open: false, onClick: () => {} }));
  assert.match(button, /<button[^>]*class="ask-trigger"/);
  assert.match(button, /class="ask-pup" aria-hidden="true"><span class="mascot is-idle"/);
  assert.match(button, /<span>Ask AccordAI<\/span>/);
  // assistant.css visually hides every span in the compact (icon-only) button; the porthole and puppy opt back in.
  assert.ok(css.includes(".ask-trigger span.ask-pup { position: static;"));
  assert.ok(css.includes(".ask-trigger .ask-pup span.mascot { position: static; overflow: visible; clip-path: none;"));
  // The dark theme strokes every svg in the button; the puppy keeps its own strokes.
  assert.ok(css.includes(".app-shell .ask-trigger .ask-pup .mascot svg { stroke: none !important;"));
  const empty = renderToStaticMarkup(createElement(MascotCaughtUp, { message: "Nothing to review." }));
  assert.match(empty, /mascot is-sleeping/);
  assert.match(empty, /All caught up/);
  assert.match(empty, /Nothing to review\./);
});

test("reply avatars: posed for the reply, still unless it is the newest reply being worked on; no sparkles left for the assistant", () => {
  const html = (props: Parameters<typeof TurnMascot>[0]) => renderToStaticMarkup(createElement(TurnMascot, props));
  assert.match(html({ turn: turn("pending"), live: true }), /^<span class="mascot is-thinking ask-avatar-pup" data-state="thinking"[^>]*aria-hidden="true">/);
  // Server render: a finished reply starts still; the newest one moves for a few seconds after mount (effect, not run here).
  assert.match(html({ turn: turn("done", ok), live: true }), /class="mascot is-answered is-still ask-avatar-pup"/);
  assert.match(html({ turn: turn("done", { ...ok, kind: "unknown" }) }), /class="mascot is-sorry is-still/);
  assert.match(html({ turn: turn("error") }), /class="mascot is-sorry is-still/);
  assert.match(html({ turn: turn("pending") }), /class="mascot is-thinking is-still/);
  assert.match(renderToStaticMarkup(createElement(MascotChip)), /^<span class="mascot-chip" aria-hidden="true"><span class="mascot is-idle is-still"/);
  const panel = readFileSync(new URL("../src/features/common/assistant/assistant-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(panel, /Sparkles/);
  assert.equal((panel.match(/<TurnMascot /g) ?? []).length, 3);
  assert.match(panel, /<span className="ask-orb ask-orb-mascot" aria-hidden="true"><AssistantMascot size=\{88\} greet="always" \/><\/span>/);
});

test("the mascot source uses no JS animation loop, Lottie, video or WebGL", () => {
  for (const file of ["mascot.tsx", "mascot-state.ts", "use-mascot.ts", "placements.tsx"]) {
    const text = readFileSync(new URL(`../src/components/mascot/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /requestAnimationFrame|setInterval|lottie|<video|WebGL|three/i, file);
  }
});
