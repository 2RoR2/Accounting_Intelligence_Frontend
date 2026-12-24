# Design system: AccordAI frontend

The rules every screen follows, the tokens and shared components that exist today, and the agreed direction.
Written by DOC-02 on 18 December 2026 from the code on `features` at `d2c4c47`. The direction was accepted on
17 December in the planning page `agentic_ui_ux_design.md` (sections 5, 7 and 10), which is not in this
repository; what a builder needs from it is copied here. UI-01, UI-02, UI-07 and UI-17 update this page as they
land.

## 1. The rules for a new screen

These hold for every new screen from FIX-01 on, and for every change to an existing one.

1. **Use the shared components** in `src/components/common/ui` (section 3). If one is missing, it is added there,
   by a package that lists that file, and not drawn on the page.
2. **Take every value from a token** (section 2): colours, radii, shadows, font sizes and durations. Add no new
   class with a written-out value, such as a hex colour or a `13px` radius. Then each screen improves when UI-04
   rebuilds the shared components.
3. **Add no new `!important`.** `npm run lint` fails when the count rises above the ceiling (section 6.1).
4. **Design every state, in this order:** loading (`LoadingState` or `SkeletonReveal`), error (`ErrorState`),
   empty (`EmptyState`), then the content.
5. **Format money and dates with the shared helpers** (section 5). Never `toFixed`, a direct `Intl` call, or
   "RM" or "MYR" joined to a number by hand.
6. **Check the page at 375 pixels wide,** and in the light and the dark theme.
7. **Motion is CSS only, short and optional.** It honours `prefers-reduced-motion`, and a money figure never
   animates (section 4.4).
8. **Accessibility is a gate: WCAG 2.2 level AA.** Labelled fields (`Field`), the native dialog (`Modal`), a
   visible focus ring, and colour never the only sign of a status.
9. **No glass or gradient behind text or figures.** Figures and tables sit on opaque surfaces.

## 2. The tokens (UI-02)

`src/styles/tokens.css` holds the whole scale, once. It is a Tailwind `@theme` block, imported by `common.css`
right after Tailwind, so each token is both a CSS variable (`var(--color-ink)`) and a utility class (`text-ink`,
`bg-surface`, `rounded-control`, `text-sm`, `ease-out`). Tailwind's own default colours, sizes, weights, radii,
shadows and curves are switched off (`--color-*: initial` and so on): only these exist.

**One set of variables for both themes.** The light values sit in `@theme`; the dark values of the same names sit
under `html[data-theme="dark"]` in the same file. A rule that reads a semantic token needs no dark selector of its
own. The raw ramps (`--color-grey-*`, `--color-blue-*`) do not change with the theme: use the semantic names.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-page` | `#f6f8fb` | `#0b1220` | The page behind the cards |
| `--color-surface`, `--color-surface-raised` | `#ffffff`, `#ffffff` | `#121d2d`, `#1a283b` | A card; a menu or dialog |
| `--color-surface-inset` | `#eef2f7` | `#172337` | An inset well, a hovered row |
| `--color-line`, `--color-line-strong` | `#dfe5ed`, `#cfd9e6` | `#2b3a50`, `#3b4b63` | Hairlines |
| `--color-ink`, `--color-ink-muted`, `--color-ink-faint` | `#172337`, `#526176`, `#5e6d83` | `#f6f8fb`, `#a7b5c8`, `#8092aa` | Body, secondary and faint text |
| `--color-brand`, `--color-brand-hover`, `--color-on-brand` | `#2465b8`, `#3c92f7`, `#ffffff` | `#67adff`, `#9dcaff`, `#0b1220` | The main action and links; a label on it |
| `--color-focus`, `--color-info` | `#3c92f7`, `#2465b8` | `#9dcaff`, `#67adff` | The focus ring; plain information text |
| `--color-chart-1` to `-5` | `#2a78d6` `#d4621a` `#0f8a7a` `#8a6d00` `#c2457f` | `#4593ec` `#e2773a` `#1fa992` `#c49522` `#e2669b` | Chart series, in this order, never cycled |
| `--color-chart-grid`, `--color-chart-axis` | the line and muted ink | | Chart grid and axis text |

**The five status colours** are the ones `finance.css` already used, unchanged. Each has a text colour, a `-bg`
and a `-line`, in both themes.

| Token | Means |
|---|---|
| `--color-success` | Matched, paid, posted, a positive change |
| `--color-clay` | Overdue, variance, exceptions, a negative shown as a debit (a muted clay, not alarm red) |
| `--color-ai` | Anything the AI suggested. Keep this indigo for AI and nothing else |
| `--color-warn` | Waiting or pending |
| `--color-danger` | Fraud Shield high severity only |
| `--color-neutral` | Everything else |

**Contrast is a test.** `tests/tokens.test.ts` computes, in both themes, every text colour above (inks, brand,
info and the status colours) on every surface (4.5:1 or more), each status colour on its own tint and a label on the
brand colour (4.5:1 or more), and every chart colour on every surface (3:1 or more). The lowest text pair is faint
ink on an inset well, 4.68:1 light. The chart colours also pass a colour-blind separation check for neighbouring
series; still give every chart a legend or labels and a table view, as section 4.3 asks.

**Type.** One typeface, Geist (SIL Open Font License, `src/app/fonts/OFL.txt`), served from the repository with
`next/font/local` in `src/app/layout.tsx`: one variable file of the Latin characters, weights 100 to 900, tabular
figures. `--font-sans` reads it; `--font-mono` is the system's monospace.

| Token | Values |
|---|---|
| Sizes | `--text-xs` 12 px, `--text-sm` 13 px (the app's body), `--text-base` 14 px, `--text-md` 16 px, `--text-lg` 20 px, `--text-xl` 28 px, each with its line height |
| Weights | `--font-weight-normal` 400, `--font-weight-medium` 500, `--font-weight-semibold` 600 |
| Radius | `--radius-control` 6 px (bare `rounded` too), `--radius-container` 10 px, `--radius-full` |
| Shadow | `--shadow-overlay` for menus and dialogs only; `--shadow-focus`, the focus ring. Cards have none |
| Rows | `--row-height` 40 px, `--row-height-compact` 32 px |
| Space, breakpoints | Tailwind's 4 px scale with its 2 px half steps, and its default breakpoints |
| Motion | `--duration-fast` 120 ms, `--duration-base` 200 ms, `--duration-slow` 300 ms, `--duration-data` 400 ms; `--ease-out` `cubic-bezier(0.2, 0, 0, 1)`, `--ease-in-out` `cubic-bezier(0.4, 0, 0.2, 1)`, and `linear` for fades and progress (section 4.4) |

**The older names still work and point at the tokens.** UI-02 re-pointed every variable block of `common.css` and
`finance.css`, so the existing rules picked up the scale without being rewritten (`theme.css` has no variables).
Do not spread them in new work; UI-03 moves their uses onto the token names.

| Older names | Now |
|---|---|
| `--ui-*` (`common.css`) | The semantic tokens, both themes: `--ui-text` is `--color-ink`, `--ui-surface-2` is `--color-surface-inset`, `--ui-shadow` is `--shadow-overlay` |
| `--fin-*` (`finance.css`) | The same, both themes; its dark block is gone. `--fin-radius` is the container radius; `--fin-shadow` is `none` |
| `--dash-*` (`common.css`, the dashboard) | The semantic tokens; the cards are opaque |
| `--color-0` to `--color-4`, `--navy-*`, `--blue-*`, `--green*`, `--ink`, `--muted`, `--border*`, `--surface`, `--white`, `--polish-*` | The raw ramps. These never changed with the theme, and still do not |
| `--shadow-xs`, `--shadow-sm`; `--shadow-md`, `--shadow-lg`, `--shadow-glow` | `none`; `--shadow-overlay` |
| `--ease-smooth`, `--polish-ease`, `--transition-fast`, `--transition-normal`, `--transition-slow` | `--ease-out`, with 120, 200 and 300 ms |

Left as they were: `--glass-*` (UI-06 makes the glass top bar and sidebar flat), `--sidebar` (a width), the feature
sets that already point at `--fin-*` (`--rp-*`, `--cl-*`, `--col-*`, `--ib-*`), and the blocks of files outside
UI-02 (`--fig-*` in `figures.css`, the variables in `dark-surfaces.css`), which UI-03 moves.

**The theme switch.** An inline script in `src/app/layout.tsx` reads `localStorage['accordai-theme']` (light,
dark or system) and sets `data-theme` on `<html>`; the tokens follow it. Some older CSS uses `.app-shell.theme-dark`
instead; the app shell sets both together.

**Tailwind 4** is imported at the top of `common.css` but used in about 5% of class names. The old CSS sits in no
cascade layer, so an old rule beats a Tailwind class whatever its specificity; UI-03 moves the old CSS into a layer
below Tailwind's.

## 3. Shared components

`src/components/common/ui/index.tsx` exports these. Reuse them; their insides are rebuilt by UI-04 and UI-05.

| Export | For |
|---|---|
| `PageHeader` | The one page heading |
| `Panel`, `StatCard` | A section of a page, a single figure with its label |
| `DataTable`, `Column`, `columnClass` | Every list. Number columns right-align on their own |
| `Badge`, `StatusBadge`, `badgeTone` | A status. The tone follows the words, with the colours of section 2 |
| `Money`, `money`, `formatDate` | Money and dates (section 5) |
| `LoadingState`, `SkeletonReveal`, `ProcessingStages` | Loading. `LoadingState` has `dashboard`, `table`, `form`, `chart` and `review` forms |
| `ErrorState`, `EmptyState` | The error and the empty state |
| `Modal` | Every dialog: the native `<dialog>` |
| `Field` | A labelled form field with its error |
| `SearchInput`, `Filter` | Search and filter controls |
| `Toast` | A short confirmation |
| `SpinningCounter` | The dashboard total that counts up (UI-07 cuts it to one 400 ms count) |
| `AccountUsage`, `ExportIcon` | Seats used, the export icon |

Beside it: `src/lib/figures.ts` (`NUM_CLASS`, `numericColumn`, `moneyClass`) for number cells;
`src/features/common/figures/figure-pill.tsx` (`FigurePill`, `FigureTable`) for a figure that links to its source;
`src/components/common/layout/app-shell.tsx` for the shell; `src/components/mascot/` for the mascot. Icons come
from `lucide-react` 0.468.

### 3.1 The chart parts (UI-17)

In `src/components/common/charts/`, imported from its `index.tsx` and never from `common/ui`. An example of each is in
[docs/specs/UI-17.md](specs/UI-17.md). The insights page and, since UI-09, the dashboards use them.
`src/components/common/dashboard/charts.tsx` is still drawn by hand, for the monitoring page only.

| Part | Use it for |
|---|---|
| `ChartFrame` | Around every chart: title, one sentence, "Show as table", and the error, loading and empty states |
| `SeriesPlot` | Lines, areas and bars, alone or mixed, on one money axis. One Tab stop, then the left and right arrows |
| `RankedBars` | A ranked list with a bar under each name |
| `DonutPlot` | Parts of a whole, with the list beside it. Five colours, then grey |
| `ChartReadout` | The strip under a `SeriesPlot` with the picked column's figures. It is what a screen reader hears |
| `ChartKey` | The key: the same marks as the plot, and an entry for the diamonds and for the dashed limit |

- `SeriesPlot` has three extras, each off until asked for (FE-07): a series of kind `band` (a low and a high for each
  column, a pale shape behind the lines), `limit` (a dashed line across at one figure) and `onPick` (a click, a tap,
  Enter or Space picks a column). Pointing and the arrows only read a column. Give the same picks as an ordinary
  control too, such as a select, for anyone who does not use the drawing.
- Only `plots.tsx` and `src/components/ui/chart.tsx` import `recharts`, and only `lazy.tsx` imports `plots.tsx`, on
  demand. A test holds this.
- A plot places marks with numbers. Every figure a person reads is text you pass in, made with `formatMoney`.
- `node scripts/route-size.mjs <build before> <build after>` measures what each route downloads, on-demand code
  included, and fails when a chart route grows by more than 130 KB or any other by more than 1 KB.

## 4. The direction: a quiet ledger (accepted 17 December)

### 4.1 Principles

1. Figures first: tabular, right-aligned, one money format and one date format.
2. Tables for lists, cards for one object.
3. One level of surface. No box inside a box; group with space or a hairline.
4. Colour means status: greys, one brand blue and the five status colours of section 2.
5. Quiet surfaces: a hairline border, no shadow on cards, one shadow for menus and dialogs, two radii.
6. No glass or gradient behind text or figures. The glass top bar and gradient sidebar become flat (UI-06).
   One exception: the dashboard banner (`docs/specs/UI-09.md`). Do not copy it elsewhere.
7. Work before greeting: the first screen shows what needs the person.
8. Every state is designed: loading, error, empty, content.
9. AI looks different and explains itself: the indigo `--fin-ai`, with the reason and the source one click away.
10. Accessibility is a gate: WCAG 2.2 level AA, checked by a tool and by hand.
11. Motion has a job, is short, can be switched off and never moves a figure someone is reading.

### 4.2 The scale (built by UI-02; the values are in section 2)

| Token | Target |
|---|---|
| Colour | A grey scale, the brand blue, the five status colours, five chart colours; light and dark as one set of variables |
| Type | One typeface with tabular figures, kept in the repository. Sizes 12, 13, 14, 16, 20 and 28 px, nothing under 12. Three weights |
| Space | Tailwind's 4 px scale with its 2 px half steps |
| Radius | 6 px for controls, 10 px for containers, full for pills and avatars |
| Shadow | None on cards, one for menus and dialogs, one focus ring |
| Rows | 40 px, 32 px compact |
| Breakpoints | Tailwind's defaults |

A new rule uses these tokens (section 2) and, for spacing, Tailwind's 4 px scale.

### 4.3 Components and charts

- **shadcn/ui goes behind the shared components ("Way B").** Official registry only; one component per review,
  previewed with `--dry-run`, with the lock-file change read; a person runs the tool at a pinned version, never
  `npx shadcn@latest`; the parts live behind `src/components/common/ui` and pages do not import them directly at
  first. Base UI is the default underneath. Left out: its toast, the older `Form`, the calendar, the drawer and
  the command menu. UI-04 sets it up.
- **Impeccable is not installed.**
- **Charts** use shadcn/ui's chart on Recharts 3.8.0, pinned exactly (UI-17). The chart parts live in their own
  folder, are never exported from `ui/index.tsx`, and load on demand with `next/dynamic` behind a skeleton, so a
  page with no chart loads none of the library. Every chart has a title, one sentence saying what it shows and a
  "Show as table" switch; series differ by line style or marker as well as colour.
- **The mascot lives at the edges:** the landing page, sign-in, first run, empty screens and the assistant. Never
  in tables, approvals, posting, fraud warnings or money errors, and it does not move in the work area.

### 4.4 Motion

CSS only before UAT; the Motion library is held in reserve. `common.css` already has a global
`prefers-reduced-motion` rule.

1. Every animation has a job: feedback, orientation or status. No decoration inside the app.
2. Durations and curves come from the tokens below (`src/styles/tokens.css`). The older `--transition-fast`,
   `--transition-normal` and `--transition-slow` now read 120, 200 and 300 ms with `--ease-out`.
3. Every animation honours reduced motion: movement stops, a short fade may stay, a count-up shows its final value.
4. A money figure is still while it is read. A dashboard total may count up once, on first load. Never in a
   table, form, review, approval or report. The true value is in the page text from the first frame.
5. Nothing runs longer than 400 ms and nothing loops, except a loading or working sign that stops with the work.
6. Motion is never the only signal. A tick comes with the word "Approved".
7. Motion never makes anyone wait. Frequent actions (typing, tabbing, sorting, paging) stay still.
8. Only opacity and position animate. No `transition: all`.

| Token | Value | For |
|---|---|---|
| `--duration-fast` | 120 ms | Hover, focus, press |
| `--duration-base` | 200 ms | Menus, read-outs, a row entering, anything leaving |
| `--duration-slow` | 300 ms | A dialog or sheet entering |
| `--duration-data` | 400 ms | A chart drawing in, a total counting up, first load only |
| `--ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Entering and responding |
| `--ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | Moving from one place to another |

## 5. Money and dates

Decided on 17 December; to be confirmed with SAIC's accountants at UAT.

- **"RM" on screen.** The code "MYR" only where currencies mix on one screen.
- **Negatives:** a minus sign on screens; brackets in statements, reports and exports. A CSV file or an API value
  keeps a plain signed number.
- **Colour is a cue only.** The sign or the brackets are always there.
- **Tabular figures, right-aligned** in a `.num` cell (`src/lib/figures.ts`).
- **One shared formatter.** Today that is `money()` and `Money` for amounts (`en-MY`, giving "RM 109,233.90" and
  "-RM 2,152.90") and `formatDate()` for dates ("29 Nov 2026"), all in `src/components/common/ui/index.tsx`.
  UI-07 moves them into one module, `src/lib/format.ts`, adds the bracket form and a lint rule against formatting
  by hand. Until then, never format a figure yourself.

## 6. The ceilings

Counts that may only go down. Each is checked by a script or a test, and a pull request that lowers one lowers its
ceiling in the same change.

### 6.1 The `!important` ceiling

**Ceiling: 1,740**, lowered from 1,771 by FIXES-17B's removal of unused rules. At `d2c4c47` it was 1,768 in 22 CSS files and 3 in the
inline style string of `src/components/common/ui/index.tsx`. The largest are `common.css` (868), `theme.css`
(315), `dark-surfaces.css` (212), `finance.css` (109) and `latest-template.css` (76).

- **Why it matters.** An old rule marked `!important` beats every new class, the new shared components included.
  So the count may only go down.
- **The check.** `scripts/check-important.mjs` counts `!important` (any case, with or without a space after
  the `!`) in every `.css`, `.scss`, `.js`, `.jsx`, `.mjs`, `.ts` and `.tsx` file under `src/`, and fails above
  the ceiling. `npm run lint` runs it after ESLint, locally and in CI.
- **Lowering it.** A change that removes some lowers `CEILING` in the script and the figure above, in the same
  pull request. Nobody raises it.

### 6.2 The style counts (UI-01)

`scripts/ui-metrics.mjs` counts the style values of the UI audit in every stylesheet under `src/` and fails when a
guarded count rises above its ceiling. CI runs it after the build (`npm run metrics` locally). The ceilings are
the counts on `features` at `e7238fd`, 19 December 2026, lowered by UI-03 on 20 December 2026 (most of what remains is the public site's, which UI-03 leaves alone) and by UI-17 on 22 December. They may only go down: a change that lowers one lowers
its ceiling in the script and in this table, in the same pull request. Nobody raises one.

| Count | Ceiling | The audit's figure |
|---|---|---|
| Different corner radii | 34 | 87 |
| Different shadows | 58 | 342 |
| Different font sizes | 88 | 131 |
| Font sizes under 12 px (places) | 16 | 222 in the app |
| Different font weights | 7 | 11 |
| Different colours written out | 1,337 | 1,773 |
| Colours written out (places) | 3,929 | 5,070 |
| Dark-theme selectors that set a property | 1,331 | 1,432 |
| Different media-query widths | 28 | at least 12 |
| Glass (`backdrop-filter`) | 56 | 90 |
| Gradients | 305 | 289 |
| Animations that loop for ever | 28 | 66 |
| `transition: all` | 0 | 19 |
| Different durations | 30 | 23 |
| Different easing curves | 7 | 7 |

- **Why the figures differ from the audit's.** The script reads values, not words. A custom property's definition
  (`--x: #fff`) is a token and counts only as a variable, and a value that is only a token (`var(--text-sm)`) is
  not a written-out radius, shadow, size or weight, so a new token never raises a ceiling; comments and
  `@font-face` blocks are left out; durations include animations as well as transitions, and every media-query
  width is counted, `em` widths included. A dark selector is counted only when its rule sets an ordinary
  property: a dark block that only redefines variables is the pattern UI-02 brings in.
- **Recorded, not guarded:** the number of CSS files (26) and lines (16,343), variables defined (241) and their
  uses (2,198), animations (102), keyframe sets (87) and transitions (128). These may grow with new parts.
- **First-load JavaScript** of five routes is read from `next build`'s route table and printed by the same step
  (`npm run metrics -- --build-log <file>`). It is recorded, not guarded; UI-17 compares against it.

| Route | First-load JavaScript (gzipped, `next build` at `e7238fd`) |
|---|---|
| `/` (landing) | 154 kB |
| `/login` | 410 kB |
| `/workspace/dashboard` | 410 kB |
| `/workspace/documents/[id]` | 410 kB |
| `/workspace/insights` | 421 kB |
| Shared by all | 103 kB |

Every signed-in route, and `/login`, loads about 410 kB because `Application` imports the routes of all three
consoles; splitting them is left to UI-06's layouts.

### 6.3 The visual baseline (UI-01)

`tests/browser/ui-baseline.spec.ts` photographs 16 reference screens at 1440 and 375 pixels wide, in the light
and the dark theme, and compares them with the 64 reference images in `tests/browser/ui-baseline.spec.ts-snapshots/`.
The backend is faked inside the test with synthetic data (`ui-baseline.fixtures*.ts`), and the clock is fixed at
15 December 2026, 09:30 in Kuala Lumpur.

| Area | Screens |
|---|---|
| Public | Landing page, sign-in |
| Accountant | Dashboard, documents, document review (side by side), AI Inbox, a new quotation, bank reconciliation, records, insights |
| Company admin | Today, approvals, users, settings |
| Super Admin | Dashboard, companies |

- **Run it** with `npm run test:baseline`. It builds the app and starts it on port 3092, so stop nothing else.
  One screen: `npm run test:baseline -- --grep acc-document-review`. To reuse a server that is already running
  that build, set `UI01_BASE_URL` (for example `http://localhost:3092`). The build writes into `.next-ui01` and
  rewrites a line of `next-env.d.ts` and the `include` list of `tsconfig.json`; do not commit those changes:
  `git checkout -- next-env.d.ts tsconfig.json`.
- **It is a builder's check, not a CI gate.** The references belong to one machine type (Windows and the installed
  Chrome; the file names end in `-win32`) and will not match on Linux or macOS. UI-16 moves the check into the
  pipeline, in Playwright's container image.
- **The accessibility scan and the motion count.** For each screen and theme, the test runs axe (WCAG 2.2 A and AA
  rules) and counts the animations still running with reduced motion set. Both are ceilings, kept in
  `ui-baseline.spec.ts-snapshots/baseline-win32.json`: a new axe rule, more failing elements for a rule, or more
  running animations fails the test. axe finds part of the problems only; UI-16 adds a pass by hand.
- **When a change is meant to change a screen** (UI-02 onwards), run `npm run test:baseline -- --update-snapshots`
  on the branch, look at every changed image, and put the before and after of each in the pull request. A lower
  axe or animation count is written by the same command; a higher one is a regression to fix, not to record.
- **Before a change that is not meant to change a screen,** run it once: every image must match.

## 7. Dependencies

The backend's SEC-02 rules apply here too.

- Install from the lock file: `npm ci`. Add no package unless the package text names it, and say why.
- Pin a new package to an exact version and read its lock-file change in review.
- A new release waits the days SEC-02 sets before it is taken, unless it fixes a known flaw.
- Never run a tool as `npx <tool>@latest`.
- Eight new direct dependencies are agreed before UAT: the five that set up shadcn/ui (UI-04),
  `@tanstack/react-table` (UI-05), `@axe-core/playwright` (UI-01, added at 4.14.1) and `recharts` (UI-17).
- **The dependency audit (UI-01).** CI runs `npm run audit:check` (`scripts/check-audit.mjs`) after `npm ci`. It
  fails on any advisory `npm audit` reports that the script does not carry, and on a carried one whose date has
  passed. The script carries the advisories already in the lock file on 19 December 2026, each with a date: 14
  days for critical and high, 30 for moderate, as SEC-02 does for the backend. A carried advisory is fixed by
  upgrading the package, and its line is deleted in the same pull request; a new one is carried only with the
  reviewer's agreement.
