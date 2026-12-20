// UI-03: the old CSS into one cascade layer, and onto the scale (backend docs/plan/agentic_ui_ux_design.md, 6.5
// and table 7.1). Both steps are re-runnable: run them again on a branch that was cut before UI-03, instead of
// merging its stylesheets by hand. Running a step twice changes nothing the second time.
//
//   node scripts/css-scale.mjs layer            every old stylesheet under src/ into @layer legacy
//   node scripts/css-scale.mjs layer --check    exit 1 if a stylesheet is not (wholly) inside the layer
//   node scripts/css-scale.mjs snap             radii, shadows, weights, sizes, odd spacing, durations and easing
//                                               onto the tokens; decorative loops play once (section "snap" below)
//   node scripts/css-scale.mjs snap --dry --log snap.tsv   what it would change, one row per declaration
//   node scripts/css-scale.mjs snap --check     exit 1 if a stylesheet is not on the scale
//   node scripts/css-scale.mjs report           the pass bar of table 7.1, counted by scripts/ui-metrics.mjs
//
// On a branch cut before UI-03: run `layer`, then `snap`, then read `git diff`; both are idempotent.
//
// "Old stylesheet" means every .css file under src/ except src/styles/tokens.css, which is UI-02's and holds the
// tokens. A file that a branch adds later is picked up the same way.
//
// Why a layer (plan 6.5): Tailwind 4 puts its utilities in the `utilities` layer, and styles in no layer beat every
// layer. Inside one layer the old rules compete with each other exactly as before; the layer order puts them above
// Tailwind's preflight (`base`, as before) and below its `components` and `utilities`, so a Tailwind class on an
// element now wins over an old rule that styles the same property, unless that rule is marked !important (the
// priority of !important runs the other way between layers).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = join(ROOT, "src");
const TOKENS = "src/styles/tokens.css";

export const LAYER = "legacy";
/** The layer order: Tailwind's own (`properties` is the one it adds to the output), with `legacy` after `base`. */
export const ORDER = `@layer properties, theme, base, ${LAYER}, components, utilities;`;
const ORDER_NOTE = "/* UI-03: the cascade layers, in order. The old CSS is in `legacy`, below Tailwind's utilities. */";
const OPEN = `@layer ${LAYER} { /* UI-03: this file's rules sit in the legacy layer (scripts/css-scale.mjs layer) */`;
const CLOSE = `} /* end @layer ${LAYER} */`;

export function* stylesheets(dir = SOURCE) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* stylesheets(path);
    else if (extname(entry.name) === ".css" && rel(path) !== TOKENS) yield path;
  }
}

function rel(path) {
  return relative(ROOT, path).replaceAll("\\", "/");
}

/**
 * The file's top: comments, blank lines, @charset, @import and @layer statements, which CSS requires before any
 * other rule and which cannot sit inside a layer block. Returns the index where the rules start.
 */
function topEnd(css) {
  let i = 0;
  for (;;) {
    const rest = css.slice(i);
    const match = rest.match(/^(\s+|\/\*[\s\S]*?\*\/|@charset\s[^;]*;|@import\s[^;]*;|@layer\s[^{;]*;)/);
    if (!match) return i;
    i += match[0].length;
  }
}

/**
 * Where the layer block opens: after the last @charset, @import or @layer statement, or, in a file with none, after
 * its opening comment (the file's header), so a comment about the first rule stays next to that rule.
 */
function insertAt(css) {
  let i = 0;
  let after = 0;
  let first = true;
  for (;;) {
    const match = css.slice(i).match(/^(\s+|\/\*[\s\S]*?\*\/|@charset\s[^;]*;|@import\s[^;]*;|@layer\s[^{;]*;)/);
    if (!match) break;
    i += match[0].length;
    if (match[0].startsWith("@")) {
      // A comment on the same line belongs to the statement.
      const note = css.slice(i).match(/^[ \t]*\/\*[^\n]*?\*\//);
      if (note) i += note[0].length;
      after = i;
    }
    else if (first && match[0].startsWith("/*") && after === 0) after = i;
    if (!/^\s+$/.test(match[0])) first = false;
  }
  return after;
}

/** Puts one stylesheet into the layer. Returns the new text (the same text when there is nothing to do). */
export function layerText(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  // An order statement from an earlier version of this script is brought up to date.
  let css = text.replace(/\r\n/g, "\n").replace(new RegExp(`@layer [^;{]*\\b${LAYER}\\b[^;{]*;`, "g"), ORDER);
  const imports = /@import\s+["']tailwindcss["']/.test(css);

  // Take an earlier wrapper apart, keeping anything a branch added before or after it.
  const open = css.indexOf(OPEN);
  const close = css.lastIndexOf(CLOSE);
  if (open >= 0 && close > open) {
    const top = css.slice(0, insertAt(css));
    const before = css.slice(top.length, open);
    const inside = css.slice(open + OPEN.length, close);
    const after = css.slice(close + CLOSE.length);
    const kept = before.trim() ? `${before.trim()}\n` : "";
    css = `${top.replace(/\s*$/, "\n")}${kept}${inside.replace(/^\n/, "")}${after.trim() ? `\n${after.trim()}\n` : ""}`;
  }

  let top = css.slice(0, insertAt(css));
  let body = css.slice(top.length);
  body = body.replace(/^\s*\n/, "").replace(/\s+$/, "");
  if (body && !top.includes(ORDER)) {
    // Every file states the order, so it holds whichever stylesheet the browser reads first: Next.js splits the CSS
    // into several files, and a layer's place is fixed where its name first appears. The statement goes before the
    // first @import, the one place CSS allows it there, or else just before the layer block.
    const at = top.search(/@import\s/);
    const note = imports ? `${ORDER_NOTE}\n` : "";
    top = at >= 0 ? `${top.slice(0, at)}${note}${ORDER}\n${top.slice(at)}` : `${top.replace(/\s*$/, top.trim() ? "\n\n" : "")}${ORDER}\n`;
  }
  const wrapped = body ? `${top.replace(/\s*$/, "\n\n")}${OPEN}\n${body}\n${CLOSE}\n` : top;
  return wrapped.replace(/\n/g, eol);
}

/** True when every rule of the file is inside the layer. */
export function isLayered(text) {
  const css = text.replace(/\r\n/g, "\n");
  const open = css.indexOf(OPEN);
  const close = css.lastIndexOf(CLOSE);
  if (open < 0 || close < open) return css.slice(topEnd(css)).trim() === "";
  return topEnd(css) >= open && css.slice(close + CLOSE.length).trim() === "";
}

function layer(argv) {
  const check = argv.includes("--check");
  const changed = [];
  const outside = [];
  for (const path of stylesheets()) {
    const text = readFileSync(path, "utf8");
    if (check) {
      if (!isLayered(text)) outside.push(rel(path));
      continue;
    }
    const next = layerText(text);
    if (next !== text) {
      writeFileSync(path, next);
      changed.push(rel(path));
    }
  }
  if (check) {
    if (outside.length) {
      console.error(`Not inside @layer ${LAYER}: ${outside.join(", ")}. Run: node scripts/css-scale.mjs layer`);
      return 1;
    }
    console.log(`Every old stylesheet is inside @layer ${LAYER}.`);
    return 0;
  }
  console.log(changed.length ? `Layered ${changed.length} file(s):\n  ${changed.join("\n  ")}` : "Nothing to do: every file is already layered.");
  return 0;
}

// ---------------------------------------------------------------------------------------------------- snap

/**
 * The public site keeps its own register (plan 5.7: "The landing page stays expressive", and it "keeps its own
 * motion"); UI-15 splits and revisits its CSS. These files are layered but not snapped.
 */
export const NOT_SNAPPED = new Set(["src/styles/public-site.css", "src/styles/landing.css"]);

/**
 * A plain ring (`0 0 0 2px colour`, no blur) that carries meaning: a selected or active item, a marked difference,
 * the crop box's dimmed surround. It becomes an outline of the same width and colour, which draws the same pixels
 * outside the border, so the meaning stays and no shadow is written out. Other rings are decoration and go.
 */
const MEANINGFUL_RING = /is-selected|\.selected\b|\.active\b|is-active|aria-expanded="true"|aria-selected|aria-current|\.dragging\b|:checked|(^|[\s>+~,(])mark\b|\.scan-crop\b/;

/**
 * Things that float above the page: menus, dialogs and the like take the overlay shadow (plan 5.4). Matched on a
 * class name (or the dialog element), not on part of a word, and not on the items or buttons inside them.
 */
const OVERLAY = /(^|[\s>+~,(])dialog\b|\.(?![\w-]*(item|trigger|toggle|button|btn|icon|label|link)\b)[\w-]*(menu|submenu|dropdown|popover|tooltip|modal|dialog|drawer|toast|listbox|flyout|popup|notification-panel|suggestions|autocomplete|lightbox)(?![\w-])/i;

/**
 * Loops that are loading or working signs keep looping, and their own pace (plan 5.8, rule 5: "The one exception
 * is a loading or 'working' sign"). Named by their @keyframes; every other infinite loop in the app plays once.
 * An explicit list, so that keeping a new loop is a decision rather than an accident.
 */
export const LOADING_LOOPS = new Set([
  "spin", // the loading spinner (.loading-orb)
  "shimmer", // .skeleton
  "skeleton-shimmer", // the loading skeletons
  "skeleton-pulse",
  "col-pulse", // collections' skeleton
  "ins-shimmer", // insights' skeleton
  "pulse", // the dot of the processing banner and of the processing step under way (also the dashboard date line)
  "ask-bounce", // the assistant's typing dots, while it answers
  "accordAi-progress-slide", // the app loader's progress bar
  "accounting-loader-rotate", // the spinning ring of the app loader (AccountingLoader)
  // Not the mascot, even its "thinking" pose: "The mascot does not loop inside the app" (plan 5.8, and 5.6). The
  // assistant's working sign is its typing dots (ask-bounce).
]);

const px = (amount, unit) => (unit === "rem" || unit === "em" ? Number(amount) * 16 : Number(amount));
const LENGTH = /^(-?\d*\.?\d+)(px|rem|em)$/i;
const KEEPWORD = /^(inherit|initial|unset|revert|revert-layer|auto|none|normal)$/i;

/** Splits a value on spaces outside parentheses. */
function words(value) {
  const out = [];
  let depth = 0;
  let current = "";
  for (const ch of value) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (/\s/.test(ch) && depth === 0) {
      if (current) out.push(current);
      current = "";
    } else current += ch;
  }
  if (current) out.push(current);
  return out;
}

/** The subject of each selector in a list: its last compound, the element the rule styles. */
function subjects(selectorList) {
  return layers(selectorList).map((selector) => selector.split(/\s*[\s>+~]\s*(?![^(]*\))/).filter(Boolean).at(-1) ?? "");
}

/** Splits a value on commas outside parentheses. */
function layers(value) {
  return value.split(/,(?![^(]*\))/).map((part) => part.trim());
}

export function snapRadius(word) {
  if (/^(var|calc|min|max|clamp)\(/i.test(word) || KEEPWORD.test(word)) return word;
  if (/%$/.test(word)) return Number.parseFloat(word) === 0 ? "0" : "50%";
  const length = word.match(LENGTH);
  if (!length) return word;
  const size = px(length[1], length[2]);
  if (size <= 0) return "0";
  if (size <= 8) return "var(--radius-control)";
  if (size < 50) return "var(--radius-container)";
  return "var(--radius-full)";
}

const CORNERS = ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"];

function radius(property, value, important) {
  if (value.includes("/")) {
    // An elliptical corner (only in a decorative "morphing" shape): each half alone, then one value if they agree.
    const halves = value.split("/").map((half) => words(half.trim()).map(snapRadius));
    const all = [...halves[0], ...halves[1]];
    if (all.every((word) => word === all[0])) return `${property}: ${all[0]}${important}`;
    return `${property}: ${halves.map((half) => half.join(" ")).join(" / ")}${important}`;
  }
  const parts = words(value).map(snapRadius);
  if (parts.every((word) => word === parts[0])) return `${property}: ${parts[0]}${important}`;
  // Corners that differ become the four longhands, so no corner is a written-out mix of values; except under
  // !important, where four longhands would add three !important (the lint ceiling): one shorthand of tokens.
  if (property !== "border-radius" || important) return `${property}: ${parts.join(" ")}${important}`;
  const [a, b = a, c = a, d = b] = parts;
  return [a, b, c, d].map((word, index) => `${CORNERS[index]}: ${word}${important}`).join("; ");
}

/** The new declaration(s) for a box-shadow, with a note saying which rule applied; null to leave it. */
function shadow(value, important, context) {
  if (KEEPWORD.test(value) || /^var\(--[\w-]+\)$/.test(value)) return null;
  const set = (next, note) => ({ text: `box-shadow: ${next}${important}`, note });
  if (context.keyframes) return set("none", "animated decoration");
  // The first plain ring in the list, if any (a state ring often sits beside a soft drop shadow).
  const ring = layers(value).map((layer) => layer.match(/^0 0 0 (\d*\.?\d+px) (.+)$/i)).find(Boolean);
  if (context.selectors.some((selector) => subjects(selector).some((subject) => OVERLAY.test(subject)))) return set("var(--shadow-overlay)", "overlay");
  // The app draws focus as a box-shadow ring (with `outline: none`), so a focus rule never ends with no shadow:
  // a ring becomes the focus token, and a soft shadow alone is removed so the element keeps the ring of a less
  // specific focus rule, as before.
  if (context.selectors.some((selector) => /:focus/.test(selector))) {
    return ring ? set("var(--shadow-focus)", "focus ring") : { text: "", note: "focus rule without a ring: removed, the focus ring applies" };
  }
  if (ring && context.selectors.some((selector) => MEANINGFUL_RING.test(selector))) {
    return { text: `outline: ${ring[1]} solid ${ring[2]}${important}`, note: "a ring that marks a state: now an outline" };
  }
  return set("none", "card, control or decoration: no shadow");
}

export function snapWeight(value) {
  if (/^var\(/.test(value) || /^(inherit|initial|unset|revert)$/i.test(value)) return value;
  if (/^(bold|bolder)$/i.test(value)) return "var(--font-weight-semibold)";
  if (/^(normal|lighter)$/i.test(value)) return "var(--font-weight-normal)";
  const weight = Number(value);
  if (!Number.isFinite(weight)) return value;
  if (weight < 450) return "var(--font-weight-normal)";
  if (weight < 550) return "var(--font-weight-medium)";
  return "var(--font-weight-semibold)";
}

const SIZES = [
  [12, "xs"],
  [13, "sm"],
  [14, "base"],
  [16, "md"],
  [20, "lg"],
  [28, "xl"],
];

/** Font sizes: nothing under 12 px; on the scale up to 28 px, a tie going to the smaller step; display sizes stay. */
export function snapSize(value) {
  const length = value.match(/^(\d*\.?\d+)(px|rem)$/i);
  if (!length) return value;
  const size = px(length[1], length[2]);
  if (size > 28) return value;
  let best = SIZES[0];
  for (const step of SIZES) if (Math.abs(step[0] - size) < Math.abs(best[0] - size)) best = step;
  return `var(--text-${best[1]})`;
}

/** Spacing: an odd or fractional pixel value moves to the even value toward zero (Tailwind's 2 px half steps). */
export function snapSpace(word) {
  const length = word.match(/^(-?)(\d*\.?\d+)px$/i);
  if (!length) return word;
  const size = Number(length[2]);
  if (size <= 1 || (Number.isInteger(size) && size % 2 === 0)) return word;
  const even = Math.floor(size / 2) * 2;
  return `${length[1]}${even}px`;
}

const SPACE = /^(padding|margin)(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$|^(row-|column-)?gap$/;

const TIME = /(?<![\w-])(\d*\.?\d+)(ms|s)\b/i;
export function snapDuration(time) {
  const [, amount, unit] = time.match(/(\d*\.?\d+)(ms|s)/i);
  const ms = unit.toLowerCase() === "s" ? Number(amount) * 1000 : Number(amount);
  if (ms === 0) return time;
  if (ms <= 160) return "var(--duration-fast)";
  if (ms <= 250) return "var(--duration-base)";
  if (ms <= 350) return "var(--duration-slow)";
  return "var(--duration-data)";
}

export function snapEasing(word) {
  if (/^(ease-in-out|ease-in)$/i.test(word)) return "var(--ease-in-out)";
  if (/^(ease|ease-out)$/i.test(word) || /^cubic-bezier\(/i.test(word)) return "var(--ease-out)";
  return word;
}

/** The properties a `transition: all` really animated in this app: colour, fill and opacity, and movement. */
const INSTEAD_OF_ALL = "color, background-color, border-color, opacity, transform";

/**
 * One layer of a transition or animation shorthand. The first time is the duration (the second a delay, left
 * alone); easing words move onto the tokens; for an animation, `infinite` becomes 1 unless the loop is a loading sign.
 */
function motionLayer(layer, property, loop) {
  const parts = words(layer);
  // A duration that is already a token (an earlier run, or a variable such as --transition-fast) is the duration;
  // a written-out time after it is the delay and stays.
  let timed = parts.some((word) => /^var\(--(duration|transition)-[\w-]+\)$/.test(word));
  const out = parts.map((word) => {
    if (TIME.test(word) && TIME.exec(word)[0] === word) {
      if (timed) return word;
      timed = true;
      return loop === "keep" ? word : snapDuration(word);
    }
    if (property === "transition" && /^all$/i.test(word)) return null;
    if (/^infinite$/i.test(word) && loop === "once") return "1";
    return snapEasing(word);
  });
  if (property === "transition" && parts.some((word) => /^all$/i.test(word))) {
    // `transition: all 0.2s ease` becomes one layer per property, with the same timing.
    const timing = out.filter((word) => word !== null).join(" ");
    return INSTEAD_OF_ALL.split(", ").map((name) => `${name} ${timing}`.trim()).join(", ");
  }
  return out.filter((word) => word !== null).join(" ");
}

function animationName(layer, names) {
  return words(layer).find((word) => names.has(word));
}

/**
 * Every declaration of a stylesheet, with its enclosing selectors and at-rules, handed to `visit`, which returns the
 * new declaration text, "" to delete it, or null to leave it. Comments and strings are skipped; nothing else in the
 * text changes. A declaration with a comment inside it is left alone.
 */
export function rewrite(text, visit) {
  const edits = [];
  const stack = [];
  const opens = [];
  let start = 0;
  let paren = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch) j += text[j] === "\\" ? 2 : 1;
      i = j;
      continue;
    }
    if (ch === "(") paren += 1;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    if (paren > 0) continue;
    if (ch === "{") {
      stack.push(text.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, "").trim());
      opens.push(i);
      start = i + 1;
    } else if (ch === ";" || ch === "}") {
      if (stack.length > 0) {
        const segment = text.slice(start, i);
        const lead = segment.match(/^(\s|\/\*[\s\S]*?\*\/)*/)[0].length;
        const declaration = segment.slice(lead).replace(/\s+$/, "");
        const match = declaration.match(/^(-?[a-zA-Z][\w-]*)\s*:\s*([\s\S]*)$/);
        if (match && !declaration.includes("/*") && !match[1].startsWith("--")) {
          const important = match[2].match(/\s*!\s*important\s*$/i);
          const value = important ? match[2].slice(0, important.index) : match[2];
          const context = {
            selectors: stack.filter((entry) => !entry.startsWith("@")),
            keyframes: stack.some((entry) => /^@(-webkit-)?keyframes\b/i.test(entry)),
            // The whole rule the declaration sits in, so a longhand can see the rule's animation name.
            body: blockText(text, opens.at(-1)),
          };
          const next = visit(match[1].toLowerCase(), value.trim(), important ? " !important" : "", context);
          if (next === "") {
            // Delete the declaration with its semicolon, and its indent when that holds no comment.
            const from = segment.slice(0, lead).includes("/*") ? start + lead : start;
            edits.push([from, ch === ";" ? i + 1 : start + lead + declaration.length, ""]);
          } else if (next !== null && next !== declaration) edits.push([start + lead, start + lead + declaration.length, next]);
        }
      }
      if (ch === "}") {
        stack.pop();
        opens.pop();
      }
      start = i + 1;
    }
  }
  let out = text;
  for (const [from, to, next] of edits.reverse()) out = out.slice(0, from) + next + out.slice(to);
  return out;
}

/** The text between a "{" and its matching "}". */
function blockText(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

/** The names of every @keyframes set in the given texts. */
export function keyframeNames(texts) {
  const names = new Set();
  for (const text of texts) for (const match of text.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)) names.add(match[1]);
  return names;
}

/** Snaps one stylesheet. `log` receives one entry per changed declaration. */
export function snapText(text, { names = keyframeNames([text]), log = () => {}, file = "" } = {}) {
  return rewrite(text, (property, value, important, context) => {
    const before = `${property}: ${value}${important}`;
    const record = (next, kind, note = "") => {
      if (next === before) return null;
      log({ file, selector: context.selectors.at(-1) ?? "", property, before: value, after: next, kind, note });
      return next;
    };
    if (/^border(-(top|bottom)-(left|right))?-radius$/.test(property)) return record(radius(property, value, important), "radius");
    if (property === "box-shadow") {
      const result = shadow(value, important, context);
      return result ? record(result.text, "shadow", result.note) : null;
    }
    if (property === "font-weight") return record(`${property}: ${snapWeight(value)}${important}`, "weight");
    if (property === "font-size") return record(`${property}: ${snapSize(value)}${important}`, "size");
    if (SPACE.test(property)) return record(`${property}: ${words(value).map(snapSpace).join(" ")}${important}`, "space");
    if (/^(transition|animation)(-duration|-timing-function|-iteration-count)?$/.test(property) || property === "transition-property") {
      if (property === "transition-property") {
        const list = layers(value);
        return list.some((name) => /^all$/i.test(name)) ? record(`${property}: ${INSTEAD_OF_ALL}${important}`, "motion", "transition: all") : null;
      }
      // A rule whose animation is a loading sign keeps its loop and its timing, in the shorthand or the longhands.
      const ruleLoading = [...LOADING_LOOPS].some((name) => new RegExp(`(^|[\\s:,])${name}([\\s;,!]|$)`).test(context.body));
      if (property === "animation-iteration-count") {
        if (!/\binfinite\b/i.test(value) || ruleLoading) return null;
        return record(`${property}: 1${important}`, "loop", "decorative loop plays once");
      }
      const next = layers(value)
        .map((layer) => {
          const name = property === "animation" ? animationName(layer, names) : undefined;
          const loops = property === "animation" && /\binfinite\b/i.test(layer);
          const loop = loops && name && LOADING_LOOPS.has(name) ? "keep" : loops ? "once" : "snap";
          if (property === "animation-duration" && ruleLoading) return layer;
          if (property.endsWith("-duration")) return words(layer).map((word) => (TIME.test(word) ? snapDuration(word) : word)).join(" ");
          if (property.endsWith("-timing-function")) return words(layer).map(snapEasing).join(" ");
          return motionLayer(layer, property, loop);
        })
        .join(", ");
      const loopNote = /\binfinite\b/i.test(value) && !/\binfinite\b/i.test(next) ? "decorative loop plays once" : "";
      return record(`${property}: ${next}${important}`, loopNote ? "loop" : "motion", loopNote);
    }
    return null;
  });
}

/** The stylesheets the snap applies to, with their text. */
function snapped() {
  return [...stylesheets()].map((path) => ({ path, file: rel(path), text: readFileSync(path, "utf8") }));
}

function snap(argv) {
  const check = argv.includes("--check");
  const dry = argv.includes("--dry") || check;
  const logAt = argv.indexOf("--log");
  const files = snapped();
  const names = keyframeNames(files.map((entry) => entry.text));
  const log = [];
  const changed = [];
  for (const { path, file, text } of files) {
    if (NOT_SNAPPED.has(file)) continue;
    const next = snapText(text, { names, file, log: (entry) => log.push(entry) });
    if (next === text) continue;
    changed.push(file);
    if (!dry) writeFileSync(path, next);
  }
  if (logAt >= 0 && argv[logAt + 1]) {
    const flat = (value) => String(value ?? "").replace(/\s+/g, " ");
    const rows = log.map((entry) => [entry.kind, entry.file, flat(entry.selector), entry.property, flat(entry.before), flat(entry.after), entry.note].join("\t"));
    writeFileSync(argv[logAt + 1], `kind\tfile\tselector\tproperty\tbefore\tafter\tnote\n${rows.join("\n")}\n`);
  }
  const kinds = {};
  for (const entry of log) kinds[entry.kind] = (kinds[entry.kind] ?? 0) + 1;
  if (check) {
    if (changed.length) {
      console.error(`Not on the scale: ${changed.join(", ")} (${JSON.stringify(kinds)}). Run: node scripts/css-scale.mjs snap`);
      return 1;
    }
    console.log("Every old stylesheet is on the scale.");
    return 0;
  }
  if (!changed.length) {
    console.log("Nothing to do: every file is already on the scale.");
    return 0;
  }
  console.log(`${dry ? "Would snap" : "Snapped"} ${log.length} declaration(s) in ${changed.length} file(s): ${JSON.stringify(kinds)}`);
  return 0;
}

/**
 * The pass bar of table 7.1, for the snapped files and for all of src/ (the public site keeps its own values):
 * written-out radii, shadows and durations, `transition: all`, texts under 12 px and loops that never end.
 */
async function report() {
  const { measure } = await import("./ui-metrics.mjs");
  const files = snapped();
  const keys = ["radiusValues", "shadowValues", "durationValues", "transitionAll", "fontSizesUnder12px", "infiniteAnimations", "fontWeightValues"];
  for (const [label, set] of [
    ["snapped files", files.filter((entry) => !NOT_SNAPPED.has(entry.file))],
    ["all of src (with the public site)", files],
  ]) {
    const counts = measure(set);
    console.log(`${label}: ${keys.map((key) => `${key} ${counts[key]}`).join(", ")}`);
  }
  return 0;
}

const COMMANDS = { layer, snap, report };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...rest] = process.argv.slice(2);
  if (!COMMANDS[command]) {
    console.error(`Usage: node scripts/css-scale.mjs <${Object.keys(COMMANDS).join("|")}> [--check] [--dry] [--log file.tsv]`);
    process.exit(2);
  }
  Promise.resolve(COMMANDS[command](rest)).then((code) => process.exit(code));
}
