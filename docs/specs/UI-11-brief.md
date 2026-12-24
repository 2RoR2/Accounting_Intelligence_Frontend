# Screen brief: UI-11 Bank and money

Written 24 December 2026 by the UI-11 builder, against `origin/features` at `4bb28b7` (FE-06 in). Picture:
`UI-11-wireframe.png` (places and sizes only; colours and type come from the tokens).

## Brief

    Screens: Bank reconciliation, Money in, Money out, Bank entries (Transfers and its two sister types), Collections.
    Users: accountant and local admin, daily.
    Its one job: compare amounts down a column, find the line that needs this person, act on it.
    Shown first: the lines. Totals become one compact strip.
    Actions: as today. The panel's "Open review" opens today's dialog.
    States: loading, error, empty and filtered-empty, content. 375 and 1440, both themes.
    Left out: new matching features, server paging changes, bank accounts page, sales and purchase lists.

## What changes for the user

- **Reconciliation:** one-line table (date, description, amount, status), 40 px rows, 25 a page, so the header and
  22 lines take 920 px. It sorts by date, description and amount. The side panel stays in view. On a phone a tapped
  line opens under itself.
- **Money in / out:** the summary panel and three stat cards become one summary table; 11 columns become 7;
  sorting and 8 / 25 / 50 rows a page. The Review dialog keeps every action.
- **Anomaly chart:** shared chart parts (UI-17), with "Show as table".
- **Bank entries:** shorter rows, amounts on one right edge, fewer columns on a phone. Server paging stays.
- **Collections:** tiles become one strip; the ranked list lines up in columns. Order and drawer unchanged.

## Choices for Jonathan (recommended answer first)

1. **Where do you match a line?** *Keep today's Review dialog, opened from the side panel* (every action works as
   before; lowest risk). Other: move all matching actions into the side panel (more work, dense).
2. **Reconciliation order.** *Newest first.* Today all money in comes before all money out.
3. **Money in/out columns.** *Seven:* reference and account under the description, coding under the status,
   record and document in one column. Other: keep all 11 and scroll sideways.
4. **Anomaly chart.** *Three bars in ringgit* (typical, threshold, this one). Other: keep today's "times the
   threshold" line.
5. **Totals with more than one currency.** *One line per currency, added exactly.* Today reconciliation adds with
   floating point and shows only the first currency.

Recommended defaults for the two owner questions in the build brief (recorded in the spec): the 1,000 px counts the
header and 22 rows at desktop width; bank entries means all three types.

## Files

Under `src/features/common/`: `money/reconciliation-page.tsx` (also deletes its dead `false &&` block),
`money/money-flow.tsx`, `money/bank-anomaly-chart.tsx`, `erp/document-list.tsx` (bank entries only),
`collections/collections-page.tsx`, `collections/collections.css`.
Styles: `src/styles/common.css`, `src/styles/finance.css` (bank and money rules only).
Tests: new `tests/ui11-bank-money.test.ts`, `tests/browser/ui11-bank-money.{spec,config,fixtures}.ts`; the four
`acc-reconciliation-*` baseline pictures; `tests/browser/speed.spec.ts` only if a locator must change.
Docs: `docs/specs/UI-11.md`, this brief and its picture.
The shared `DataTable` is used as it is.

**Overlap with FE-13:** none. FE-13 (at `56b1432`) changes the source link, agents, close, review and source-page
files, `close.service.ts` and `close.css`; none is in the list above.

## Not checked

No app, test or browser suite was run. Row heights and the 920 px come from the drawing and the 40 px token; they are
measured when built.
