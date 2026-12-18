# DOC-02 · Instruction files and design rules for the frontend

## The package (plan section 9, approved 17 December)

**DOC-02 · Instruction files and design rules for the frontend** (S, risk: low; frontend repository;
**approved 17 December**)
- Goal and tier: the same for the frontend, with the rules a new screen must follow. Moves no tier.
- Touches: new `AGENTS.md`; new `CLAUDE.md`; new `docs/DESIGN_SYSTEM.md`; the frontend's
  `docs/DEVELOPER_GUIDE.md` (the out-of-date lines only).
- Needs: nothing.
- Done when: the commands (`npm ci`, and the `dev`, `lint`, `typecheck`, `test`, `test:browser` and `build`
  scripts) were run and their output is in the pull request; the design page names the tokens and the
  shared components and states the rules in 13.4 point 10; today's count of `!important` is recorded as the
  ceiling.
- Measure: a check in the lint step fails when the count of `!important` rises above the ceiling. The
  builder picks the tool.
- Added on 17 December (decided, relayed; 4.11): it also commits `.claude/settings.json` with deny rules for the
  frontend repository. Its design page records the direction of `agentic_ui_ux_design.md`, section 5, and the rule
  for new screens in that page's section 7. It runs in the frontend repository as its own session.

## What was built

- `AGENTS.md` (under 150 lines): install, run, the four CI checks, one unit test file and one test by name, the
  browser tests and what they need; the route groups and how a signed-in page is wired; the branch, scope, data,
  secret and dependency rules; the places where the code misleads; the design rules in short; the definition of
  done; where to read more.
- `CLAUDE.md`: the single line `@AGENTS.md`.
- `docs/DESIGN_SYSTEM.md`: the rules for a new screen (13.4 point 10 and the design page's section 7); the tokens
  that exist today (`--ui-*`, `--fin-*`, the brand set, the older and feature sets, the theme switch); the shared
  components; the accepted direction (design page section 5 and the decisions of its section 10: the quiet ledger,
  shadcn/ui behind the shared components, no Impeccable, Recharts 3.8.0 through shadcn/ui's chart, CSS-only
  motion); the money format; the `!important` ceiling; the dependency rules.
- `scripts/check-important.mjs` and `package.json`: `npm run lint` is now `eslint . && node
  scripts/check-important.mjs`. CI's existing Lint step runs it, so `.github/workflows/ci-cd.yml` is unchanged.
- `.claude/settings.json`: the backend's deny rules, byte for byte (below).
- `.gitignore`: `.claude/settings.local.json` and `.claude/worktrees/`.
- `docs/DEVELOPER_GUIDE.md`: six out-of-date lines replaced (below).

## Decisions made while building

1. **The ceiling is 1,771.** The script counts `!important` in every `.css`, `.scss`, `.js`, `.jsx`, `.mjs`,
   `.ts` and `.tsx` file under `src/`: 1,768 in 22 CSS files, which matches the design page's audit, and 3 in the
   inline style string of `SkeletonReveal` in `src/components/common/ui/index.tsx`. Counting the TypeScript too
   stops an `!important` from moving into an inline style. One of the 1,768 sits in a comment at the top of
   `finance.css`; the count is of text, so it is included, as the audit's was.
2. **`tests/` is not counted.** Six matches there are test assertions that read existing CSS lines.
3. **The tool is a 50-line Node script with no dependency.** Stylelint's `declaration-no-important` rule would
   need a new package and fails on every existing `!important` at once; what the Measure asks for is a count that
   can only go down. Node is already required, and the script runs on Windows and in CI the same way.
4. **The ceiling only moves down.** Above it the script fails and lists the count per file. Below it, it passes
   and asks for `CEILING` and the figure in `docs/DESIGN_SYSTEM.md` to be lowered in the same pull request, so a
   change that removes some is never blocked.
5. **`.claude/settings.json` is the backend's file unchanged** (same MD5 as `origin/features` in the backend, after
   DOC-01's PR #108). The frontend has no `.env.example`, and its `.gitignore` already ignores `.env.*`, so no
   exception is needed or added.
6. **`.gitignore` is outside Touches.** The A4 decision keeps `.claude/settings.local.json` personal, and the main
   checkout already holds app-made worktrees under `.claude/worktrees/`. The two lines and their comment match the
   backend's.
7. **The out-of-date lines in `docs/DEVELOPER_GUIDE.md`.** From the audit (note 17) and checked against the code:
   `npm install` became `npm ci`; `src/hooks/use-resource.ts` became `src/features/common/hooks/use-resource.ts`;
   the Docling sentence became a link to the backend's `docs/ARCHITECTURE.md`; the Redis/RQ test sentence became a
   pointer to the backend's `AGENTS.md`; the browser-test sentence (port 3000, two specs) now says port 3001 and
   points to `AGENTS.md`; the palette paragraph (`#061433`, `#022fa2`, "success indicators use blue") became a
   pointer to `docs/DESIGN_SYSTEM.md`. The sample accounts were left: they are still in the backend's
   `database/mock.data.sql`.
8. **Spacing before UI-02.** The design page gives the target scale but no rule for the weeks before it exists.
   The design page here says: use the nearest existing token, and a multiple of 4 px for spacing. This is the
   builder's reading, for the coordinator to confirm.
9. **Dependencies.** The design page names the eight direct dependencies agreed before UAT. The five shadcn/ui
   set-up packages are left unnamed in `docs/DESIGN_SYSTEM.md` and named by UI-04 when it runs the tool at a
   pinned version, because the names come from the tool's own registry at that time.
10. **Browser tests in `AGENTS.md`.** The default `npm run test:browser` runs every spec, but most need a running
    backend with seeded accounts, and five have their own config for a server you start. The file gives the
    result on `features` without them and defines passing as no new failure. It also warns that a server already
    on port 3001 is reused, and that the run rewrites `next-env.d.ts`, both found while checking this package.

## The deny rules in `.claude/settings.json`

The same rules and reasons as the backend's DOC-01. Deny rules are checked before allow rules, and a teammate's
own allow rule cannot override them.

| Rule | Why |
|---|---|
| `Read(**/.env)`, `Read(**/.env.*)` | `.env.local` holds `BACKEND_URL` and any local secret; an agent has no need to read it |
| `Bash(git push * features)`, `Bash(git push * features *)`, `Bash(git push *:features)`, `Bash(git push *:features *)`, `Bash(git push *refs/heads/features*)` | `features` is the shared integration branch; changes reach it only through a reviewed pull request |
| The same five for `main` | `main` is the release branch |
| `Bash(git push --force*)`, `Bash(git push * --force*)`, `Bash(git push -f *)`, `Bash(git push * -f)`, `Bash(git push * -f *)`, `Bash(git push * +*)` | No force push or `+refspec` push to any branch |
| A `PowerShell(...)` copy of each `Bash(...)` rule | Bash rules do not cover the PowerShell tool, which the team uses on Windows |

Limits: a safety net, not a guarantee. The rules stop the Read tool and the listed push forms, not every shell
command (`Get-Content .env.local` still works). A bare `git push` while on `features`, `git -C . push`, `-c`
options, `--all`, `--mirror` and combined flags such as `-uf` are not matched. The rules apply to Claude Code
only; Codex has its own settings.

## How it was checked

On Windows 11 with Node 25.8.1 and npm 11.11.0 (CI uses Node 22). `features` was run first, at `d2c4c47`, in the
same worktree before any change; then the branch. No backend was running for either.

| Command | `features` (`d2c4c47`) | This branch |
|---|---|---|
| `npm ci` | exit 0, 340 packages; npm audit reports 12 (7 moderate, 3 high, 2 critical) | exit 0, the same |
| `npm run dev` | not run on its own: no application file differs (see below) | "Ready in 9.7s"; `/`, `/login` and `/workspace/dashboard` answer 200; `/api/health` answers 500, because the proxy has no backend to reach |
| `npm run lint` | exit 0, 0 errors, 21 warnings | exit 0, the same 21 warnings, then `!important ceiling: 1771 found, at the ceiling of 1771.` |
| `npm run typecheck` | exit 0 | exit 0 |
| `npm test` | 682 tests: 679 passed, 3 skipped, 0 failed | the same |
| `npm run build` | exit 0, "Compiled successfully" | exit 0, the same |
| `npm run test:browser` | exit 1: 9 failed, 24 skipped, 1 passed | exit 1: the same 9 failed, 24 skipped, 1 passed |

The 9 browser failures on both sides are the same tests: `columns.spec.ts` and `layout.spec.ts` sign in through
the backend (`ECONNREFUSED 127.0.0.1:8000`), and the seven `dashboard-layout.spec.ts` tests expect their own
server on port 3091. None is caused by this package, which changes no application code: against `features` it adds documents, `scripts/`, `.claude/settings.json`, two `.gitignore` lines and the `lint` line of `package.json`.

The ceiling check, broken on purpose: one line `.doc02-ceiling-probe { color: red !important; }` added to
`src/styles/figures.css` made `npm run lint` exit 1 with `!important ceiling: 1772 found under src/, above the
ceiling of 1771 (+1).` With the line removed it exited 0 with `1771 found, at the ceiling of 1771.`

Not tested:
- the deny rules in a live Claude Code session. Check: in a new session in this repository, ask it to read
  `.env.local` and to run `git push origin features`; both should be refused;
- "a new session of each tool, asked how to run one test file, answers from the file": a builder session cannot
  start a fresh Codex or Claude Code session;
- the browser tests that need a backend with seeded accounts or a separately started server.
