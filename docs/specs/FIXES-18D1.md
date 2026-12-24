# FIXES-18D1: what people see

## Package

Round 18 fixes D, items 1 to 4. Repairs to approved screens; Jonathan approves the look.

1. The matching side panel does not stay in view (UI-11).
2. A long dialog title runs under the close button at 375 pixels.
3. Field labels are too pale in the light theme (3.15:1). Give the opening line and an error box some space above the
   first label.
4. Money rows are taller because statuses stack (UI-11). Measure Home's banner text contrast by day and night; do not
   change the banner.

## What was done

| Item | Before | After |
| --- | --- | --- |
| 1. Side panel after scrolling 842 px at 1440 | top at -329 px | top at 80 px |
| 2. Title text end vs close button at 375 | 329.5 vs 308 | 296.5 vs 308 |
| 3. Field label contrast, light | 3.16:1 | 5.79:1 (dark stays 12.99:1) |
| 3. Gap under the opening line and an error box | 0 px | 14 px |
| 4. Money in and out rows at 1440 | 83 px | 59 to 71 px |

## Decisions

- **Sticky panel.** `overflow: clip` cuts the same overflow as `hidden` without making a scroll box. `html`, `body`
  and `.app-main` change only while the matching page is open (`:has`), so no other page is touched.
- **Two side effects on the matching page, both from the same cause.** The top bar now stays in view there, at
  desktop and phone widths; on other pages it still scrolls away, as before. The empty side panel starts 13 px higher,
  level with the table header: the old `overflow: hidden` pushed it down. The two 1440 reference pictures of
  `acc-reconciliation` were retaken for this.
- **Labels** use `--color-brand`, an existing variable.
- **Money rows** use a container query: one line of statuses only when the table's box is at least 1015 px. Narrower,
  other cells already make the rows about 89 px, so one line would add sideways scroll and save no height. At a
  1366 px window the statuses are on one line but the rows are still 89 to 107 px.

## Sign-in style pages (added after review, its own commit)

`landing.css` colours labels and typed text on every `.auth-wash` page. Both used `--color-0` and now use
`--color-brand`, in those two rules only. `--color-0`, headings, borders, focus ring and the dark rules are unchanged.

| Page | Labels and typed text, light | Dark (unchanged): labels / typed |
| --- | --- | --- |
| `/login`, `/request-access`, `/forgot-password` | 3.16 to 5.79 | 7.87 / 10.04 |
| `/reset-password`, `/activate` | 3.16 to 5.79 | 8.39 / 10.04 |
| Forced password change | 3.16 to 5.79 | 7.87 / 10.04 |
| `/welcome`, `/help` | no `.field` on the page | no `.field` on the page |

The two light `public-sign-in` reference pictures were retaken.

## Home's banner: measured, not changed

Contrast of the text colour against the pixels behind it, text hidden, text shadow not counted. Figures are the
1st percentile (greeting / line). The 28 px greeting needs 3:1; the 13 px line needs 4.5:1.

| Scene | 1440 light | 1440 dark | 375 light | 375 dark |
| --- | --- | --- | --- | --- |
| Morning | 6.2 / 5.2 | 5.6 / 4.7 | **2.7 / 2.5** | **2.5 / 2.3** |
| Noon | 6.2 / **4.4** | 5.6 / **4.0** | **2.3 / 2.2** | **2.1 / 2.0** |
| Evening | 7.7 / 6.6 | 7.0 / 6.0 | 4.1 / **3.7** | 3.7 / **3.4** |
| Night | 14.5 / 12.7 | 13.1 / 11.6 | 9.0 / 8.7 | 8.1 / 7.9 |

Bold figures fail. On a phone the banner fails in the morning and at noon for both lines, and in the evening for the
small line.

## Not changed

- Seen in the pictures, the same before and after: on Request access in dark, the "Register your company" heading
  cannot be read (dark on dark) inside a white outer card; at 375 pixels "Back to home" overlaps the small heading
  above the form on sign-in and Request access.
- Money tables at 1024 pixels already scroll sideways inside their box, as before.

## How it was checked

- `npx playwright test -c tests/browser/fixes-d1.config.ts`: 30 passed before the sign-in commit; its 16 sign-in style tests pass after it (backend faked in the page).
- `npx playwright test -c tests/browser/ui11-bank-money.config.ts`: 20 passed, 1 skipped (its pictures).
- `ui-baseline` for `acc-reconciliation`, `admin-settings`, `public-sign-in`: 18 passed after the two references were
  retaken. `admin-users` fails there as before this change; FIXES-18D2 retakes it.
- `npm run lint` (0 errors, `!important` 1740 of 1740), `npm run typecheck`, `npm test` (897 passed, 3 skipped),
  `npm run build`, `npm run metrics`.
- No sideways page scroll at 1440 or 375 on eleven screens.

Not tested: a real backend, a real phone, other browsers, a screen reader, the full browser suite.
