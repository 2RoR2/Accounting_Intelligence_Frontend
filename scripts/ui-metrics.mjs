// The UI metrics (UI-01). `npm run metrics` runs this; CI runs it after the build.
//
// It counts the style values the UI audit measured (backend docs/plan/agentic_ui_ux_design.md, section 3.1) in
// every stylesheet under src/, and fails when a guarded count rises above its ceiling. The counts may only go
// down: UI-02 and UI-03 bring them down, and each pull request that lowers one lowers its ceiling here and in
// docs/DESIGN_SYSTEM.md, section 6.2. Nobody raises one.
//
//   node scripts/ui-metrics.mjs                      the table, and exit 1 above a ceiling
//   node scripts/ui-metrics.mjs --json               the same as JSON
//   node scripts/ui-metrics.mjs --build-log <file>   also the first-load JavaScript of five routes, read from the
//                                                    route table `next build` printed into <file>
//
// How it counts (a deliberately simple reader, so its numbers differ a little from the audit's own script):
// - Comments and @font-face blocks are left out; a declaration is `property: value` ended by `;` or `}`.
// - A custom property's definition (`--x: #fff`) is a token, not a use: it counts towards `variables` only.
// - A value that is only a token (`font-size: var(--text-sm)`) is not a written-out radius, shadow, size or weight,
//   so moving a value onto a token lowers those counts instead of adding one.
// - "Distinct" compares values after lower-casing, collapsing spaces and dropping `!important`.
// - A dark selector is a selector that names the dark theme and sets at least one ordinary property. A dark block
//   that only redefines variables is the intended pattern (UI-02) and is not counted.
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The ceilings: the counts on `features` at e7238fd, 19 December 2026, lowered by UI-03 (the snap, 20 December 2026). `null` means recorded, not guarded (a count
 * that legitimately grows, such as the number of tokens, or one with its own check, such as `!important`).
 */
const CEILINGS = {
  cssFiles: null,
  cssLines: null,
  radiusValues: 34,
  shadowValues: 58,
  fontSizeValues: 89,
  fontSizesUnder12px: 16,
  fontWeightValues: 7,
  colourValues: 1418,
  colourUses: 4198,
  variablesDefined: null,
  variableUses: null,
  important: null,
  darkSelectors: 1402,
  mediaWidths: 30,
  backdropFilters: 56,
  gradients: 325,
  animations: null,
  keyframes: null,
  infiniteAnimations: 28,
  transitions: null,
  transitionAll: 0,
  durationValues: 30,
  easingValues: 7,
};

const LABELS = {
  cssFiles: "CSS files",
  cssLines: "CSS lines",
  radiusValues: "Different corner radii",
  shadowValues: "Different shadows",
  fontSizeValues: "Different font sizes",
  fontSizesUnder12px: "Font sizes under 12 px (places)",
  fontWeightValues: "Different font weights",
  colourValues: "Different colours written out",
  colourUses: "Colours written out (places)",
  variablesDefined: "Variables defined",
  variableUses: "Variable uses, var(--…)",
  important: "!important (own check: check-important.mjs)",
  darkSelectors: "Dark-theme selectors setting properties",
  mediaWidths: "Different media-query widths",
  backdropFilters: "Glass (backdrop-filter)",
  gradients: "Gradients",
  animations: "Animations",
  keyframes: "Keyframe sets",
  infiniteAnimations: "Animations that loop for ever",
  transitions: "Transitions",
  transitionAll: "transition: all",
  durationValues: "Different durations",
  easingValues: "Different easing curves",
};

/** The five routes whose first-load JavaScript is recorded (plan 6.6). */
const ROUTES = ["/", "/login", "/workspace/dashboard", "/workspace/documents/[id]", "/workspace/insights"];

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = join(ROOT, "src");

function* cssFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* cssFiles(path);
    else if (extname(entry.name) === ".css") yield path;
  }
}

const normalise = (value) => value.replace(/!\s*important/gi, "").replace(/\s+/g, " ").trim().toLowerCase();
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^()]*\)/gi;
const TIME = /(?<![\w-])(\d*\.?\d+)(ms|s)\b/gi;
const EASING = /cubic-bezier\([^()]*\)|steps\([^()]*\)|\b(?:ease-in-out|ease-in|ease-out|ease|linear|step-start|step-end)\b/gi;
const DARK = /data-theme\s*[~|^$*]?=\s*["']?dark|\.theme-dark\b|(?:^|[\s,>+~(])\.dark\b/i;
const TOKEN = /^var\(\s*--[\w-]+\s*\)$/;
const KEYFRAME_STEP =/^(from|to|\d*\.?\d+%)(\s*,\s*(from|to|\d*\.?\d+%))*$/i;

/** Rules as [selector, body], nested at-rules included. Good enough for counting; not a CSS parser. */
function rules(css) {
  const found = [];
  const stack = [];
  let start = 0;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === "{") {
      stack.push({ selector: css.slice(start, i).trim(), open: i + 1 });
      start = i + 1;
    } else if (ch === "}") {
      const rule = stack.pop();
      if (rule) found.push([rule.selector, css.slice(rule.open, i)]);
      start = i + 1;
    } else if (ch === ";" && stack.length === 0) {
      start = i + 1;
    }
  }
  return found;
}

/** The declarations of one rule body, leaving out any nested rules. */
function declarations(body) {
  let own = body;
  while (/\{[^{}]*\}/.test(own)) own = own.replace(/[^;{}]*\{[^{}]*\}/g, ";");
  const list = [];
  for (const part of own.split(";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    const property = part.slice(0, colon).trim().toLowerCase();
    if (!/^(--)?[a-z-]+$/.test(property)) continue;
    list.push([property, normalise(part.slice(colon + 1))]);
  }
  return list;
}

export function measure(files) {
  const distinct = { radius: new Set(), shadow: new Set(), fontSize: new Set(), fontWeight: new Set(), colour: new Set(), media: new Set(), duration: new Set(), easing: new Set(), variable: new Set() };
  const counts = Object.fromEntries(Object.keys(CEILINGS).map((key) => [key, 0]));
  for (const { text } of files) {
    counts.cssFiles += 1;
    counts.cssLines += text.split("\n").length;
    counts.important += text.match(/!\s*important/gi)?.length ?? 0;
    const css = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@font-face\s*\{[^}]*\}/gi, "");
    counts.variableUses += css.match(/var\(\s*--/g)?.length ?? 0;
    counts.keyframes += css.match(/@(?:-webkit-)?keyframes\b/gi)?.length ?? 0;
    for (const media of css.matchAll(/@media[^{]*/gi)) {
      for (const width of media[0].matchAll(/(?:min|max)-width\s*:\s*(\d*\.?\d+)(px|em|rem)/gi)) {
        distinct.media.add(width[2] === "px" ? `${Number(width[1])}px` : `${Number(width[1]) * 16}px`);
      }
    }
    for (const [selector, body] of rules(css)) {
      // At-rule blocks (@media, @supports, @keyframes, @theme…) hold rules, not their own declarations, except
      // @theme and similar, whose custom properties still count as tokens.
      const list = declarations(body);
      const ordinary = list.filter(([property]) => !property.startsWith("--"));
      if (ordinary.length > 0 && !selector.startsWith("@") && !KEYFRAME_STEP.test(selector)) {
        counts.darkSelectors += selector.split(",").filter((part) => DARK.test(part)).length;
      }
      for (const [property, value] of list) {
        if (property.startsWith("--")) {
          distinct.variable.add(property);
          continue;
        }
        for (const colour of value.match(COLOUR) ?? []) {
          distinct.colour.add(colour.toLowerCase().replace(/\s+/g, ""));
          counts.colourUses += 1;
        }
        counts.gradients += value.match(/(?:repeating-)?(?:linear|radial|conic)-gradient\(/g)?.length ?? 0;
        const written = !TOKEN.test(value);
        if (written && /^border(-(top|bottom)-(left|right))?-radius$|^border-(start|end)-(start|end)-radius$/.test(property)) distinct.radius.add(value);
        if (written && property === "box-shadow") distinct.shadow.add(value);
        if (property === "font-size") {
          if (written) distinct.fontSize.add(value);
          const size = value.match(/^(\d*\.?\d+)(px|rem|em)$/);
          if (size && (size[2] === "px" ? Number(size[1]) < 12 : Number(size[1]) < 0.75)) counts.fontSizesUnder12px += 1;
        }
        if (written && property === "font-weight") distinct.fontWeight.add(value);
        if ((property === "backdrop-filter" || property === "-webkit-backdrop-filter") && value !== "none") counts.backdropFilters += 1;
        if ((property === "animation" || property === "animation-name") && value !== "none") counts.animations += 1;
        if (/^animation(-iteration-count)?$/.test(property) && /\binfinite\b/.test(value)) counts.infiniteAnimations += 1;
        if (property === "transition" || property === "transition-property") {
          if (value !== "none") counts.transitions += 1;
          if (/(^|,\s*)all\b/.test(value)) counts.transitionAll += 1;
        }
        if (/^(transition|animation)(-duration)?$/.test(property)) {
          // In a shorthand the first time is the duration; a second one is the delay.
          const times = value.split(/,(?![^(]*\))/).map((layer) => layer.match(TIME)?.[0]).filter(Boolean);
          for (const time of times) {
            const [, amount, unit] = time.match(/(\d*\.?\d+)(ms|s)/i);
            const ms = unit.toLowerCase() === "s" ? Number(amount) * 1000 : Number(amount);
            if (ms > 0) distinct.duration.add(`${Math.round(ms)}ms`);
          }
        }
        if (/^(transition|animation)(-timing-function)?$/.test(property)) {
          for (const easing of value.match(EASING) ?? []) distinct.easing.add(easing.toLowerCase().replace(/\s+/g, ""));
        }
      }
    }
  }
  counts.radiusValues = distinct.radius.size;
  counts.shadowValues = distinct.shadow.size;
  counts.fontSizeValues = distinct.fontSize.size;
  counts.fontWeightValues = distinct.fontWeight.size;
  counts.colourValues = distinct.colour.size;
  counts.variablesDefined = distinct.variable.size;
  counts.mediaWidths = distinct.media.size;
  counts.durationValues = distinct.duration.size;
  counts.easingValues = distinct.easing.size;
  return counts;
}

/** First-load JavaScript per route from `next build`'s table, e.g. "├ ○ /login   3.1 kB   180 kB". */
export function firstLoad(log) {
  const sizes = {};
  for (const line of log.split(/\r?\n/)) {
    const match = line.match(/^[\s│├└┌]*[○●ƒλ◐]?\s*(\/\S*)\s+([\d.]+\s*k?B)\s+([\d.]+\s*[kM]?B)\s*$/);
    if (match) sizes[match[1]] = match[3].replace(/\s+/g, " ");
    const shared = line.match(/First Load JS shared by all\s+([\d.]+\s*[kM]?B)/);
    if (shared) sizes["(shared by all)"] = shared[1].replace(/\s+/g, " ");
  }
  return Object.fromEntries([...ROUTES, "(shared by all)"].map((route) => [route, sizes[route] ?? "not in the log"]));
}

function main(argv) {
  const files = [...cssFiles(SOURCE)].map((path) => ({ path: relative(ROOT, path).replaceAll("\\", "/"), text: readFileSync(path, "utf8") }));
  const counts = measure(files);
  const over = Object.entries(CEILINGS).filter(([key, ceiling]) => ceiling !== null && counts[key] > ceiling);
  const under = Object.entries(CEILINGS).filter(([key, ceiling]) => ceiling !== null && counts[key] < ceiling);
  const logIndex = argv.indexOf("--build-log");
  const routes = logIndex >= 0 ? firstLoad(readFileSync(argv[logIndex + 1], "utf8")) : null;

  if (argv.includes("--json")) {
    console.log(JSON.stringify({ counts, ceilings: CEILINGS, firstLoad: routes }, null, 2));
  } else {
    console.log("UI metrics (scripts/ui-metrics.mjs; the ceilings are in docs/DESIGN_SYSTEM.md, section 6.2)");
    for (const [key, value] of Object.entries(counts)) {
      const ceiling = CEILINGS[key];
      const mark = ceiling === null ? "recorded" : value > ceiling ? `ABOVE ${ceiling}` : value < ceiling ? `below ${ceiling}` : "at the ceiling";
      console.log(`  ${LABELS[key].padEnd(44)} ${String(value).padStart(6)}  ${mark}`);
    }
    if (routes) {
      console.log("First-load JavaScript, from next build (recorded, not guarded)");
      for (const [route, size] of Object.entries(routes)) console.log(`  ${route.padEnd(44)} ${size.padStart(9)}`);
    }
  }
  if (over.length > 0) {
    console.error(`UI metrics above the ceiling: ${over.map(([key, ceiling]) => `${LABELS[key]} ${counts[key]} > ${ceiling}`).join("; ")}.`);
    console.error("Use a token instead of a new written-out value (docs/DESIGN_SYSTEM.md). Ceilings are never raised.");
    process.exit(1);
  }
  if (under.length > 0) {
    console.log(`Lower these ceilings in scripts/ui-metrics.mjs and docs/DESIGN_SYSTEM.md in this pull request: ${under.map(([key]) => `${key} to ${counts[key]}`).join(", ")}.`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
