"use client";
/**
 * The AccordAI puppy: one small inline SVG with swappable parts (eyes, mouth, front paw, accessories) per state.
 * Soft "3D toy" look from radial gradients, a highlight and a contact shadow; no filters, images or fonts.
 * Motion is CSS only (src/styles/mascot.css): transform and opacity keyframes, no JS loop. It holds a still pose under
 * `prefers-reduced-motion` or the `still` prop, and pauses while the tab is hidden.
 */
import { useEffect, useId } from "react";
import { MASCOT_LABELS, type MascotState } from "./mascot-state";

type Eyes = "open" | "happy" | "closed" | "worried" | "wide" | "sleepy";
type Mouth = "smile" | "tongue" | "wobble" | "o" | "flat";
type Paw = "ground" | "wave" | "hold";
type Parts = { eyes: Eyes; mouth: Mouth; paw: Paw; extra?: "badge" | "glass" | "sweat" | "bubble" | "zs" | "party" | "battery" };

export const MASCOT_PARTS: Record<MascotState, Parts> = {
  idle: { eyes: "open", mouth: "smile", paw: "ground" },
  hello: { eyes: "open", mouth: "smile", paw: "wave", extra: "badge" },
  thinking: { eyes: "open", mouth: "flat", paw: "hold", extra: "glass" },
  answered: { eyes: "happy", mouth: "tongue", paw: "ground" },
  sorry: { eyes: "worried", mouth: "wobble", paw: "ground", extra: "sweat" },
  alert: { eyes: "wide", mouth: "o", paw: "ground", extra: "bubble" },
  sleeping: { eyes: "closed", mouth: "flat", paw: "ground", extra: "zs" },
  celebrate: { eyes: "happy", mouth: "tongue", paw: "ground", extra: "party" },
  offline: { eyes: "sleepy", mouth: "flat", paw: "ground", extra: "battery" },
};

// AccordAI blues (--blue-bright #67adff, --blue-brand #3c92f7, deep #2465b8), and greys for "offline".
const BLUE = { l: "#cde6ff", m: "#4c9cf8", d: "#2160b2", e1: "#3a86e8", e2: "#1a4c95", mz: "#d3e6fb", t: "#3f8eef", toe: "#9fbde3" };
const GREY = { l: "#f1f3f6", m: "#b6bfcc", d: "#7f8a9b", e1: "#98a2b2", e2: "#677284", mz: "#e0e4ea", t: "#a3adbb", toe: "#b4bcc8" };
const INK = "#10203a";

/* ---------- One page-wide helper: pause while the tab is hidden, and a "tick" for small idle gestures ---------- */

/**
 * Chrome cannot hand animations of parts *inside* an SVG to the compositor, so a tail that wags forever would repaint
 * the puppy every frame. Long-lived poses (idle, sleeping, alert, offline) therefore move the whole SVG (composited)
 * and only blink, wag or float their z's during a short tick: `data-tick` is set on every puppy for TICK_MS, once
 * every few seconds. This is one timer for the page, not a per-frame loop.
 */
export const TICK_MS = 1800;
export const TICK_GAP_MS = 5200;

let watchers = 0;
let onVisibility: (() => void) | null = null;
let tickTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleTick() {
  tickTimer = setTimeout(() => {
    const still = document.hidden || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (!still) {
      const puppies = Array.from(document.querySelectorAll<HTMLElement>(".mascot"));
      puppies.forEach((puppy) => puppy.setAttribute("data-tick", ""));
      setTimeout(() => puppies.forEach((puppy) => puppy.removeAttribute("data-tick")), TICK_MS);
    }
    scheduleTick();
  }, TICK_GAP_MS + Math.round(Math.random() * 1200));
}

export function watchVisibility(): (() => void) | undefined {
  if (typeof document === "undefined") return undefined;
  watchers += 1;
  if (!onVisibility) {
    onVisibility = () => document.documentElement.classList.toggle("mascot-paused", document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    scheduleTick();
  }
  return () => {
    watchers -= 1;
    if (watchers === 0 && onVisibility) {
      document.removeEventListener("visibilitychange", onVisibility);
      document.documentElement.classList.remove("mascot-paused");
      onVisibility = null;
      if (tickTimer) clearTimeout(tickTimer);
      tickTimer = null;
    }
  };
}

/* ---------- Parts ---------- */

function EyesPart({ kind }: { kind: Eyes }) {
  const line = { fill: "none", stroke: INK, strokeLinecap: "round" as const };
  if (kind === "happy") return <path d="M41 52Q47 45 53 52M67 52Q73 45 79 52" {...line} strokeWidth="2.8" />;
  if (kind === "closed") return <path d="M41 50Q47 55 53 50M67 50Q73 55 79 50" {...line} strokeWidth="2.4" />;
  if (kind === "sleepy") return <g><path d="M41 50a6 5 0 0 0 12 0ZM67 50a6 5 0 0 0 12 0Z" fill={INK} /><path d="M40 51Q47 48.5 54 50M66 50Q73 48.5 80 51" {...line} strokeWidth="1.8" /></g>;
  const ry = kind === "wide" ? 7.5 : kind === "worried" ? 6 : 7;
  return (
    <g className="m-eyes">
      {[47, 73].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="50" rx={kind === "wide" ? 6.5 : 6} ry={ry} fill={INK} />
          <circle cx={x + 2} cy="47" r="2.4" fill="#fff" />
          <circle cx={x - 2} cy="53" r="1.1" fill="#fff" opacity=".8" />
        </g>
      ))}
      {kind === "worried" && <path d="M41 43L51 40M79 43L69 40" {...line} strokeWidth="2" />}
      {kind === "wide" && <path d="M41 39Q46 36 51 38M69 38Q74 36 79 39" {...line} strokeWidth="1.8" />}
    </g>
  );
}

function MouthPart({ kind }: { kind: Mouth }) {
  const line = { fill: "none", stroke: INK, strokeWidth: "1.6", strokeLinecap: "round" as const };
  if (kind === "o") return <g><path d="M60 62.5v2" {...line} /><ellipse cx="60" cy="67.5" rx="2.4" ry="2.8" fill={INK} /></g>;
  if (kind === "wobble") return <path d="M60 62.5v2M55 68Q57.5 66 60 67.5Q62.5 69 65 67" {...line} />;
  if (kind === "flat") return <path d="M60 62.5v2.5M56.5 66.5Q60 68 63.5 66.5" {...line} />;
  return (
    <g>
      {kind === "tongue" && <path className="m-tongue" d="M57 66.5Q57 72.5 60 72.5Q63 72.5 63 66.5Z" fill="#ff7d9c" />}
      <path d="M60 62.5v2.5M60 65Q57 68 54.5 65.5M60 65Q63 68 65.5 65.5" {...line} />
    </g>
  );
}

function Toes({ x, y, color }: { x: number; y: number; color: string }) {
  return <path d={`M${x - 3} ${y - 2}v3M${x} ${y - 2.5}v3.5M${x + 3} ${y - 2}v3`} stroke={color} strokeWidth="1" strokeLinecap="round" />;
}

/* ---------- The puppy ---------- */

export function Mascot({ state = "idle", size = 40, decorative = false, label, still = false, className = "" }: {
  state?: MascotState;
  /** Width and height in CSS pixels. */
  size?: number;
  /** Hidden from assistive tech (use when nearby text already says what is going on). */
  decorative?: boolean;
  /** Overrides the default accessible label for the state. */
  label?: string;
  /** Holds the static pose (galleries, print, or a place where motion would distract). */
  still?: boolean;
  className?: string;
}) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  useEffect(watchVisibility, []);
  const parts = MASCOT_PARTS[state];
  const c = state === "offline" ? GREY : BLUE;
  const fill = (key: string) => `url(#${id}${key})`;
  const a11y = decorative ? { "aria-hidden": true as const } : { role: "img", "aria-label": label ?? MASCOT_LABELS[state] };

  return (
    // The wrapper is an HTML box so the compositor can move the whole puppy (bob, hop) without repainting the page.
    <span className={`mascot is-${state}${still ? " is-still" : ""} ${className}`.trim()} data-state={state} style={{ width: size, height: size }} {...a11y}>
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}b`} cx=".36" cy=".3" r=".8"><stop offset="0" stopColor={c.l} /><stop offset=".5" stopColor={c.m} /><stop offset="1" stopColor={c.d} /></radialGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c.e1} /><stop offset="1" stopColor={c.e2} /></linearGradient>
        <radialGradient id={`${id}m`} cx=".45" cy=".3" r=".8"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor={c.mz} /></radialGradient>
        <radialGradient id={`${id}s`}><stop offset="0" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}g`}><stop offset="0" stopColor="#0b2347" stopOpacity=".3" /><stop offset="1" stopColor="#0b2347" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse className="m-shadow" cx="60" cy="111" rx="32" ry="5" fill={fill("g")} />
      <g className="m-pup">
        <path className="m-tail" d="M83 95Q99 94 101 79" fill="none" stroke={c.t} strokeWidth="7" strokeLinecap="round" />
        <ellipse cx="39" cy="99" rx="12" ry="9" fill={fill("b")} />
        <ellipse cx="81" cy="99" rx="12" ry="9" fill={fill("b")} />
        <ellipse cx="60" cy="87" rx="25" ry="22" fill={fill("b")} />
        <ellipse cx="60" cy="92" rx="14" ry="13" fill={fill("m")} opacity=".9" />
        <ellipse cx="50" cy="104" rx="8" ry="6" fill={fill("m")} /><Toes x={50} y={104} color={c.toe} />
        {parts.paw === "ground" && <><ellipse cx="70" cy="104" rx="8" ry="6" fill={fill("m")} /><Toes x={70} y={104} color={c.toe} /></>}
        {parts.extra === "badge" && (
          <g className="m-badge">
            <path d="M51 70L60 79L69 70" fill="none" stroke="#fff" strokeWidth="1.3" opacity=".85" />
            <rect x="53" y="78" width="14" height="11" rx="2.5" fill="#fff" stroke="#2465b8" strokeWidth=".9" />
            <circle cx="57" cy="83.5" r="1.9" fill="#3c92f7" />
            <path d="M60.5 82h4M60.5 85h4" stroke="#9dbbe0" strokeWidth="1.3" strokeLinecap="round" />
          </g>
        )}
        <g className="m-head">
          <ellipse cx="60" cy="50" rx="32" ry="28" fill={fill("b")} />
          <ellipse cx="45" cy="34" rx="13" ry="8" fill={fill("s")} transform="rotate(-24 45 34)" />
          <ellipse cx="60" cy="63" rx="14" ry="10.5" fill={fill("m")} />
          <ellipse cx="39" cy="61" rx="5" ry="3" fill="#ffb1c6" opacity=".8" />
          <ellipse cx="81" cy="61" rx="5" ry="3" fill="#ffb1c6" opacity=".8" />
          <EyesPart kind={parts.eyes} />
          <MouthPart kind={parts.mouth} />
          <g className="m-nose">
            <path d="M54 56Q60 53 66 56Q64.5 61.5 60 62.5Q55.5 61.5 54 56Z" fill="#162036" />
            <ellipse cx="58" cy="56.4" rx="1.8" ry="1" fill="#fff" opacity=".75" />
          </g>
          <path className="m-ear m-ear-l" d="M37 27C24 27 15 40 17 57C18 65 26 68 30 61C34 53 38 41 41 31Z" fill={fill("e")} />
          <path className="m-ear m-ear-r" d="M83 27C96 27 105 40 103 57C102 65 94 68 90 61C86 53 82 41 79 31Z" fill={fill("e")} />
          {parts.extra === "sweat" && <path className="m-sweat" d="M91 21Q95.5 27.5 91 30.5Q86.5 27.5 91 21Z" fill="#cfe8ff" stroke="#5fa8f5" strokeWidth="1" />}
          {parts.extra === "party" && (
            <g transform="rotate(-14 60 24)">
              <path d="M50 25L60 2L70 25Z" fill="#ff7aa8" />
              <path d="M49 25Q60 29 71 25" fill="none" stroke="#ffd34d" strokeWidth="3" strokeLinecap="round" />
              <circle cx="58" cy="16" r="1.6" fill="#fff" /><circle cx="63" cy="10" r="1.4" fill="#fff" />
              <circle cx="60" cy="2" r="3.5" fill="#ffd34d" />
            </g>
          )}
        </g>
        {parts.paw === "wave" && (
          <g className="m-wave">
            <path d="M80 86Q87 80 87 72" fill="none" stroke={c.m} strokeWidth="9" strokeLinecap="round" />
            <ellipse cx="87" cy="69" rx="7" ry="7.5" fill={fill("m")} />
          </g>
        )}
        {parts.extra === "glass" && (
          <g className="m-glass">
            <path d="M85 70l7 8" stroke="#8b5a2b" strokeWidth="3.6" strokeLinecap="round" />
            <circle cx="79" cy="64" r="8" fill="#e8f4ff" fillOpacity=".45" stroke="#f2b632" strokeWidth="2.6" />
            <path d="M74 62a6 6 0 0 1 4-4" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        )}
        {parts.paw === "hold" && <g><path d="M80 90Q88 88 91 82" fill="none" stroke={c.m} strokeWidth="8" strokeLinecap="round" /><ellipse cx="92" cy="80" rx="6" ry="5.5" fill={fill("m")} /></g>}
      </g>
      {parts.extra === "zs" && (
        <g className="m-zs" fill="none" stroke="#7fb5f5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M84 33h5l-5 6h5" /><path d="M92 22h6.5l-6.5 8h6.5" /><path d="M101 9h8l-8 10h8" />
        </g>
      )}
      {parts.extra === "bubble" && (
        <g className="m-bubble">
          <path d="M91 28l-4 7 8-3Z" fill="#e5484d" />
          <circle cx="99" cy="21" r="11" fill="#e5484d" />
          <rect x="97.4" y="13.5" width="3.2" height="9" rx="1.6" fill="#fff" />
          <circle cx="99" cy="26.5" r="1.8" fill="#fff" />
        </g>
      )}
      {parts.extra === "party" && (
        <g className="m-conf">
          {[[18, 14, "#ffd34d"], [30, 4, "#ff7aa8"], [44, 10, "#67adff"], [78, 6, "#5fd39a"], [90, 14, "#ffd34d"], [102, 4, "#ff7aa8"], [10, 30, "#5fd39a"], [108, 28, "#67adff"]].map(([x, y, color], index) => (
            <rect key={index} x={x} y={y} width="3.2" height="5" rx="1" fill={color as string} />
          ))}
        </g>
      )}
      {parts.extra === "battery" && (
        <g className="m-batt">
          <rect x="86" y="12" width="18" height="10" rx="2.5" fill="#fff" stroke="#8792a3" strokeWidth="1.8" />
          <rect x="104.5" y="15" width="2.5" height="4" rx="1" fill="#8792a3" />
          <rect className="m-low" x="88.5" y="14.5" width="4" height="5" rx="1" fill="#e5484d" />
        </g>
      )}
    </svg>
    </span>
  );
}
