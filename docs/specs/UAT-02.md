# UAT-02 · The chain walk

**Built 25 December 2026** on `claude/uat02-chain-walk`, from `origin/features` at `d519103`, against the backend's
`origin/features` at `c180a55`.

## The package

S · medium risk · round 18 · spike first. One browser test that proves the whole chain together: email intake, reading,
approval, posting, bank matching, batch review and month-end evidence.

> Done when: from a reset, the walk passes twice in a row on a local build with the demo company of DATA-08, and on staging
> once staging exists; each step checks what is on the screen and, through the API, the record behind it; a failed step
> names the joint that broke; UAT with people starts only after it has passed.

Measure: two passes in a row, and the time the walk takes.

## What it does not prove

The walk is not "end to end" without this list. [docs/CHAIN_WALK.md](../CHAIN_WALK.md) explains each point.

- Reading quality: a scripted local model answers.
- Signing in: the set-up issues the sessions.
- The go-live gate: it is shown to refuse, not shown to be passable.
- The hourly scan's timing, and the 1-in-20 spot check.
- Staging, the live system, and a real mailbox.
- The walk's own bill in a daily batch: a person posts it, so it belongs in none.

## What was built

- `npm run test:chain`: resets a throwaway database, prepares the day before, builds and serves the frontend, and walks.
- `tests/browser/chain-walk.spec.ts`: ten steps. Each checks the screen and the record behind it, except step 7,
  which has no screen. A second test checks that the set-up refuses any other database.
- `tests/browser/chain-walk.fixture.py`: the local backend it walks. `chain-walk.config.ts`: starts both.
- [docs/CHAIN_WALK.md](../CHAIN_WALK.md): the ten-minute story for a person, how to run it, and what it does not prove.

No screen, style or shared test file changed.

## What the spike found, and the decisions

| Joint | Finding | Decision |
|---|---|---|
| Email to read | DATA-08's bundle holds no saved readings, and an emailed document is always new | The backend's own `ollama` provider asks a local script that knows the demo bills. Intake, reader and page checks are real |
| Yesterday's batch | It holds only what an agent did by itself on a finished day | The set-up makes one real agent payment and dates it yesterday, with the clock the backend's AG-17 tests use |
| Prior-day bill | A RM 3,419.17 payment is over the lane's limit and flagged as unusual, so a person decides it | The set-up uses a RM 225.27 bill |
| The walk's own item in a batch | A batch holds only what an agent posted by itself (tier 2). A person posts this bill and its payment | Step 7 asks for tomorrow's batch through the real route with its date moved on, finds none, and checks that the admin posted both |
| Switching lanes on | The product asks for 50 decided cases and a fresh code | The set-up first checks the 409 `AGENT_POLICY_EVIDENCE` refusal on both lanes, then uses the backend tests' `proven()`; it writes no made-up cases |
| Local only | An address that lists two hosts passed the first version of the guard | The whole address must match one database on 127.0.0.1. The new test found this and now covers it |
| Bank | A match is proposed only on an exact reference; the demo bank's own layout has none | The walk's made-up statement has a Reference column |
| Sign-in | Reserved addresses are sent no code | The set-up issues the sessions |
| Spot check | One emailed bill in twenty goes to a person | The set-up picks a document id that is not drawn |
| Close | July's balances need a RM 272.25 adjustment for a June card purchase | The accountant enters it, with evidence |

Recommended defaults, for the owner to confirm: the separately loaded batch; a made-up `.eml` for the email; staging not
tested, and any staging reset authorised by Jonathan.

## Checks

| Check | Result |
|---|---|
| Walk 1, from a reset, on a fresh production build | Passed, 17.0 s (1.7 min with reset and build) |
| Walk 2, from a reset, same build | Passed, 19.5 s (42 s with the reset) |
| The set-up's refusals: two other-machine addresses, a two-host address, another name, a `.env` file; for all three commands | Passed, 15 of 15 refused |
| `CHAIN_WALK_BREAK=email` | Failed as it should: `BROKEN JOINT 1. The email becomes a read document` |
| `CHAIN_WALK_BREAK=statement` | Failed as it should: `BROKEN JOINT 4. The bank statement brings one matching line` |
| `npm run lint` | Passed: 0 errors, 10 warnings, none in these files; `!important` at its ceiling of 1740 |
| `npm run typecheck` | Passed |
| Four unit test files that read `package.json`, `docs` or `tests/browser` | Passed, 28 of 28 |

## Round 17's screens on a real backend

Run with scratch tests that are not in this pull request.

| Check | Result |
|---|---|
| FE-06, the Close page: steps, reopen with a reason, sign | Passed |
| FE-13, a pack's figures, entries and source page, with a real PDF and workbook | Passed |
| UI-11, matching: reject, confirm, post, and 375 pixels without sideways scroll | Passed |
| FE-07, the forecast: 13 weeks equal the API in both views | Passed |
| FE-14, the strip: equals the API on Close, and shows on Home | Passed |
| "Request a person", with the fresh code | Passed |
| The Super Admin's add after it | **Failed on the screen** (1 below). Through the API it passed |
| `layout.spec.ts` | **Failed** at sign-in: no script seeds its accounts or `INVOICE_100002` |

## Faults found, not fixed here

1. On a real backend a Super Admin cannot open Companies, a company's page or Users: `GET /api/users` is refused without a
   support session, the pages offer only "Try again", and opening a session elsewhere does not help.
2. Importing a bank row into a completed bank period gives a server error instead of a clear refusal. The data is safe.
3. The July evidence pack shows a difference of RM 18,000.00 and is still marked Reviewed, and its step can be signed.
4. "Books differ" shows on all six UAT companies (co1, co2, co3, co4, co5, co10), in every month. The next section has the cause.
5. `layout.spec.ts` needs accounts and documents nothing makes, so it needs a rewrite or removal.

## Why the UAT companies' books differ

It is the seed data, not the check. The seed (`services/admin/world_seed.py`, `load_company`) does post every approved bill.
But it posts each payment as a plain journal, with no settlement against the bill. The check counts a bill as open until a
settlement pays it, so every paid bill still counts. The gap is exactly the payments posted that way. For co1 in June:
bills 5,079.69, payments 4,919.19, so the ledger holds 160.50.

Receivables have the matching cause: sales invoices are plain journals too, with no invoice record, so the open list is empty
and the whole ledger balance shows as the gap.

At 31 August 2026, from the `uat` world:

| Company | Payables in the ledger | Open bills | Gap = payments posted | Receivables gap |
|---|---|---|---|---|
| co1 | 812.66 | 17,187.36 | 16,374.70 | 8,782.13 |
| co2 | 16,577.70 | 82,959.89 | 66,382.19 | 10,344.18 |
| co3 | 165,682.80 | 539,750.42 | 374,067.62 | 933,055.63 |
| co4 | 0.00 | 19,466.41 | 19,466.41 | 58,654.37 |
| co5 | 3,481.46 | 46,240.48 | 42,759.02 | 30,813.45 |
| co10 | 0.00 | 25,435.23 | 25,435.23 | 6,234.76 |

On co1 the forecast's money out for week 1 was the same RM 5,079.69, so it counts these paid bills as unpaid too.

## Not tested

- Staging, the live system, a real mailbox, a real text model, a typed sign-in, and passing the go-live gate.
- The full unit suite and the default `npm run test:browser`; only what is listed above.
- The walk on a phone, in the dark theme, in another browser, or by a person following the document by hand.
- Cross-company access, two people approving at once, and Kuala Lumpur midnight.
