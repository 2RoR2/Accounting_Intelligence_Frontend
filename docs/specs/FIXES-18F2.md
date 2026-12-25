# FIXES-18F2: what the real backend refuses

## Package

Round 18 fixes F, part F2 (frontend). This pull request holds items 2 and 3. Items 1 and 4 follow in their own.
Item 1, which repairs the screens listed under item 3, is in `FIXES-18F2-item1.md`.

1. A Super Admin cannot open Companies, a company's page or Users on a real backend. Waits for the backend's account list.
2. `layout.spec.ts` and `columns.spec.ts` need accounts and documents that nothing makes. Rewrite them on the chain walk's
   set-up, or propose removing them.
3. Look for other screens whose faked answer in the browser tests is one the real backend refuses for that role. List
   them; fix only what is broken for a tester.
4. Show the "Bank account not compared" line. Waits for the backend's fixes E.

## Item 2: both are rewritten

`npm run test:screens` runs both on the chain walk's set-up (`docs/CHAIN_WALK.md`, "Run it"). Under the default config they
always skip. Before, they skipped only when no backend answered.

| The old check | Now |
|---|---|
| The landing page's heading | kept |
| Nine admin and nine company routes open with a heading | every page in `WORKSPACE_PAGES`, for all three roles |
| No "We couldn't complete that request." | replaced: every API call the backend refuses is named, page by page |
| No sideways scroll at 390 pixels on two pages | every page, at 375 |
| Read-only support view of a record | kept, inside a real support session |
| An edited total says "Changed by you", "Not saved to records yet" | kept, on the walk's emailed bill |
| Another company's document is not found | kept; also not listed, and the backend answers 404 |
| Password sign-in, authenticator set-up, approvals columns, three colours | kept |
| The phone menu opens and navigates | removed: `ui06-shell`, `ui06-roles` and `m3-sidebar` check it |
| "Demo account" is gone, on every sign-in | kept once, in `columns.spec.ts` |

A page the backend refuses is on the `REFUSED` list and is not checked for a heading.

The set-up gained `serve screens`: two made-up Super Admins, a second company with one accountant, one company request that
waits and one emailed bill. Every run of the set-up now empties the throwaway database first. Before, only the demo company
was cleared, although the guide said the database is wiped.

## Item 3: what the real backend refuses

Every page and tab was opened as each role on the backend at `05134df`. A company admin and an accountant are refused
nothing, apart from the AI features, which the set-up leaves off. A Super Admin is refused all of this, with 403
`SUPPORT_SESSION_REQUIRED`:

| Screen | Refused | What a Super Admin sees | Tests that open it with a faked answer |
|---|---|---|---|
| Companies, a company's page | `/api/users` | only the error box | `ui-baseline`, `ui03-scale`, `ui06-roles`, `ui07-formats`, `fixes-d1`, `request-person`, `support-session` |
| Users | `/api/users` | only the error box | `ui06-roles` |
| Dashboard | `/api/documents`, `/api/exceptions`, `/api/processing/metrics`, `/api/processing/trends`, `/api/users` | "Try again" in those blocks | `ui-baseline`, `ui03-scale`, `ui06-roles`, `ui06-shell`, `ui07-formats`, `ui09-dashboard`, `fixes-d1`, `fe01-agents`, `fix03-topbar`; `support-session` refuses only `/api/documents` |
| Processing | `/api/processing/jobs` | only the error box | none |
| Performance | `/api/processing/metrics` | only the error box | none |
| Audit | `/api/audit`, `/api/ai-audit` | only the error box | none |
| The notification bell, every page | `/api/audit` | no error; those entries are missing | `fix03-topbar` checks both answers |

Records is refused too, as meant: it explains why and offers a support session.

**An open support session does not help.** Only company and record pages send it (`supportScreenTenant`), and a company's
page asks for every company's people first.

Nothing is fixed here: each repair changes a screen, so it needs pictures and a yes. Companies, a company's page and Users are
item 1. The rest is a question to the owner. `layout.spec.ts` holds the exact list (`REFUSED`), so it fails when a page breaks
and also when one is repaired: take a repaired page off the list.

## Found on the way, not changed

- **Typing after Tab adds to the old amount.** On the document review, a money box shows "RM 757.71" and swaps it for
  "757.71" on focus, which drops the selection. Tab and then "75.77" gives "757.7175.77" (the backend refused it); Tab and
  then "65" gives "757.7165". A click and select-all, or a double-click, works. The screen advertises "Tab next field". Not
  tested: whether such a number can be submitted.
- The Help page has no `h1`.
- `AGENTS.md` does not list `npm run test:chain` or `npm run test:screens`.

## How it was checked

- `npm run test:screens`: 8 passed. Two earlier runs in a row, each from the other's leftovers, started cleanly.
- `npm run test:chain`, because its set-up changed: 2 passed, the walk in 29.3 s.
- `npm run lint` (0 errors), `npm run typecheck`, `npm run build`: passed. `npm test`: 900 tests, 897 passed, 3 skipped.
- `npx playwright test columns layout.spec`, the default config: the two specs' 8 tests skipped (it also matches
  `dashboard-layout`: 7 passed).
- Not tested: the two specs against a backend newer than `05134df`; the AI features, which are off; staging.
