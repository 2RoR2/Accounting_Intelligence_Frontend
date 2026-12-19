// UI-03: scripts/css-scale.mjs, which puts the old stylesheets in one cascade layer below Tailwind's utilities.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
// @ts-expect-error plain JavaScript module without types
import { ORDER, isLayered, layerText, stylesheets } from "../scripts/css-scale.mjs";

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
