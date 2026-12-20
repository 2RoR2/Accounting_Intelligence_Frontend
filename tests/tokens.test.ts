// UI-02's pass bar: contrast computed from src/styles/tokens.css, in both themes.
// Every text colour on every surface at 4.5:1 or more (WCAG 2.2 1.4.3); every chart colour at 3:1 or more against
// the surfaces (1.4.11). The light values are the @theme block; the dark values override them under data-theme.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const common = readFileSync(new URL("../src/styles/common.css", import.meta.url), "utf8");
const finance = readFileSync(new URL("../src/styles/finance.css", import.meta.url), "utf8");

function block(selector: string): Map<string, string> {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `${selector} is in tokens.css`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("\n}", start));
  const out = new Map<string, string>();
  for (const [, name, value] of body.matchAll(/(--[\w*-]+)\s*:\s*([^;]+);/g)) out.set(name, value.trim());
  return out;
}

const light = block("@theme static");
const dark = new Map([...light, ...block('html[data-theme="dark"]')]);

function resolve(theme: Map<string, string>, name: string): string {
  let value = theme.get(name);
  for (let depth = 0; value && depth < 10; depth += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    if (!ref) break;
    value = theme.get(ref[1]);
  }
  assert.ok(value, `${name} resolves to a value`);
  return value;
}

function luminance(hex: string): number {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `${hex} is a six-digit hex colour`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const SURFACES = ["--color-page", "--color-surface", "--color-surface-inset", "--color-surface-raised"];
const TEXT = ["--color-ink", "--color-ink-muted", "--color-ink-faint", "--color-brand", "--color-info",
  "--color-success", "--color-clay", "--color-ai", "--color-warn", "--color-danger", "--color-neutral"];
const STATUS = ["success", "clay", "ai", "warn", "danger", "neutral"];
const CHARTS = [1, 2, 3, 4, 5].map((n) => `--color-chart-${n}`);
const THEMES = [["light", light], ["dark", dark]] as const;

test("every text colour reads at 4.5:1 or more on every surface, in both themes", () => {
  for (const [label, theme] of THEMES) {
    for (const text of TEXT) for (const surface of SURFACES) {
      const ratio = contrast(resolve(theme, text), resolve(theme, surface));
      assert.ok(ratio >= 4.5, `${label}: ${text} on ${surface} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("each status colour reads at 4.5:1 or more on its own tint, and a label on the brand colour too", () => {
  for (const [label, theme] of THEMES) {
    for (const status of STATUS) {
      const ratio = contrast(resolve(theme, `--color-${status}`), resolve(theme, `--color-${status}-bg`));
      assert.ok(ratio >= 4.5, `${label}: ${status} on its tint is ${ratio.toFixed(2)}:1`);
    }
    const onBrand = contrast(resolve(theme, "--color-on-brand"), resolve(theme, "--color-brand"));
    assert.ok(onBrand >= 4.5, `${label}: a label on the brand colour is ${onBrand.toFixed(2)}:1`);
  }
});

test("the five chart colours reach 3:1 or more against every surface, in both themes", () => {
  for (const [label, theme] of THEMES) {
    for (const chart of CHARTS) for (const surface of SURFACES) {
      const ratio = contrast(resolve(theme, chart), resolve(theme, surface));
      assert.ok(ratio >= 3, `${label}: ${chart} on ${surface} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("the scale is the plan's: six sizes from 12 px, three weights, two radii and the motion tokens", () => {
  const sizes = [...light].filter(([name]) => /^--text-[a-z0-9]+$/.test(name)).map(([, value]) => value);
  assert.deepEqual(sizes, ["12px", "13px", "14px", "16px", "20px", "28px"]);
  const weights = [...light].filter(([name]) => /^--font-weight-[a-z]+$/.test(name)).map(([, value]) => value);
  assert.deepEqual(weights, ["400", "500", "600"]);
  assert.equal(light.get("--radius-control"), "6px");
  assert.equal(light.get("--radius-container"), "10px");
  assert.equal(light.get("--duration-fast"), "120ms");
  assert.equal(light.get("--duration-base"), "200ms");
  assert.equal(light.get("--duration-slow"), "300ms");
  assert.equal(light.get("--duration-data"), "400ms");
  assert.equal(light.get("--ease-out"), "cubic-bezier(0.2, 0, 0, 1)");
  assert.equal(light.get("--ease-in-out"), "cubic-bezier(0.4, 0, 0.2, 1)");
  for (const reset of ["--color-*", "--font-*", "--text-*", "--font-weight-*", "--radius-*", "--shadow-*", "--ease-*"]) {
    assert.equal(light.get(reset), "initial", `${reset} replaces Tailwind's default scale`);
  }
});

test("the tokens load with Tailwind, the typeface is served from the repository, and the old names point at them", () => {
  // UI-03 states the cascade-layer order (with its comment) before the imports; nothing else may come first.
  assert.match(common, /^(\/\*[^*]*\*\/\r?\n)?@layer [\w, -]+;\r?\n@import "tailwindcss";\r?\n@import "\.\/tokens\.css";/);
  assert.match(layout, /localFont\(\{\s*src: "\.\/fonts\/geist-latin\.woff2"/);
  assert.match(layout, /<html lang="en" className=\{geist\.variable\}/);
  assert.match(light.get("--font-sans") ?? "", /^var\(--font-geist\),/);
  assert.match(common, /--ui-text: var\(--color-ink\);/);
  assert.match(finance, /--fin-success: var\(--color-success\);/);
  assert.doesNotMatch(finance, /\.app-shell\.theme-dark \{\s*--fin-/, "finance.css has no second palette for dark");
});
