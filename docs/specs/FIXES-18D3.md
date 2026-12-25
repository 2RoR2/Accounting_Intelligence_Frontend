# FIXES-18D3: older faults on the sign-in pages and the phone top bar

## Package

Repairs found while building FIXES-18D1, asked for before user testing. Repairs only, no new design; the light theme
and the landing page unchanged except where listed. `!important` stays at its ceiling.

1. Request access in dark: the "Register your company" heading is dark on dark, the outer card stays white, and
   "Back to home" and the small line at the bottom are too faint. Make it match sign-in.
2. At 375, "Back to home" overlaps the small heading on sign-in and Request access. Check the other `.auth-wash` pages.
3. At 375, "Human approval" is cut at the edge of its card in the blue panel.
4. At 375, the top bar's menu icon touches the back arrow.

## What was done

| Item | Cause | Repair |
| --- | --- | --- |
| 1 | The dark rules named only the sign-in card (`.auth-hero`) | The same rules now name `.register-split` too; `.secure-note` joins the dark text list |
| 2 | The link is placed over the card, which left no room for it on phones | 52 px of top padding on the card at 800 px and below |
| 3 | The two small cards always sat side by side at equal width | They share the row by what their words need (145 and 104 px at 375) and wrap if a word cannot fit |
| 4 | Both buttons were squeezed to 8 to 16 px, so their icons spilled into each other | The buttons keep their size; see below |

Measured, before and after:

- Request access in dark: heading 1.09 to 12.69, "Back to home" 1.7 to 8.39, small line 2.72 to 10.27.
- "Back to home" at 375 was over text on sign-in, Request access and forgot password. Reset password, activate,
  welcome, help and the forced password change did not have the fault.
- Top bar: the icons overlapped; they are now 7 px apart or more.

## Decisions

- **The top bar needed room from somewhere.** Buttons that keep their size would have pushed the page title to
  nothing. So at 760 px and below the back button is 24 px wide (the menu button already was), the buttons on the
  right are 36 px instead of 40, and the gap between them is 4 px instead of 6. The title keeps the width it had
  (35 px, the first letters).
- The phone reference pictures of every signed-in screen were retaken, since the top bar is on all of them. Four
  light ones also now record the darker field labels from FIXES-18D1, which were too small a change to fail before.
- `admin-users` references are not retaken here: FIXES-18D2 retakes them. After it merges, its two 375 pictures
  show the old top bar and need retaking.

## How it was checked

- `npx playwright test -c tests/browser/fixes-d3.config.ts`: 13 passed (backend faked in the page). Run on the
  unchanged build first: the tests for the four faults failed.
- `npx playwright test -c tests/browser/fixes-d1.config.ts`: 41 passed, 2 skipped.
- The whole `ui-baseline`: 92 passed, 4 failed, all `admin-users` (above).
- `npm run lint` (0 errors, `!important` 1740 of 1740), `npm run typecheck`, `npm test` (897 passed, 3 skipped),
  `npm run build`, `npm run metrics` (no ceiling raised).

Not tested: a real backend, a real phone, other browsers, a screen reader, widths under 375, the full default browser
suite.
