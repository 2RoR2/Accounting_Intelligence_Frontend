// UI-03: scripts/css-scale.mjs, which puts the old stylesheets in one cascade layer below Tailwind's utilities.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import {
  LOADING_LOOPS,
  NOT_SNAPPED,
  ORDER,
  isLayered,
  keyframeNames,
  layerText,
  snapDuration,
  snapEasing,
  snapRadius,
  snapSize,
  snapSpace,
  snapText,
  snapWeight,
  stylesheets,
  // @ts-expect-error plain JavaScript module without types
} from "../scripts/css-scale.mjs";

const OPEN = "@layer legacy {";

test("every old stylesheet sits in the legacy layer and states the layer order", () => {
  const files = [...stylesheets()];
  assert.ok(files.length >= 26, `found ${files.length} stylesheets`);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    assert.ok(isLayered(text), `${relative(process.cwd(), file)} is not inside @layer legacy`);
    assert.ok(text.includes(ORDER), `${relative(process.cwd(), file)} does not state the layer order`);
  }
});

test("tokens.css stays out of the layer", () => {
  const files = [...stylesheets()].map((file) => file.replaceAll("\\", "/"));
  assert.ok(!files.some((file) => file.endsWith("/tokens.css")));
});

test("legacy sits after Tailwind's base and before its components and utilities", () => {
  const names = ORDER.replace(/^@layer\s+|;$/g, "").split(/\s*,\s*/);
  assert.deepEqual(names, ["properties", "theme", "base", "legacy", "components", "utilities"]);
});

test("layering a plain file wraps its rules and keeps its header and imports on top", () => {
  const out = layerText('/* header */\n@import "./other.css";\n\n.a { color: red; }\n');
  assert.ok(out.startsWith("/* header */\n"));
  assert.ok(out.indexOf(ORDER) < out.indexOf("@import"), "the order must come before the first @import");
  assert.ok(out.indexOf("@import") < out.indexOf(OPEN), "an @import must stay outside the layer block");
  assert.match(out, /@layer legacy \{[^]*\.a \{ color: red; \}[^]*\} \/\* end @layer legacy \*\//);
  assert.ok(isLayered(out));
});

test("layering is idempotent", () => {
  const once = layerText(".a { color: red; }\n.b { color: blue; }\n");
  assert.equal(layerText(once), once);
});

test("rules a branch appended after the layer block are moved inside it", () => {
  const once = layerText(".a { color: red; }\n");
  const appended = `${once}\n.legal-link { color: blue; }\n`;
  assert.ok(!isLayered(appended), "an appended rule outside the block is caught");
  const again = layerText(appended);
  assert.ok(isLayered(again));
  assert.equal(again.split(OPEN).length, 2, "one layer block, not two");
  assert.ok(again.indexOf(".legal-link") < again.lastIndexOf("} /* end @layer legacy */"));
});

test("Windows line endings are kept", () => {
  const out = layerText(".a { color: red; }\r\n.b { color: blue; }\r\n");
  assert.ok(!/[^\r]\n/.test(out), "every newline is CRLF");
});

// ------------------------------------------------------------------------------------------------ the snap

const snap = (css: string) => snapText(css, { names: keyframeNames([css]) });

test("every old stylesheet of the app is on the scale (snap --check), and the public site is left as it was", () => {
  const files = [...stylesheets()].map((path) => ({ file: relative(process.cwd(), path).replaceAll("\\", "/"), text: readFileSync(path, "utf8") }));
  const names = keyframeNames(files.map((entry) => entry.text));
  for (const { file, text } of files) {
    if (NOT_SNAPPED.has(file)) continue;
    assert.equal(snapText(text, { names }), text, `${file} is not on the scale: node scripts/css-scale.mjs snap`);
  }
  assert.deepEqual([...NOT_SNAPPED].sort(), ["src/styles/landing.css", "src/styles/public-site.css"]);
});

test("radii: up to 8 px a control, under 50 px a container, then a pill; percentages are a circle or square", () => {
  assert.equal(snapRadius("4px"), "var(--radius-control)");
  assert.equal(snapRadius("8px"), "var(--radius-control)");
  assert.equal(snapRadius("9px"), "var(--radius-container)");
  assert.equal(snapRadius("24px"), "var(--radius-container)");
  assert.equal(snapRadius("999px"), "var(--radius-full)");
  assert.equal(snapRadius("40%"), "50%");
  assert.equal(snapRadius("0"), "0");
  assert.equal(snapRadius("inherit"), "inherit");
  assert.match(snap(".a { border-radius: 14px 0 0 14px; }"), /border-top-left-radius: var\(--radius-container\); border-top-right-radius: 0;/);
  assert.match(snap(".a { border-radius: 4px 4px 4px 4px; }"), /\.a \{ border-radius: var\(--radius-control\); \}/);
});

test("weights, sizes, spacing and times land on the tokens", () => {
  assert.equal(snapWeight("700"), "var(--font-weight-semibold)");
  assert.equal(snapWeight("650"), "var(--font-weight-semibold)");
  assert.equal(snapWeight("500"), "var(--font-weight-medium)");
  assert.equal(snapWeight("400"), "var(--font-weight-normal)");
  assert.equal(snapWeight("bold"), "var(--font-weight-semibold)");
  assert.equal(snapSize("10px"), "var(--text-xs)", "nothing under 12 px");
  assert.equal(snapSize("12.5px"), "var(--text-xs)", "a tie goes to the smaller step");
  assert.equal(snapSize("15px"), "var(--text-base)");
  assert.equal(snapSize("17px"), "var(--text-md)");
  assert.equal(snapSize("26px"), "var(--text-xl)");
  assert.equal(snapSize("32px"), "32px", "display sizes above the scale stay");
  assert.equal(snapSize("clamp(28px, 3vw, 40px)"), "clamp(28px, 3vw, 40px)");
  assert.equal(snapSpace("3px"), "2px");
  assert.equal(snapSpace("7px"), "6px");
  assert.equal(snapSpace("-5px"), "-4px");
  assert.equal(snapSpace("1px"), "1px", "a hairline stays");
  assert.equal(snapSpace("8px"), "8px");
  assert.equal(snapSpace("auto"), "auto");
  assert.equal(snapDuration("0.15s"), "var(--duration-fast)");
  assert.equal(snapDuration("200ms"), "var(--duration-base)");
  assert.equal(snapDuration("0.3s"), "var(--duration-slow)");
  assert.equal(snapDuration("1s"), "var(--duration-data)", "nothing over 400 ms (plan 5.8, rule 5)");
  assert.equal(snapEasing("ease"), "var(--ease-out)");
  assert.equal(snapEasing("ease-in-out"), "var(--ease-in-out)");
  assert.equal(snapEasing("linear"), "linear");
});

test("shadows: none on cards, the overlay token on what floats, the focus token on a focus ring", () => {
  assert.match(snap(".card { box-shadow: 0 4px 12px rgba(0,0,0,.1); }"), /\.card \{ box-shadow: none; \}/);
  assert.match(snap(".profile-menu { box-shadow: 0 12px 30px rgba(0,0,0,.2); }"), /box-shadow: var\(--shadow-overlay\)/);
  assert.match(snap(".app-shell .new-document-menu-popover { box-shadow: 0 2px 4px #000; }"), /var\(--shadow-overlay\)/);
  assert.match(snap(".profile-menu-item { box-shadow: 0 2px 4px #000; }"), /box-shadow: none/, "an item inside a menu is not the menu");
  assert.match(snap("input:focus { box-shadow: 0 0 0 3px rgba(2,47,162,.15); }"), /box-shadow: var\(--shadow-focus\)/);
  assert.match(snap("@keyframes glow { to { box-shadow: 0 0 20px red; } }"), /to \{ box-shadow: none; \}/);
});

test("a focus rule never loses its ring: a soft shadow there is removed, so the less specific ring applies", () => {
  const out = snap(".btn:hover, .btn:focus-visible {\n  color: red;\n  box-shadow: 0 6px 16px rgba(0,0,0,.16);\n}");
  assert.equal(out, ".btn:hover, .btn:focus-visible {\n  color: red;\n}");
});

test("a ring that marks a state becomes an outline of the same width and colour", () => {
  assert.match(snap(".report-card.active { box-shadow: 0 0 0 2px rgba(20,121,232,.12); }"), /\{ outline: 2px solid rgba\(20,121,232,\.12\); \}/);
  assert.match(snap(".b.is-selected { box-shadow: 0 0 0 3px #fc0, 0 4px 8px #0002 !important; }"), /\{ outline: 3px solid #fc0 !important; \}/);
  assert.match(snap(".status-chip span { box-shadow: 0 0 0 2px rgba(2,47,162,.2); }"), /box-shadow: none/, "a decorative halo goes");
});

test("motion: tokens for times and curves, no transition: all, delays kept", () => {
  assert.match(snap(".a { transition: all 0.2s ease; }"), /transition: color var\(--duration-base\) var\(--ease-out\), background-color var\(--duration-base\) var\(--ease-out\), border-color [^;]+, opacity [^;]+, transform var\(--duration-base\) var\(--ease-out\);/);
  assert.match(snap(".a { transition-property: all; }"), /transition-property: color, background-color, border-color, opacity, transform;/);
  assert.match(snap(".a { animation: rise 0.18s ease 0.5s both; } @keyframes rise { to { opacity: 1; } }"), /animation: rise var\(--duration-base\) var\(--ease-out\) 0\.5s both;/);
});

test("decorative loops play once; a loading or working sign keeps its loop and its pace", () => {
  const frames = "@keyframes float { to { transform: translateY(4px); } } @keyframes spin { to { transform: rotate(1turn); } }";
  assert.match(snap(`.orb { animation: float 4s ease-in-out infinite; } ${frames}`), /animation: float var\(--duration-data\) var\(--ease-in-out\) 1;/);
  assert.match(snap(`.loading-orb { animation: spin 0.8s linear infinite; } ${frames}`), /animation: spin 0\.8s linear infinite;/);
  assert.match(snap(`.x { animation-name: spin; animation-iteration-count: infinite; } ${frames}`), /animation-iteration-count: infinite;/, "longhands see the rule's animation name");
  assert.match(snap(`.y { animation-name: float; animation-iteration-count: infinite; } ${frames}`), /animation-iteration-count: 1;/);
  for (const name of ["spin", "skeleton-shimmer", "ask-bounce"]) assert.ok(LOADING_LOOPS.has(name), name);
  assert.ok(![...LOADING_LOOPS].some((name) => name.startsWith("m-")), "the mascot does not loop inside the app");
});

test("the snap is idempotent and adds no !important", () => {
  const css = ".a { border-radius: 0 22px 22px 0 !important; box-shadow: 0 1px 2px #000 !important; font-weight: 700 !important; transition: all .3s ease; }";
  const once = snap(css);
  assert.equal(snap(once), once);
  const count = (text: string) => text.match(/!important/g)?.length ?? 0;
  assert.equal(count(once), count(css));
  assert.match(once, /border-radius: 0 var\(--radius-container\) var\(--radius-container\) 0 !important/);
});

test("comments, strings and custom properties are left alone", () => {
  const css = '.a { --gap: 3px; content: "font-size: 9px"; /* padding: 3px */ padding: 3px 5px; }';
  assert.equal(snap(css), '.a { --gap: 3px; content: "font-size: 9px"; /* padding: 3px */ padding: 2px 4px; }');
});
