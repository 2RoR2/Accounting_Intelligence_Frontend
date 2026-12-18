# AGENTS.md: AccordAI frontend

Instructions for coding agents (Codex reads this file; Claude Code reads it through `CLAUDE.md`). It holds
what the code does not show. The design rules are in [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md). The map of
the whole system is the backend's
[docs/ARCHITECTURE.md](https://github.com/2RoR2/Accounting_Intelligence_Backend/blob/features/docs/ARCHITECTURE.md).

## Commands

Windows PowerShell, from the repository root. CI uses Node 22 (`.github/workflows/ci-cd.yml`). If PowerShell's
execution policy blocks `npm`, type `npm.cmd`.

Install and run:

```powershell
npm ci          # installs exactly what package-lock.json says; use it, not npm install, to set up
npm run dev     # http://localhost:3000
```

The dev server forwards every `/api/*` request to the backend (`next.config.mjs`): `BACKEND_URL` in a
git-ignored `.env.local`, or `http://127.0.0.1:8000`. Without a backend the public pages render and the signed-in
pages show their error state. Sample accounts and the walkthrough are in
[docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md); the backend's `AGENTS.md` says how to run it locally.

Checks, in the order CI runs them:

```powershell
npm run lint        # ESLint, then the !important ceiling (scripts/check-important.mjs)
npm run typecheck
npm test            # every tests/*.test.ts, on Node's test runner through tsx
npm run build
```

One unit test file, and one test in it by name:

```powershell
npx tsx --test tests/navigation.test.ts
npx tsx --test --test-name-pattern="only one entry is called Inbox" tests/navigation.test.ts
```

Browser tests (Playwright on the installed Chrome; CI does not run them):

```powershell
npm run test:browser                                # every spec in tests/browser
npx playwright test tests/browser/resource.spec.ts  # one file
```

- `playwright.config.ts` starts its own dev server on port 3001, but `reuseExistingServer` is on: if anything
  already listens on 3001, such as another worktree's dev server, the tests run against that code. Stop it first.
- Most specs need a running backend with seeded accounts. `dashboard-layout`, `assisted-entry`, `document-tabs`,
  `m3-sidebar` and `ui-template` have their own `*.config.ts` in `tests/browser/` and run against a server you
  start; each spec's header says how. Without any of that, `npm run test:browser` on `features` gives 9 failed,
  24 skipped and 1 passed. "Passing" therefore means no new failing test compared with `origin/features`, run
  the same way.
- That server builds into `.next-review` and rewrites one line of `next-env.d.ts`. Do not commit that change:
  `git checkout -- next-env.d.ts`.
- `tests/workflows.test.ts` calls the backend at `API_BASE_URL` and skips when it is not running.

## Layout

- `src/app/` holds the routes in five groups. The bracketed names are not part of the URL.
  - `(public)`: the public site and sign-in pages (`/login`, `/features`, `/share/[token]` and so on).
  - `(users)`: the accountant's workspace, `/workspace/*`.
  - `(localadmin)`: the company admin's workspace, `/company/*`.
  - `(superadmin)`: the Super Admin console, `/admin/*`.
  - `dev`: previews for development only (`/dev/mascot`); a production build shows not-found there.
- Each signed-in `page.tsx` renders `<Application path={[...]} />` (`src/features/application.tsx`). It loads the
  user, checks the role and the route, and renders the shell and the role's `route-content.tsx` in
  `src/features/{users,localadmin,superadmin}/`. A new page needs its entry there and in
  `src/lib/constants/routes.ts`, or the route check refuses it.
- `src/features/common/` holds the workflows the roles share; `src/components/common/ui/index.tsx` the shared
  components; `src/lib/api/` one `*.service.ts` per area over `client.ts`; `src/types/` the API types;
  `src/styles/` the global CSS.

## Rules the code does not show

Git and scope:
- Work in your own worktree, on your own branch cut from `origin/features`. One branch and one pull request per
  package, into `features`.
- Never push to, merge into or rewrite `features` or `main`. Jonathan approves and merges. No force pushes.
- The package's "Touches" list is the limit of what may change. Anything else you find goes in the pull request
  as a follow-up, not into the diff. Leave other checkouts and teammates' uncommitted files alone.
- Each pull request adds `docs/specs/<package id>.md`: the package text, the decisions made while building, and
  how it was checked.

Data and secrets:
- Never commit a secret, token, cookie or real email address, the team's included. Use fictional addresses on
  reserved domains such as `example.com` or `.test`.
- Synthetic data only: no real client document, invoice, bank statement or name in tests, fixtures or screenshots.
- Never point the app or a test at the shared Neon database or the hosted backend. Never deploy, and never change
  Vercel, Render or Neon settings. Vercel builds a preview of each pull request by itself.
- `.env` files are git-ignored. `.claude/settings.json` denies AI sessions the Read tool on `.env` and every
  `.env.*` file. The deny rules are a safety net, not a guarantee: a shell command can still read a file, and the
  push rules match only the command forms they list. The real protection is that secrets live only in
  git-ignored files and that every merge is reviewed.

How the code works where it is easy to get wrong:
- The frontend is not a security boundary. Route guards and role checks only shape the screen; the backend
  enforces sign-in, roles and company isolation. Never rely on a check that exists only here.
- Call the API only through `src/lib/api/client.ts`. It sends the cookies, the `X-Requested-With:
  AccountingIntelligence` header the backend requires on every write, an `Idempotency-Key` on writes that are safe
  to retry, and the timeouts. A bare `fetch` to `/api` fails on writes.
- Load data with `useResource` (`src/features/common/hooks/use-resource.ts`). There is no global store.
- `src/app/layout.tsx` imports every stylesheet, so each one loads on every page. The old CSS sits in no cascade
  layer and uses `!important` heavily, so a new rule or Tailwind class can lose to an old one.
- Many unit tests read source and CSS files as text and match them with patterns. Renaming a class or moving a
  line can fail a test that looks unrelated; read the failing assertion before changing it.
- AI output is shown as a suggestion that a person confirms. The screen never approves, posts or pays on its own.

Dependencies (the backend's SEC-02 rules apply here too): add no package unless the package text names it; pin
it to an exact version; read its lock-file change; never run a tool as `npx <tool>@latest`. Details in
[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), section 7.

## Design rules in short

Read [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) before any change to a screen.
- Use the shared components in `src/components/common/ui` and take every value from a token. No new class with
  a written-out colour, radius, shadow or font size.
- Add no new `!important`. `npm run lint` fails above the ceiling.
- Design the loading, error and empty states as well as the content.
- Format money and dates only with the shared helpers. "RM" on screen; "MYR" only where currencies mix.
- Check the page at 375 pixels wide and in both themes.
- Motion is CSS only, honours `prefers-reduced-motion`, and never moves a money figure.
- No glass or gradient behind text or figures.

## Definition of done

- The package's "Done when" and "Measure" are met, and the pull request shows each command and its output.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` pass, and `npm run test:browser` has no new
  failing test compared with `origin/features`, run the same way.
- New unit tests sit in `tests/` as `*.test.ts`; new browser tests in `tests/browser/` as `*.spec.ts`.
- Only files in the package's "Touches" list changed, and no secret, real address or real client data is in the
  diff.
- A change to a screen shows it at 375 pixels and at desktop width, in both themes.
- The pull request says what was not tested.

## Where to read more

- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): tokens, shared components, the direction and the rules.
- [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md): sample accounts, the walkthrough and integration notes.
- `docs/specs/`: one spec per package, added by that package's pull request.
- [docs/screenshots/](docs/screenshots/): before-and-after screenshots by feature.
- The backend's [AGENTS.md](https://github.com/2RoR2/Accounting_Intelligence_Backend/blob/features/AGENTS.md) and
  [docs/PLANNER_PLAYBOOK.md](https://github.com/2RoR2/Accounting_Intelligence_Backend/blob/features/docs/PLANNER_PLAYBOOK.md):
  the backend's commands and the working rules for builders.
