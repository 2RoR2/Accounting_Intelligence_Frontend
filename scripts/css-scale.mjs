// UI-03: the old CSS into one cascade layer, and onto the scale (backend docs/plan/agentic_ui_ux_design.md, 6.5
// and table 7.1). Both steps are re-runnable: run them again on a branch that was cut before UI-03, instead of
// merging its stylesheets by hand. Running a step twice changes nothing the second time.
//
//   node scripts/css-scale.mjs layer            every old stylesheet under src/ into @layer legacy
//   node scripts/css-scale.mjs layer --check    exit 1 if a stylesheet is not (wholly) inside the layer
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

const COMMANDS = { layer };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...rest] = process.argv.slice(2);
  if (!COMMANDS[command]) {
    console.error(`Usage: node scripts/css-scale.mjs <${Object.keys(COMMANDS).join("|")}> [--check]`);
    process.exit(2);
  }
  process.exit(COMMANDS[command](rest));
}
