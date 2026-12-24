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

## What was built

- `npm run test:chain`: resets a throwaway database, prepares the day before, builds and serves the frontend, and walks.
- `tests/browser/chain-walk.spec.ts`: nine steps. Each checks the screen and the record behind it.
- `tests/browser/chain-walk.fixture.py`: the local backend it walks. `chain-walk.config.ts`: starts both.
- [docs/CHAIN_WALK.md](../CHAIN_WALK.md): the ten-minute story for a person, how to run it, and what it does not prove.

No screen, style or shared test file changed.

## What the spike found, and the decisions

| Joint | Finding | Decision |
|---|---|---|
| Email to read | DATA-08's bundle holds no saved readings, and an emailed document is always new | The backend's own `ollama` provider asks a local script that knows the demo bills. Intake, reader and page checks are real |
| Yesterday's batch | It holds only what an agent did by itself on a finished day | The set-up makes one real agent payment and dates it yesterday, with the clock the backend's AG-17 tests use |
| Prior-day bill | A RM 3,419.17 payment is over the lane's limit and flagged as unusual, so a person decides it | The set-up uses a RM 225.27 bill |
| Switching lanes on | The product asks for 50 decided cases and a fresh code | The set-up uses the backend tests' `proven()`; it writes no made-up cases |
| Bank | A match is proposed only on an exact reference; the demo bank's own layout has none | The walk's made-up statement has a Reference column |
| Sign-in | Reserved addresses are sent no code | The set-up issues the sessions |
| Spot check | One emailed bill in twenty goes to a person | The set-up picks a document id that is not drawn |
| Close | July's balances need a RM 272.25 adjustment for a June card purchase | The accountant enters it, with evidence |

Recommended defaults, for the owner to confirm: the separately loaded batch; a made-up `.eml` for the email; staging not
tested, and any staging reset authorised by Jonathan.

## Checks

| Check | Result |
|---|---|
| Walk 1, from a reset, on a fresh production build | Passed, 18.5 s (2.4 min with reset and build) |
| Walk 2, from a reset, same build | Passed, 12.0 s (32 s with the reset) |
| `CHAIN_WALK_BREAK=email` | Failed as it should: `BROKEN JOINT 1. The email becomes a read document` |
| `CHAIN_WALK_BREAK=statement` | Failed as it should: `BROKEN JOINT 4. The bank statement brings one matching line` |
| `npm run lint` | Passed: 0 errors, 10 warnings, none in these files; `!important` at its ceiling of 1740 |
| `npm run typecheck` | Passed |
| Four unit test files that read `package.json`, `docs` or `tests/browser` | Passed, 28 of 28 |

The two breaks ran before the check of the posted journal was added to step 3; the two passes ran on the final code.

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
4. The demo company's books differ: payables by RM 4,919.19, receivables by RM 11,682.82 and bank by RM 18,000.00. The cause
   is not confirmed.
5. `layout.spec.ts` needs accounts and documents nothing makes, so it needs a rewrite or removal.

## Not tested

- Staging, the live system, a real mailbox, a real text model, a typed sign-in, and the gate for switching a lane on.
- The full unit suite and the default `npm run test:browser`; only what is listed above.
- The walk on a phone, in the dark theme, in another browser, or by a person following the document by hand.
- Cross-company access, two people approving at once, and Kuala Lumpur midnight.
