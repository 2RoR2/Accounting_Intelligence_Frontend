// The JavaScript each route downloads, in gzipped bytes, from a finished `next build` (UI-17).
//
//   node scripts/route-size.mjs .next                       every route: first load, on demand
//   node scripts/route-size.mjs .next-before .next-after    the difference, and exit 1 above a limit
//
// `next build` prints a first-load figure too, but rounds it to 1 kB and leaves out code loaded on demand
// (`next/dynamic`), so a chart library behind a skeleton would look free. This reads the build's own manifests:
// - first load: the files app-build-manifest.json lists for the page and the layouts around it;
// - on demand: react-loadable-manifest.json lists every import() of the app with its files. A route can ask for one when
//   a script of its first load, or of something it can ask for, names that import's module. Counted: every import the
//   route can ask for, less the first load, not what one visit does ask for.
//
// Limits (plan 7.1, UI-17): a route that loads the chart library may grow by 130 KB in total; any other by 1 KB.
// 1 KB is 1,024 bytes.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const KB = 1024;
export const CHART_LIMIT = 130 * KB;
export const OTHER_LIMIT = 1 * KB;
/** A class name Recharts writes into its drawings: text that survives minifying. */
const CHART_MARK = "recharts-responsive-container";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

export function readBuild(dir) {
  const manifest = join(dir, "app-build-manifest.json");
  if (!existsSync(manifest)) throw new Error(`${dir} is not a finished build: no app-build-manifest.json`);
  const pages = readJson(manifest).pages;
  const cache = new Map();
  const file = (name) => {
    if (!cache.has(name)) {
      const bytes = readFileSync(join(dir, name));
      cache.set(name, { size: gzipSync(bytes, { level: 9 }).length, chart: bytes.includes(CHART_MARK), text: bytes.toString("utf8") });
    }
    return cache.get(name);
  };
  const imports = Object.values(readJson(join(dir, "react-loadable-manifest.json")));
  // The minified call is Promise.all([...]).then(n.bind(n,87332)): the id is the imported module's.
  const asksFor = (name, id) => new RegExp(`\\.bind\\(\\w+,\\s*${id}\\b`).test(file(name).text);
  const scripts = (names) => (names ?? []).filter((name) => name.endsWith(".js"));
  const total = (names) => names.reduce((sum, name) => sum + file(name).size, 0);

  const routes = {};
  for (const page of Object.keys(pages).filter((key) => key.endsWith("/page"))) {
    const first = new Set(scripts(pages[page]));
    // The layouts, from the page's folder up to the root.
    for (let folder = dirname(page); ; folder = dirname(folder)) {
      for (const name of scripts(pages[`${folder === "/" ? "" : folder}/layout`])) first.add(name);
      if (folder === "/") break;
    }
    const lazy = new Set();
    const waiting = new Set(imports);
    for (let found = true; found; ) {
      found = false;
      for (const entry of waiting) {
        if (![...first, ...lazy].some((name) => asksFor(name, entry.id))) continue;
        waiting.delete(entry);
        found = true;
        for (const name of scripts(entry.files)) if (!first.has(name)) lazy.add(name);
      }
    }
    const route = page.replace(/\/\([^/]+\)/g, "").replace(/\/page$/, "") || "/";
    routes[route] = {
      first: total([...first]),
      onDemand: total([...lazy]),
      chart: [...first, ...lazy].some((name) => file(name).chart),
      chartInFirstLoad: [...first].some((name) => file(name).chart),
    };
  }
  return routes;
}

/** Every route in both builds with its growth and limit. A route in only one build is listed without a limit. */
export function compare(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().map((route) => {
    const a = before[route];
    const b = after[route];
    if (!a || !b) return { route, only: a ? "before" : "after", over: false };
    const grown = b.first + b.onDemand - a.first - a.onDemand;
    const limit = b.chart ? CHART_LIMIT : OTHER_LIMIT;
    // The library in the first load is over the limit whatever its size: it must load on demand.
    const over = grown > limit || b.chartInFirstLoad;
    return { route, chart: b.chart, first: b.first - a.first, onDemand: b.onDemand - a.onDemand, grown, limit, over };
  });
}

function main(args) {
  if (args.length < 1 || args.length > 2) {
    console.error("Usage: node scripts/route-size.mjs <build> [<build after>]");
    return 2;
  }
  const builds = args.map(readBuild);
  if (builds.length === 1) {
    console.log("first load   on demand   route (gzipped bytes; * loads the chart library)");
    for (const [route, size] of Object.entries(builds[0]).sort()) {
      console.log(`${String(size.first).padStart(10)}  ${String(size.onDemand).padStart(10)}   ${route}${size.chart ? " *" : ""}`);
    }
    return 0;
  }
  const rows = compare(builds[0], builds[1]);
  console.log("first load   on demand       grown       limit   route (gzipped bytes; * loads the chart library)");
  for (const row of rows) {
    if (row.only) console.log(`${"".padStart(46)}   ${row.route} (only in the build ${row.only})`);
    else {
      const numbers = [row.first, row.onDemand, row.grown, row.limit].map((n) => String(n).padStart(10)).join("  ");
      console.log(`${numbers}   ${row.route}${row.chart ? " *" : ""}${row.over ? "  OVER" : ""}`);
    }
  }
  const over = rows.filter((row) => row.over);
  const charts = rows.filter((row) => row.chart);
  const others = rows.filter((row) => !row.chart && !row.only);
  const most = (list) => (list.length ? Math.max(...list.map((row) => row.grown)) : 0);
  console.log(`\n${charts.length} chart routes, most ${most(charts)} of ${CHART_LIMIT}. ${others.length} other routes, most ${most(others)} of ${OTHER_LIMIT}. ${over.length} over.`);
  return over.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
