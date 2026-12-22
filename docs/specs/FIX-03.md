# FIX-03 · Top bar: the breadcrumb and the user's name

## The package (backend `docs/plan/agentic_ui_ux_design.md`, decided 22 December)

> **FIX-03 · Top bar: the breadcrumb and the user's name** (S, risk: low; frontend repository)
> - Goal and tier: the top bar reads cleanly on every screen. Moves no tier.
> - Touches: `src/components/common/layout/app-shell.tsx` and `src/styles/navigation.css` (both after UI-06);
>   the baseline pictures of UI-01 that show the top bar.
> - Needs: UI-06.
> - Done when: at both baseline widths, 1440 and 375 pixels, in light and dark, the breadcrumb never runs
>   under or into the search box, and shortens with an ellipsis instead, with the full path given to a screen
>   reader and on hover or focus; the user's name stays on one line and shortens the same way, with the full
>   name in the account menu; nothing else in the shell moves; the baseline pictures change in the same pull
>   request, and it carries the before-and-after pictures.
> - Measure: a browser test with a five-level path and a forty-character name, at both widths.

## What was built

| File | What |
|---|---|
| `app-shell.tsx` | The breadcrumb is a `nav` named "Breadcrumb"; a tip with the whole path when it is cut; the full name in the account menu |
| `navigation.css` | One line with an ellipsis for each crumb and for the name; the order in which the bar gives way |
| `tests/browser/fix03-topbar.*` | The measure, the widths between, and the two audit tests below. It has its own config, like the other specs with a faked backend |
| `tests/browser/ui-baseline.spec.ts-snapshots/` | 12 pictures at 1440 (documents, quotation form, reconciliation, records, approvals, users; light and dark) |
| `docs/screenshots/fix03/` | Before and after at 1440 and 375, light and dark; the path tip and the account menu |

The same pull request carries one bug fix in its own commit: see "The refused audit log".

## Decisions made while building

1. **What gives way first.** On a full bar: the search box (from 320 down to 220 pixels, which still holds its
   placeholder), then the company crumb (the sidebar shows the company too), then the section, then the page
   title, and last the name (capped at 168 pixels). The buttons keep their size.
2. **The pictures at 1440 change in two visible ways:** the name and role are on one line each, and the company
   crumb and the search box are narrower to make room. The page titles are now whole where they ran into the
   search box before.
3. **The 375 pictures do not change.** Phones already showed the page title and the initials only.
4. **A screen reader on a phone** gets the company and section from a visually hidden line, because the drawn
   parent crumbs are not there (`display: none` would have removed them from the accessibility tree). The
   breadcrumb takes focus, and a tap or focus shows the whole path.
5. **761 to 1100 pixels** (not a baseline width, but the bar is shortest of room there): the account button shows
   the initials only, as on phones. On `features` the name there had 0 to 38 pixels and the page title ran under
   the search box.
6. **The path's measure is a plain effect, not a layout effect.** A state change in a layout effect made React
   attach the back-to-top button's scroll listener early; it then heard the closed phone menu scrolling to the
   current page and showed the button at the top of a page.
7. **The shell draws three levels at most.** The test adds two crumbs to the real breadcrumb to measure five.

## The refused audit log

The shell loaded `getAuditLogs(user)` in one `Promise.all` with the exceptions and notifications, and the pending
company requests after it. The backend answers 403 to a Super Admin outside a support session, so that one
refusal emptied all of them. The shell reads the audit log in one place: the bell's list for a user with no
notifications who is not an accountant or a company admin. A Super Admin's 403 on that request now counts as no
entries. Every other error, and a 403 for any other role, fails the load as before. Two browser tests cover it;
the 403 one failed before the fix.

## How it was checked

On Windows 11 and Chrome, against production builds with the backend faked inside the page.

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 21 warnings; `!important` at its ceiling of 1771 |
| `npm run typecheck` | clean |
| `npm test` | 780 tests: 777 passed, 0 failed, 3 skipped |
| `npm run build` | compiled |
| `npm run metrics` | every ceiling held |
| `npx playwright test -c tests/browser/fix03-topbar.config.ts` | 12 passed |
| `test:baseline` (the built server, one worker) | 96/96 with the new pictures, the axe and motion ceilings unchanged. All 64 pictures matched on `features` first |
| `npm run test:browser` | 9 failed, 180 skipped, 38 passed: the 9 specs that need a running backend, as `AGENTS.md` records |

## Not tested

- A real backend and real data, including a real support session.
- Safari, Firefox and real phones; a real screen reader (the test reads Chrome's accessibility tree).
- The Super Admin's top bar at the widths between 761 and 1100.

## Follow-ups (seen, not changed)

- At 375 the menu button and the back button overlap, and the page title shows as "All …". Both are as on
  `features`.
- The back-to-top button counts scrolling inside the closed phone menu, so it can still show at the top of a page
  on a first load.
- The path tip cannot be hovered into or dismissed with Escape (WCAG 1.4.13).
- At 761 pixels the bell and account buttons are still narrower than 40 pixels (less so than on `features`).
