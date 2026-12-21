/**
 * UI-06: the CSS split between the public site and the app. Before UI-06, src/app/layout.tsx imported all fifteen
 * stylesheets for every page. Now public-site.css (every rule scoped under .ps) is imported by the (public) route
 * group's layout only, so the signed-in app does not load it; the root keeps the other fourteen in their old order,
 * because rules of equal weight are decided by order. landing.css stays in the root: the app uses some of its rules.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const sheets = (source: string) => [...source.matchAll(/^import "@\/styles\/([\w-]+)\.css";/gm)].map((match) => match[1]);

/** src/app/layout.tsx on features at 8075ce6, in order. */
const BEFORE = ["common", "landing", "dashboard", "theme", "dashboard-home", "dashboard-layout", "latest-template", "trace",
  "dark-surfaces", "assistant", "figures", "mascot", "navigation", "public-site", "finance"];
const PUBLIC_ONLY = ["public-site"];

test("the root layout keeps every other stylesheet, in the old order, without the public site's own", () => {
  assert.deepEqual(sheets(read("src/app/layout.tsx")), BEFORE.filter((name) => !PUBLIC_ONLY.includes(name)));
});

test("only the (public) layout loads the public site's own stylesheet", () => {
  assert.deepEqual(sheets(read("src/app/(public)/layout.tsx")), PUBLIC_ONLY);
  for (const group of ["(users)", "(localadmin)", "(superadmin)"]) {
    for (const file of ["layout.tsx", ...["workspace", "company", "admin"].map((area) => `${area}/layout.tsx`)]) {
      let source = "";
      try { source = read(`src/app/${group}/${file}`); } catch { continue; }
      for (const name of PUBLIC_ONLY) assert.ok(!source.includes(`${name}.css`), `${group}/${file} loads ${name}.css`);
    }
  }
});

test("the landing page sits in the (public) group, so it gets the public site's stylesheet; its address is still /", () => {
  assert.match(read("src/app/(public)/page.tsx"), /OpeningLoader/);
});
