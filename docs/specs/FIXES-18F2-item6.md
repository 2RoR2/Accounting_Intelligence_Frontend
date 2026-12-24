# FIXES-18F2 item 6: the money box after Tab

## Package

On the document review a money box shows "RM 757.71" and swaps it for "757.71" while it has the focus. After Tab the cursor sat at
the end of the old amount, so typing "75.77" gave "757.7175.77", although the screen advertises "Tab next field". Tab must select
the whole amount; a click must not. No change to how it looks. Found in item 2 (`FIXES-18F2.md`).

## What changed

One place, `FormField` in `document-review.tsx`. It draws every header box and every line cell.

- Reached by the keyboard (Tab, Shift+Tab, Enter to the next field) or by "Fix", the whole text is selected, after the swap.
  This holds for dates and plain text too: the page moves the focus itself, so the browser never selected those either.
- A click keeps the cursor where it was made, as before.
- Coming back from another window changes nothing: a half-typed amount stays as it was.
- When a document opens, the page puts the cursor in the first field to check. That box is **not** selected, because it would
  change how the page looks. Typing there before pressing Tab still adds to the old amount.

No other box swaps its text on focus. The forecast's "Minimum cash" box only holds back its error message.

## Can a wrong amount be saved?

Sent to the backend at `features` `9240e67`, for a bill in MYR:

| Box | `757.7175.77` | `757.7165` |
|---|---|---|
| Line amount | 422 "Use a plain decimal string." | 422 "Value cannot be stored exactly in the existing NUMERIC column." |
| Total | 422 "Amounts must be finite decimal strings without currency prefixes." | **200, saved** |

It cannot be submitted: that answers 422 (EX-002). But `GET /api/documents/{id}/extraction` answers 503 from then on, so the review
page cannot load that document and the reader cannot correct it there. Saving "757.71" through the API repairs it. The backend's
header rule checks the shape and not the number of decimals; its reading code does check them. Not changed here: it goes to the
planner.

A unit price may have four decimals ("701.5800"); the box shows it as stored.

## How it was checked

- `tests/browser/money-box.spec.ts`, real key presses on a real backend, part of `npm run test:screens`: 6 passed. On `features`
  without the fix, Tab and then "75.77" gave "757.7175.77".
- `npm run test:screens`: 13 passed, 1 failed. `layout.spec.ts` still lists what a Super Admin was refused before backend pull
  request 192; the pull request for item 1 removes that list.
- `fe02` 45, `fe13` 14, `ui07-formats` 32 passed. `ui-baseline` for the document review: 4 passed, 2 failed, as before this change (the
  reference says "MYR", the screen "RM").
- `npm run lint` (0 errors), `npm run typecheck`, the production build: passed. `npm test`: 900 tests, 897 passed, 3 skipped.
- `ui04-confirm-sites` 7 passed, before the opening box was left unselected; not run again.
- Not tested: Firefox, Safari, a real phone, staging. The return from another window is imitated with the browser's own events.
