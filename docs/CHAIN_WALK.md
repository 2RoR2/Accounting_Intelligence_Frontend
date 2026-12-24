# The chain walk: from an emailed bill to the month-end evidence

One story through the whole product, in about ten minutes by hand or half a minute by the browser test. A bill arrives by
email, an agent prepares it, a person approves it, the bank statement pays it, a person checks what the agents did
yesterday, and the month's bank reconciliation is packed as evidence and signed.

The company is the made-up demo company `co1` (Teduhan Senja Kopitiam Sdn. Bhd., DATA-08). Every document says SAMPLE.

## The story, step by step

"Admin" is a local admin of the company. "Accountant" is an accountant of the same company.

| | Who | Where | What to do | What you see | The record behind it |
|---|---|---|---|---|---|
| 1 | nobody | Documents | A supplier's bill is emailed to the company's intake address | The bill MP-04151 is there, read, with its fields | The document, filed as a supplier invoice |
| 2 | Admin | Agents page, To approve | Find the bill | The Bills agent asks for approval: RM 757.71, with its checks | One waiting proposal, made by the Bills agent |
| 3 | Admin | the same row, Review | Read the page and the journal, then "Approve and post" | "Approved and posted." | The proposal is executed, with one balanced journal of RM 757.71 |
| 4 | Accountant | Bank, Reconciliation | "Upload bank statement", "Preview rows", "Confirm import" | One row imported and one exact match to review | The bank line, with this bill as its only suggested match |
| 5 | Admin | the bank line, "Open review" | "Confirm and post payment" | The payment journal | The bank account in the ledger falls by RM 757.71 |
| 6 | Accountant | Agents page, Daily batch | Open the payment the Bank agent made yesterday, "Fine", then "Mark batch reviewed" | "Batch reviewed." | The batch is closed, with this person's verdict |
| 7 | Accountant | Bank, Reconciliation, Period reconciliation | Enter July's balances, "Create period", "Complete reconciliation" | "Reconciliation completed." | The period: no statement difference, nothing unexplained |
| 8 | Accountant | Month-end | "Build pack", open it, download both files | The pack's figures, marked Reviewed | The files' hashes equal the stored ones |
| 9 | Accountant | Month-end | "Sign" the step "Bank reconciliation completed" | Done | The step is done, by this person |

Step 6 looks at a different bill from the rest: PL-05871, RM 225.27. An agent's work is checked the day after, so the
walk's own bill cannot be in yesterday's batch. The set-up makes that payment and dates it yesterday.

## Run it

You need PostgreSQL on this machine, the backend's virtual environment, and a clean checkout of the backend (a worktree
will do) **without a `.env` file**. Make an empty database whose name contains `chain_walk`. **Every run wipes it.**

```powershell
$env:CHAIN_WALK_BACKEND = "C:\path\to\a\clean\backend\checkout"
$env:CHAIN_WALK_PYTHON = "C:\path\to\the\backend\.venv\Scripts\python.exe"
$env:CHAIN_WALK_DATABASE_URL = "postgresql://postgres:local@127.0.0.1:5432/chain_walk"
npm run test:chain
```

The command resets the company, prepares yesterday's batch, starts the backend on port 8120 and a stand-in for the text
model on 8121, builds the frontend, serves it on 3120 and walks. It prints the time of each step.

- `CHAIN_WALK_BUILT=1` reuses the last build. Use it only when nothing under `src` changed.
- `CHAIN_WALK_BREAK=email` or `CHAIN_WALK_BREAK=statement` breaks one joint on purpose, to see how a failure reads.
- `CHAIN_WALK_PORT`, `CHAIN_WALK_API_PORT` and `CHAIN_WALK_MODEL_PORT` move the ports.
- The build rewrites `next-env.d.ts` and `tsconfig.json`. Restore both before you commit.

A failed walk starts with `BROKEN JOINT`, the step's number and its name. The steps after it do not run.

The set-up refuses a database on another machine, a database name without `chain_walk`, and a backend folder with a `.env`
file. It removes keys and passwords from its environment, sends no email and calls no paid model.

## What the walk does not prove

The set-up replaces these parts, only in the throwaway database:

- **How well a bill is read.** The text model is a script that answers with the demo bills' known values. The email checks,
  the reader around the model and the check of each value against the page are the real ones.
- **Email arriving.** The bill is a made-up `.eml` file given to the real intake checks. No mailbox is read.
- **Switching an agent on.** The two lanes used (`bill.prepare`, `bank.payment`) are switched on without the 50 decided
  cases and the fresh sign-in code the product asks for.
- **Signing in.** The set-up issues both sessions. Reserved test addresses are never sent a sign-in code.
- **The spot check.** One emailed bill in twenty goes to a person instead of the agent. The set-up gives the bill an id
  that is not picked, so the walk does not fail one time in twenty.
- **The hourly timer.** The Bills agent's scan is run at once instead of on the hour.
- **Staging or the live system.** The walk runs on one machine only.

**The evidence pack does not tie, and nothing stops the step from being signed.** The pack shows a difference of
RM 18,000.00. That equals the demo books' opening balance on 1 June, which the pack lists as not on the statement. The July
reconciliation completes because it uses the balances the person typed, with a RM 272.25 adjustment for a June card purchase
that is on the statement and not in the books. The walk checks that the screen shows the difference, and prints it.
Do not present this pack as a reconciliation that agrees.

## Recommended defaults, for the owner to confirm

1. The walk reviews a separately loaded, clearly labelled batch from the day before, in the same company.
2. Locally, a made-up `.eml` through the real intake checks stands for an email arriving.
3. Staging is not tested. Jonathan authorises any reset of a staging database.
