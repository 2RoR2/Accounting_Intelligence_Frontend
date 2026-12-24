// The !important ceiling (DOC-02). `npm run lint` runs this after ESLint.
//
// It counts every `!important` in the stylesheets and source files under src/ and fails when the total rises above
// the ceiling. An old rule marked !important beats every new class, so the count may only go down
// (docs/DESIGN_SYSTEM.md, "The !important ceiling").
//
// When a change removes some, lower CEILING to the new total in the same pull request, here and in
// docs/DESIGN_SYSTEM.md. Never raise it.
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** The count on `features` at d2c4c47, 18 December 2026: 1,768 in the CSS files and 3 in one inline style string. */
const CEILING = 1740;

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = join(ROOT, "src");
const EXTENSIONS = new Set([".css", ".scss", ".js", ".jsx", ".mjs", ".ts", ".tsx"]);
// CSS keywords are case-insensitive and allow space after the "!".
const IMPORTANT = /!\s*important/gi;

function* sourceFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (EXTENSIONS.has(extname(entry.name))) yield path;
  }
}

const counts = [];
for (const path of sourceFiles(SOURCE)) {
  const found = readFileSync(path, "utf8").match(IMPORTANT)?.length ?? 0;
  if (found > 0) counts.push([relative(ROOT, path).replaceAll("\\", "/"), found]);
}
const total = counts.reduce((sum, [, found]) => sum + found, 0);

if (total > CEILING) {
  console.error(`!important ceiling: ${total} found under src/, above the ceiling of ${CEILING} (+${total - CEILING}).`);
  console.error("Remove the new !important instead of adding one (docs/DESIGN_SYSTEM.md). Count per file:");
  for (const [path, found] of counts.sort((a, b) => b[1] - a[1])) console.error(`  ${String(found).padStart(5)}  ${path}`);
  console.error("To see the lines you added: git diff origin/features -- src");
  process.exit(1);
}

if (total < CEILING) {
  console.log(`!important ceiling: ${total} found, ${CEILING - total} below the ceiling of ${CEILING}.`);
  console.log(`Lower CEILING to ${total} in scripts/check-important.mjs and in docs/DESIGN_SYSTEM.md in this pull request.`);
} else {
  console.log(`!important ceiling: ${total} found, at the ceiling of ${CEILING}.`);
}
