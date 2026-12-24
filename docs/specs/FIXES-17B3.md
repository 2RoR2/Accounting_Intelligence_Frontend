# Round 17 fixes B3: browser tests and unused CSS

Branch from `features` bf4d1a9. The package's backend items are in the backend repository (`docs/specs/FIXES-17B2.md`
there, pull request 187).

## Package

14. `tests/browser/layout.spec.ts` clicks the removed "Save & revalidate" button.
15. `fe01-agents.spec.ts` expects a Super Admin to call no `/api/agents` route, but the console rightly calls
    `/api/agents/policy/platform/holds`.
16. `ui17-parts.spec.ts`, "an area with a gap and a negative point", sometimes fails. Find the cause; do not add a
    retry.
17. Unused CSS: `.total-sales-chart`, the old dashboard header in `common.css`, and what UI-08 left behind. Prove
    each is unused before removing it. Nothing may look different.

## What was done

14. The test's review steps now use what the page has: the main "Save, check and submit" button, "Changed by you",
    and the Saved record tab. The old last steps (an accountant creating the record) no longer match the product: an
    admin's approval saves it. **The test was not run.** It needs a backend and a document `INVOICE_100002` that no
    script in the backend repository seeds.
15. Already fixed on `features`: the test leaves out `/api/agents/policy/platform/` calls. No change.
16. Cause: the chart applies an arrow key on the next animation frame. The test read the figure at once, and a key
    pressed before that frame replaced the waiting one. It now waits for each figure before the next key. No retry.
17. 232 rules and 315 selectors removed from `common.css`. A rule went only when each of its selectors needs a class
    that no file under `src/` or `public/` contains, and that UI-08 or UI-09 removed from the pages (or
    `total-sales-chart*`). Names built at run time (`stat-card-*`, `dashboard-widget-*`) were kept. The header
    itself (`workspace-dashboard-header`) is **not** unused: the Performance page draws it, so its rules stay. The
    style ceilings are lowered to the new counts, as `docs/DESIGN_SYSTEM.md` section 6 asks.

## Checked

| Command | Result |
|---|---|
| `ui17-charts` config, the flaky test, before | 2 of 40 repeats failed |
| the same after | 60 of 60 passed |
| `npm run test:baseline` with the CSS removed | 96 passed, no picture changed |
| `npm run lint` | 0 errors, 10 warnings in files this package does not change |
| `npm run typecheck` | passes |
| `npm test` | 869 tests: 866 pass, 3 skipped |
| `npm run metrics` | passes |

## Not tested

- `layout.spec.ts`, as above.
- Screens the visual baseline does not draw, the Performance page among them. For
  those the proof is that no element can carry a removed class.

## Follow-ups

- Other stylesheets (`dashboard.css`, `latest-template.css`, `landing.css`) and other parts of `common.css` still
  hold rules for classes nothing uses. They were outside this item.
