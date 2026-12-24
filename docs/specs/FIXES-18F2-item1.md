# FIXES-18F2 item 1: a Super Admin's screens on the real backend

## Package

`FIXES-18F2.md`, item 3, lists what the real backend refuses a Super Admin. This repairs those screens. No backend rule changes.
Jonathan decided on 25 December 2026 that, outside a support session, a Super Admin sees each account's name, email, role and
status only. Backend pull request 192 gives that answer and is merged.

The planner approved, with conditions: Processing, Performance and Audit act like Records; the Dashboard loses only the blocks
the backend refuses; the bell does not ask for the audit log. Jonathan approves the look.

## Processing, Performance, Audit

- Without a session: "Support session needed" and the dialog that opens one. **Nothing is requested.** Records opened from the
  menu, with no company in its address, now waits in the same way. Before, it asked first and was refused.
- With one: that company's data only, and the page names the company. `supportScreenTenant` gives these pages the session's company,
  so the session is sent. The backend limits every answer to it.
- When the session ends or expires, the data leaves the screen and "Support session needed" comes back.

Processing had never shown a real answer, so three more things were wrong on it. The cards counted status names the backend does
not use ("Completed 0" beside a job that succeeded). "Time" read "undefined sec" and "Started" was empty, because the backend sends
neither: "Time" is gone and "Added" shows when the job was made. The date filter failed on the missing start date.
A company's own Processing tab uses the same table and gets the same repair.

### Added after the planner's review

- The strip "AI service: Simulated" and "Queue status: Healthy" is gone: it was fixed text that nothing checked. "Worker status"
  stays, because it asks the backend.
- "Worker status" and a job's "View" say so when the answer is refused or fails, with "Try again". An older worker answer is
  not left standing. Before, a failure showed nothing.
- The jobs table shows the first 8 characters of the job ID, so every column and "View" fit at 1440. The full ID is the
  cell's title and the heading of the job's detail. The detail's own text ran together; it is now four spaced fields.
- "AI call audit", for each role that sees it, has the same heading as other panels, with "Metadata only…" under it. The
  "AI GOVERNANCE" pill is gone.
- For a page with no company in its address the dialog says "This screen shows one company's data, so it needs a support
  session.", as the page behind it does.

## Dashboard

| Went | Stays |
|---|---|
| "Documents processed" | Active tenants, pending requests, total users |
| Performance figures | Attention needed |
| Document processing chart | Stops in force |
| AI processing status chart | |
| "Documents" and "Exceptions" in the companies table | Company, users and limit, status |

The table is now called "Tenants", and one line says where the missing figures are shown.

## Users, and a company's Users tab

- "Invited by", "Invitation date" and "Last login" are left out when the answer has none, in the table and in the View dialog.
  One line says where they are shown. No dash or "Never" stands in for them. The screen goes by the answer, not by the role.
- On a company's tab they come back inside that company's session, and go when it ends.
- "Saved filters", "Document tags" and "Workload assignments" are not drawn, and not requested, for a Super Admin: the backend
  refuses the workload and reads the other two by the user's own company, which a Super Admin does not have.
- A company admin's Users page keeps every column and panel.

Companies and a company's page needed no change.

## The bell

For a Super Admin it holds only the notifications sent to them. It counts the unread ones, and says "You have no notifications."
or "Your notifications could not be loaded." The audit log is not asked for by anyone's bell now: for the other two roles the
answer was loaded and never drawn.

## A company admin and an accountant

Their Dashboard, Performance, Audit, Users and bell were pictured before and after, at 1440 and 375, light and dark. The Dashboard
and Users show the same, apart from the banner's sky, which follows the hour. In the others only the times, the average
processing time and the audit log's own rows differ, because each run makes its data again.

## How it was checked

- `npm run test:screens`, backend `features` at `ec41691`: 12 passed. Every page opens as each role, and any refused request fails
  the test. New: Processing, Performance and Audit inside a session, after it ends and after it expires; the bell and Dashboard;
  Users outside and inside a session; a company admin's Users page; the jobs table's width; a failed worker or job answer.
- With a made-up backend: `request-person` 8, `support-session` 5, `ui09-dashboard` 39, `fix03-topbar` 13, `fixes-d1` 41,
  `fe01-agents` 13, `ui06-roles` with `ui06-shell` 21, `ui07-formats` 32, `ui03-scale` 64, all passed. Tests that expected the
  removed blocks or the bell's audit log were changed.
- After the review, run again with a made-up backend: `support-session` 5, `fix03-topbar` 13, `ui06-roles` with `ui06-shell` 21,
  `ui07-formats` 32, and also `fe11-platform-stop` 11 and `ui10` 27, all passed. The others above ran before those changes.
- `ui-baseline`: the eight Super Admin pictures are renewed: the Dashboard, and the bell's count, now unread only. So are two of
  `acc-document-review`, at 1440: they still said "MYR 4,955.50 … MYR 1,320.00", and the screen says "RM" since pull request 118.
  That text is the only difference, with one edge pixel of the assistant button in light. The other 94 passed, and
  these two pass against their new pictures.
- `npm run lint` (0 errors), `npm run typecheck`, the production build: passed. `npm test`: 899 tests, 896 passed, 3 skipped.
- Not tested: staging, and the AI features, which the set-up leaves off.

## Follow-ups, not built

- Platform-wide totals without company data: a new backend rule, so Jonathan's decision.
