// UI-01: the counting rules of scripts/ui-metrics.mjs and the gate of scripts/check-audit.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain JavaScript module without types
import { measure, firstLoad } from "../scripts/ui-metrics.mjs";
// @ts-expect-error plain JavaScript module without types
import { advisories, check } from "../scripts/check-audit.mjs";

const css = (text: string) => measure([{ path: "x.css", text }]);

test("a token's definition is not a written-out value, and a new token never raises a ceiling", () => {
  const counts = css(":root { --ui-text: #172337; --radius-control: 6px; } [data-theme=\"dark\"] { --ui-text: #e8edf5; }");
  assert.equal(counts.colourValues, 0);
  assert.equal(counts.colourUses, 0);
  assert.equal(counts.darkSelectors, 0);
  assert.equal(counts.variablesDefined, 2);
});

test("a value that is only a token is not a written-out radius, shadow, size or weight", () => {
  const counts = css(".a { border-radius: var(--radius-control); box-shadow: var(--shadow-overlay); font-size: var(--text-sm); font-weight: var(--font-weight-medium); } .b { font-size: calc(var(--text-sm) * 2); }");
  assert.equal(counts.radiusValues, 0);
  assert.equal(counts.shadowValues, 0);
  assert.equal(counts.fontWeightValues, 0);
  assert.equal(counts.fontSizeValues, 1, "a value built from a token is still a value of its own");
});

test("written-out values are counted once each, uses every time", () => {
  const counts = css(".a { color: #FFF; border-radius: 6px; } .b { color: #fff; border-radius: 10px !important; } .c { border-radius: 6px }");
  assert.equal(counts.colourValues, 1);
  assert.equal(counts.colourUses, 2);
  assert.equal(counts.radiusValues, 2);
});

test("a dark selector counts only when it sets an ordinary property", () => {
  const counts = css("html[data-theme='dark'] .card, .theme-dark .row { background: #000; } [data-theme=dark] { --x: 1px; }");
  assert.equal(counts.darkSelectors, 2);
});

test("small type, loops, transition: all, durations and curves", () => {
  const counts = css(`
    .a { font-size: 11px; transition: all 0.2s ease-out; }
    .b { font-size: 0.7rem; animation: spin 1s linear infinite; }
    .c { font-size: 12px; transition: opacity 200ms cubic-bezier(0.2, 0, 0, 1) 50ms; }
    @media (max-width: 760px) { .d { font-size: 13px; } }
    @font-face { font-family: X; font-weight: 100 900; }`);
  assert.equal(counts.fontSizesUnder12px, 2);
  assert.equal(counts.infiniteAnimations, 1);
  assert.equal(counts.transitionAll, 1);
  assert.equal(counts.durationValues, 2, "200ms twice is one value, and the 50ms delay is not a duration");
  assert.equal(counts.easingValues, 3);
  assert.equal(counts.mediaWidths, 1);
  assert.equal(counts.fontWeightValues, 0, "an @font-face descriptor is not a font weight in use");
});

test("first-load sizes are read from next build's route table", () => {
  const log = [
    "Route (app)                                 Size  First Load JS",
    "┌ ○ /                                      728 B         154 kB",
    "├ ○ /login                                 352 B         410 kB",
    "├ ƒ /workspace/documents/[id]              352 B         410 kB",
    "+ First Load JS shared by all             103 kB",
  ].join("\n");
  const sizes = firstLoad(log);
  assert.equal(sizes["/"], "154 kB");
  assert.equal(sizes["/workspace/documents/[id]"], "410 kB");
  assert.equal(sizes["(shared by all)"], "103 kB");
  assert.equal(sizes["/workspace/insights"], "not in the log");
});

const report = {
  vulnerabilities: {
    next: { via: [{ url: "https://github.com/advisories/GHSA-aaaa-bbbb-cccc", name: "next", severity: "critical", title: "x" }] },
    "@next/env": { via: ["next"] },
  },
};

test("the audit fails on a new advisory and on an expired one, and lists the fixed", () => {
  const found = advisories(report);
  assert.deepEqual(found.map((advisory: { id: string }) => advisory.id), ["GHSA-aaaa-bbbb-cccc"]);
  assert.match(check(found, [], "2026-12-19").problems[0], /^NEW critical GHSA-aaaa-bbbb-cccc/);
  assert.deepEqual(check(found, [["GHSA-aaaa-bbbb-cccc", "next", "critical", "2027-01-02"]], "2026-12-19").problems, []);
  assert.match(check(found, [["GHSA-aaaa-bbbb-cccc", "next", "critical", "2027-01-02"]], "2027-01-03").problems[0], /^ADVISORY_EXPIRED/);
  const far = check([], [["GHSA-dddd-eeee-ffff", "semver", "moderate", "2027-06-01"]], "2026-12-19");
  assert.match(far.problems[0], /^ADVISORY_EXPIRY_INVALID/);
  assert.equal(far.fixed[0].id, "GHSA-dddd-eeee-ffff");
});
