# Fix: DataTable cells kept the first render's columns

## The package

A bug found while building FE-02
([pull request 106](https://github.com/2RoR2/Accounting_Intelligence_Frontend/pull/106)), outside that package's
"Touches", so it has its own pull request.

- Goal: a `DataTable` cell shows what the current `columns` say, not what the first render's said.
- Touches: `src/components/common/ui/index.tsx` and the UI-05 tests.
- Done when: a test fails before the fix and passes after it; sorting, selection and paging still work; lint,
  types, unit tests, build and metrics pass.

## The bug

UI-05 keeps TanStack's column definitions while the labels and the sortable columns stay the same, and lets them read
the latest `render` and `sortValue` through a held object. Each render replaced that object
(`latest.current = { columns }`), but the kept definitions still held the first one. A cell that closes over state
loaded after the first render, such as a map of names, stayed out of date. `sortValue` was read the same way.

## The fix

The held object is changed in place: `latest.current.columns = columns`. The definitions are still not rebuilt on
every render, which is what UI-05 wanted.

## Decisions made while building

1. **Two tests.** CI does not run the browser tests, so a unit test covers the bug there. It calls `DataTable` inside
   a component that sets state while it renders, so React renders it twice with the same refs. The browser test loads
   names after the first render and checks the cells, then the sort.
2. **FE-02's workarounds stay.** Its pull request was still open. They are harmless with this fix.
3. **A limit that stays.** TanStack keeps each row's sort value until `rows` is a new array. If only the state behind
   `sortValue` changes and `rows` is the very same array, the cells update but the order does not until the rows
   change. No screen on `features` sorts by such state.

## How it was checked

On Windows 11 and Chrome, with synthetic data and no backend. The results are in the pull request.

```powershell
npx tsx --test tests/ui05-data-table.test.ts
npx playwright test -c tests/browser/ui05-data-table.config.ts
npx playwright test -c tests/browser/ui05-records-selection.config.ts
```
