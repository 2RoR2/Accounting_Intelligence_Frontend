# SEC-UPGRADE-01 · Security: upgrade next and pdfjs-dist

## The package

The task, as given by the coordinator on 20 December 2026 (no package ID in the plan; UI-01's spec, decision 2, names
it as "a package of its own"):

> The audit gate carries a critical and a high advisory on `next` 15.5.12 and a high one on `pdfjs-dist`. Their
> exceptions expire on 2 January 2027, after which CI fails. Upgrade `next` (with `eslint-config-next` and any
> matching packages) and `pdfjs-dist` to the lowest versions that fix those advisories, staying within the same
> major version where a fixed one exists. Then remove the fixed entries from the exception list and keep the
> others with their dates. Check the document review's PDF viewer still works, since the pdfjs worker path may
> change, and that nothing references the Geist font inside `node_modules/next`. Run lint, typecheck, unit tests,
> build, `npm run metrics`, `npm run audit:check` and `npm run test:baseline`. The 96 references must still match.

## What changed

| File | What |
|---|---|
| `package.json` | `next` 15.5.29, `eslint-config-next` 15.5.29, `pdfjs-dist` 6.2.108, each exact |
| `package-lock.json` | The upgrade as npm resolved it (list below) |
| `scripts/check-audit.mjs` | Nine exceptions removed (seven `next`, one `pdfjs-dist`, one `sharp`); the seven left keep their dates |
| `docs/specs/SEC-UPGRADE-01.md` | This file |

The lock file, read entry by entry (every `resolved` is on `registry.npmjs.org`):

- `next`, `@next/env`, `@next/swc-*`, `eslint-config-next`, `@next/eslint-plugin-next`: 15.5.25 to 15.5.29. The lock
  file held 15.5.25, not 15.5.12: `^15.5.12` in `package.json` had already resolved higher.
- `sharp` 0.35.4 to 0.35.6 and its `@img/sharp-*` packages (libvips 1.3.3 to 1.3.5): `next` 15.5.29 asks for
  `^0.34.3 || ^0.35.5`. This clears the `sharp` advisory.
- `pdfjs-dist` 5.7.284 to 6.2.108, and its optional `@napi-rs/canvas` 0.1.100 to 1.2.1 (used by pdf.js under Node
  only; the browser does not load it).
- `semver` 7.8.5 to 7.8.6 and `fastq` 1.20.3 to 1.20.5: npm moved these two within their existing ranges while it
  re-resolved the tree. Both are patch releases; the lock file was not hand-edited.

## Decisions

1. **`next` 15.5.29, not 15.5.28.** The critical (GHSA-2464-fhr4-w9xw) and the high (GHSA-p3m5-59mp-jv5r) are fixed
   from 15.5.28; three moderates (GHSA-7qx7-33qx-rqx2, GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385) are fixed only from
   15.5.29. One patch release more clears every `next` advisory, so the five `next` moderates are removed from the
   list as well instead of being carried to 18 January. 15.5.29 is the lowest version with no `next` advisory, and
   it stays on 15.5.
2. **`pdfjs-dist` 6.2.108, a major upgrade.** GHSA-hq66-cqwq-w95j affects `>=5.6.83 <6.2.108`; no 5.x release fixes
   it (5.7.284 is the last 5.x), so the lowest fixed version is the first one in 6.x. The app's use of pdf.js is
   one function (`usePdfPages` in `src/features/common/documents/review/source-pages.tsx`): `getDocument({ data })`,
   `getPage`, `getViewport`, `render({ canvas, viewport })` and the worker at
   `pdfjs-dist/build/pdf.worker.min.mjs`. All of these are unchanged in 6.2.108 (the file is still at that path and
   `RenderParameters` still takes `canvas`), so no source file changed. pdf.js 6 declares Node `>=22.13.0`; CI runs
   Node 22 (`actions/setup-node` with `'22'`, which installs the latest 22.x), and the browser is what runs pdf.js.
3. **Exact versions.** The three packages are pinned exactly (`pdfjs-dist` already was), as the dependency rules in
   `AGENTS.md` ask for added packages. With `^`, an `npm install` could move `next` to a later 15.5 release without
   anyone reading its lock-file change.
4. **`sharp` removed from the list too.** It was not named in the task, but `next` 15.5.29 brings the fixed
   version and the audit no longer reports it, and the gate's own rule is that a finding no longer reported is
   deleted in the same pull request.
5. **The rest stay, with their dates.** `cross-spawn` (via `eslint`), `source-map-js` (via `@tailwindcss/postcss`),
   `minimatch` (via `@typescript-eslint`) and `semver` (nested copies under `eslint-plugin-*`) are left as they
   were. Their critical and high entries still expire on 2 January 2027, so CI will fail from then until the lint
   and CSS tooling is upgraded too (a follow-up, not this package).

## How it was checked

Windows 11, Node 25.8.1 locally (CI: Node 22), Chrome as installed.

- `npm run audit:check`: before, 16 advisories, 16 carried; after, 7 found, 7 carried, "No new or expired
  advisory".
- `npm run lint`: 0 errors (21 warnings, as on `features`); `!important` 1771, at the ceiling.
- `npm run typecheck`: passes.
- `npm test`: 707 tests, 704 pass, 3 skipped, 0 fail.
- `npm run build`: passes on Next.js 15.5.29. First-load JavaScript: `/` 154 kB, `/login` 411 kB,
  `/workspace/dashboard` 411 kB, `/workspace/documents/[id]` 411 kB, `/workspace/insights` 422 kB, shared 103 kB.
  The pdf.js worker is emitted as `static/media/pdf.worker.min.<hash>.mjs`.
- `npm run metrics -- --build-log <log>`: every count at or under its ceiling.
- `npm run test:baseline`: 96 passed (5.9 min): the 64 reference screenshots match without any update, and the 32 axe and
  running-animation checks stay at their ceilings. No reference image or ceiling changed.
- PDF viewer: the baseline's `acc-document-review` screens (which serve a synthetic PDF through the fake `/file` route)
  match in all four variants. In addition, a one-off Playwright check against `next start` on the same build opened
  that review and found the page drawn by pdf.js: one canvas of 1190 × 1684 pixels with ink on it, the worker loaded
  from `/_next/static/media/pdf.worker.min.<hash>.mjs`, no fallback viewer, and no console error or warning. The
  check was not committed (it repeats what the baseline already covers).
- Geist: the font served (`.next/static/media/569ce4b8f30dc480-s.p.woff2`) is byte for byte
  `src/app/fonts/geist-latin.woff2` (SHA-256 `1b5ebfb3…995ba8`). Nothing in `src/`, the config or the build output
  points into `node_modules/next`; the only mention is the provenance note in `src/app/fonts/OFL.txt`. (Next.js
  15.5.29 ships the same file, same hash, for its dev overlay.)

## Not tested

- Vercel's own build of the preview (it builds the pull request by itself; its Node version is set in the project's
  settings, not in this repository).
- `npm run test:browser` beyond the baseline and the PDF check: most specs need a running backend with seeded
  accounts.
- The critical advisory's code path (SVG through the image optimiser): the app's `next/image` pictures are local
  PNGs and were not probed with a crafted SVG; the fix is taken from the advisory's fixed range.
