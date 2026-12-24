# FIXES-18D2: tests and documents

## Package

Round 18 fixes D, items 5 to 7.

5. Retake the `admin-users` pictures in `ui-baseline.spec.ts`, which lack "Request a person". Make the quotation form's
   1440 light picture steady without raising its tolerance (Chrome's PDF viewer loads late).
6. Nine default browser tests fail without a backend, two of them about "MYR" since UI-07. List each with its cause,
   fix the wrong tests, mark those that need a backend, delete no check.
7. FE-06, FIXES-17B3 and FE-14 specs are out of date.

## The nine default browser tests

| Test | Cause | What was done |
| --- | --- | --- |
| `columns`: email sign-in and administrative columns | signs in to a real backend | skips when `/api/health` does not answer, and prints how to run it |
| `layout`: layouts, navigation and tenant isolation | signs in to a real backend | the same |
| `dashboard-layout`, seven tests | wrong: the backend is faked, but port 3091 was written in | uses the run's own server; they pass with no backend |

`dashboard-layout.config.ts` now builds and starts its own server (port 3091, folder `.next-dash`), as
`ui09-dashboard.config.ts` does; `DASH_BASE_URL` names a server already running. A build into its own folder rewrites
`next-env.d.ts` and `tsconfig.json`: do not commit those.

## "MYR"

Neither of the two is among the nine. They are `ui07-formats` (its own config), document review at 1440 and 375:

    MYR 4,955.50 is 3.8 times this supplier's usual bill (median MYR 1,320.00 over the last 6 approved bills).

The test was right: `review-extras.tsx` printed the backend's sentence without `readable()`, which UI-07 added to
show "RM". After review it was fixed in its own commit, on both strings of the blocker line. The test is unchanged.

- Before: MYR 4,955.50 is 3.8 times this supplier's usual bill (median MYR 1,320.00 over the last 6 approved bills).
- After: RM 4,955.50 is 3.8 times this supplier's usual bill (median RM 1,320.00 over the last 6 approved bills).

`npx playwright test -c tests/browser/ui07-formats.config.ts`: 32 passed (30 passed, 2 failed before).

## The quotation pictures

The test waited for the network to go quiet. The preview is a `blob:` address drawn by Chrome's PDF viewer, so nothing
waited for it. At 1440 the test now waits until the preview frame shows a white page with dark text. The tolerance is
unchanged. The failure did not happen here before the change (6 runs in a row, 10 in parallel), so the fix rests on the
cause, not on a reproduced failure.

## Documents

- FE-06: Jonathan approved the look on 23 December 2026.
- FIXES-17B3: the backend half is `FIXES-17B2.md`, pull request 187.
- FE-14: 896 unit tests (893 passed, 3 skipped); its browser spec is 19 passed, 1 skipped.

## How it was checked

- `npx playwright test columns dashboard-layout layout.spec`, no backend: 7 passed, 2 skipped. After the review
  changes `columns layout.spec` again: 2 skipped, each with its message.
- `npx playwright test -c tests/browser/dashboard-layout.config.ts`, which starts its own server: 7 passed.
- `acc-quotation-form` pictures repeated five times on three workers: 30 passed.
- The whole `ui-baseline` before the retake: 92 passed, 4 failed (the four `admin-users` pictures). After it,
  `admin-users` and `acc-quotation-form`: 12 passed.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

Not tested: `columns` and `layout` with a backend (UAT-02 runs `layout`), and the full default browser suite, which was
not run to save memory. `AGENTS.md` still says that suite gives 9 failed without a backend.
