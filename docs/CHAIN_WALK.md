# The chain walk: from an emailed bill to the month-end evidence

One story through the whole product, in about ten minutes by hand or half a minute by the browser test. A bill arrives by
email, an agent prepares it, a person approves it, the bank statement pays it, a person checks what the agents did
yesterday, and the month's bank reconciliation is packed as evidence and signed.

## What the walk does not prove

The set-up replaces these parts, only in a throwaway database on 127.0.0.1. Do not call the walk "end to end" without this
list.

- **How well a bill is read.** A scripted local model answers with the demo bills' known values. The email checks, the reader
  around the model and the check of each value against the page are the real ones.
- **Signing in.** The set-up issues both sessions. Reserved test addresses are never sent a sign-in code.
- **The go-live gate.** The set-up checks that the product refuses both lanes (`bill.prepare`, `bank.payment`) without
  evidence, with 409 `AGENT_POLICY_EVIDENCE`. It then switches them on by skipping that check and the fresh code. So the gate
  is there, and nothing here shows that 50 decided cases would pass it.
- **The hourly scan's timing.** The Bills agent's scan is run at once instead of on the hour.
- **The 1-in-20 spot check.** One emailed bill in twenty goes to a person instead of the agent. The set-up gives the bill an
  id that is not picked, so the walk does not fail one time in twenty.
- **Staging or the live system.** The walk runs on one machine only.
- **Email arriving.** The bill is a made-up `.eml` file given to the real intake checks. No mailbox is read.
- **The walk's own bill in a daily batch.** It is in none, as the story explains under the table.

### The evidence pack does not tie

The pack shows a difference of RM 18,000.00, and its step can still be signed. That equals the demo books' opening balance on 1 June, which the pack lists as not on the statement. The July
reconciliation completes because it uses the balances the person typed, with a RM 272.25 adjustment for a June card purchase
that is on the statement and not in the books. The walk checks that the screen shows the difference, and prints it.
Do not present this pack as a reconciliation that agrees.

## The company

It is the made-up demo company `co1` (Teduhan Senja Kopitiam Sdn. Bhd., DATA-08). Every document says SAMPLE.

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
| 7 | nobody | behind the screen | Tomorrow's batch is asked for | Nothing on the screen | No batch: a person posted the walk's bill and its payment |
| 8 | Accountant | Bank, Reconciliation, Period reconciliation | Enter July's balances, "Create period", "Complete reconciliation" | "Reconciliation completed." | The period: no statement difference, nothing unexplained |
| 9 | Accountant | Month-end | "Build pack", open it, download both files | The pack's figures, marked Reviewed | The files' hashes equal the stored ones |
| 10 | Accountant | Month-end | "Sign" the step "Bank reconciliation completed" | Done | The step is done, by this person |

**Step 6 looks at a different bill from the rest**: PL-05871, RM 225.27. The set-up loads that bill separately, lets the Bank
agent pay it by itself, and dates the payment yesterday.

**The walk's own bill never reaches a batch, today or tomorrow.** A batch holds only what an agent posted by itself, so that
a person looks at it afterwards. In this story a person posted both: the admin approved the bill in step 3 and confirmed the
payment in step 5. The walk checks this (step 7 of the test): it asks the same route for tomorrow's batch, finds none, and
checks that the admin posted both entries.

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

`npm run test:screens` uses the same settings and wipes the same database. It opens every signed-in page as each role and
checks what the backend refuses (`layout.spec.ts`), and does one real password sign-in (`columns.spec.ts`).

A failed walk starts with `BROKEN JOINT`, the step's number and its name. The steps after it do not run.

The set-up refuses any database address that is not exactly one database on 127.0.0.1 with `chain_walk` in its name, and a
backend folder with a `.env` file. The test checks each refusal first. It cannot see through a tunnel: do not forward a remote
database to 127.0.0.1. It removes keys and passwords from its environment, sends no email and calls no paid model.

## Recommended defaults, for the owner to confirm

1. The walk reviews a separately loaded, clearly labelled batch from the day before, in the same company.
2. Locally, a made-up `.eml` through the real intake checks stands for an email arriving.
3. Staging is not tested. Jonathan authorises any reset of a staging database.
