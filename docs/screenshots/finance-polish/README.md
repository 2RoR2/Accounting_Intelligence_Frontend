# Finance-grade polish: before and after

Seven screens, light and dark, desktop (1440 px) and mobile (390 px). `before-*` is `origin/features` c352c86 and
`after-*` is this branch. Both were taken on 30 Nov 2026 against the same local backend (`features` 56e8e5a, `AI_ASSIST=on`,
template wording, no model keys) and a scratch copy of the local KNT demo database. The user is the synthetic
`accountant@knt.demo.test`, signed in with `manage.py browser-session`. No hosted data was used. Desktop shots are
cut at 2200 px and mobile at 2400 px.

| Screen | Route |
| --- | --- |
| Dashboard | `/workspace/dashboard` |
| AI Inbox | `/workspace/ai-inbox` |
| Document review | `/workspace/documents/<KNT exception document>` |
| Reconciliation | `/workspace/reconciliation` |
| Collections | `/workspace/collections` |
| Comparative P&L | `/workspace/reports?view=comparative-profit-and-loss` |
| Month-end close | `/workspace/close` |

File names: `<before|after>-<screen>-<desktop|mobile>-<light|dark>.jpg`.

## What changed

- **Figures.** All digits in the app use `font-variant-numeric: tabular-nums lining-nums` (`.app-shell`, `.num`, `.money`).
  Number columns carry `.num` and are right-aligned. `DataTable` does this from the column label (`numericColumn`), or from
  `align` when the column sets it. The hand-built tables were swept: financial statements, ageing, tax, statement of
  account, MyInvois, senior-review journal, Insights forecast and ERP document lists. `Money` is a new component.
- **Semantic colour tokens** (`src/styles/finance.css`):

  | Token | Meaning |
  | --- | --- |
  | `--fin-success` | matched, positive change, paid or posted |
  | `--fin-clay` | overdue, variance, exceptions, negatives and debits |
  | `--fin-ai` (indigo) | AI-suggested: drafted emails, suggested account, bank-match proposals, AI Inbox suggestions, the general-guidance label |
  | `--fin-warn` | waiting or pending |
  | `--fin-danger` | Fraud Shield high severity only |

  The page-local tokens (`--rp-*`, `--biz-*`, `--cl-*`, `--col-*`, `--ib-*`, `--ask-good/bad`) now point at these, so
  "good" and "bad" look the same on every page. Badge tones: EXCEPTION and OVERDUE are clay (they were amber or
  unset), PROPOSED is indigo, and POSTED, PAID and MATCHED are green.
- **Cards.** Hairline border, a 1 px shadow (none in dark), one 14 px radius, and no lift on hover. One header pattern
  (title and subtitle on the left, actions on the right) for `.panel-heading`, `.dash-card-head`, the dashboard reference
  panels and the widgets. One pill style for every badge.
- **Tables.** Hairline row rules and a quiet uppercase header. The header sticks inside scrolling table wrappers, and
  `.fin-table-scroll` gives a long table its own scroll area. No zebra striping. Row labels (`th[scope=row]`) and
  totals read as labels, not as header cells. Compact density is kept.
- **Exception first** (emphasis only, no reordering): the Dashboard "Attention needed" card has a clay edge. AI Inbox
  high severity is clay, except Fraud Shield, which stays danger red. Bank lines that still need a decision have a clay
  edge on Reconciliation, and bank-match proposals have an indigo edge. Collections already lists the most urgent
  customer first.

Unchanged: brand blue, sidebar, glass header, mascot, dark mode, layouts, navigation and behaviour.

## Contrast (WCAG 2.1 AA, normal text needs 4.5:1)

Worked out with the WCAG relative-luminance formula. Light surfaces are white (`#ffffff`) and the page tint
(`#eaf3fc`). Dark surfaces are the panel (`#0c2a52`) and `--ui-surface` (`#121d2d`).

| Token | Light text | on white | on own pill | on page | Dark text | on panel | on own pill | on #121d2d |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| success | `#1d7348` | 5.84 | 5.25 | 5.20 | `#7fdcaa` | 8.66 | 7.30 | 10.26 |
| clay | `#a3452e` | 6.09 | 5.41 | 5.43 | `#f4a48f` | 7.19 | 6.84 | 8.52 |
| ai (indigo) | `#4b45c6` | 7.08 | 6.18 | 6.31 | `#bdb9ff` | 7.86 | 6.91 | 9.32 |
| warn | `#8a5300` | 6.33 | 5.85 | 5.64 | `#ffd27a` | 10.04 | 9.03 | 11.90 |
| danger | `#b42318` | 6.57 | 5.75 | 5.86 | `#ffaaa1` | 7.84 | 7.61 | 9.29 |
| neutral | `#4f6079` | 6.40 | 5.69 | 5.71 | `#c4d4e8` | 9.48 | 6.96 | 11.24 |
| table header | `#4a5b72` | 6.93 | 6.51 (`#f5f8fc`) | 6.18 | `#c9ddf3` | 10.30 | 8.25 (`#133a68`) | 12.20 |

Every pair passes AA. The lowest is 5.20 (success on the page tint).
