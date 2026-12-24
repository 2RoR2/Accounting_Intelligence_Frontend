# FIXES-18F2 item 1: a Super Admin's screens on the real backend

## Package

`FIXES-18F2.md`, item 3, lists what the real backend refuses a Super Admin. This repairs those screens. No backend rule changes.
Jonathan decided on 25 December 2026 that, outside a support session, a Super Admin sees each account's name, email, role and
status only. Backend pull request 192 builds that answer, and this one needs it merged first.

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

## Dashboard

| Went | Stays |
|---|---|
| "Documents processed" | Active tenants, pending requests, total users |
| Performance figures | Attention needed |
| Document processing chart | Stops in force |
| AI processing status chart | |
| "Documents" and "Exceptions" in the companies table | Company, users and limit, status |

The table is now called "Tenants", and one line says where the missing figures are shown.

## The bell

For a Super Admin it holds only the notifications sent to them. It counts the unread ones, and says "You have no notifications."
or "Your notifications could not be loaded." The audit log is not asked for by anyone's bell now: for the other two roles the
answer was loaded and never drawn.

## A company admin and an accountant

Their Dashboard, Performance, Audit, Users and bell were pictured before and after, at 1440 and 375, light and dark. The Dashboard
and Users are the same to the pixel, apart from one picture whose difference is too faint to see. In the others only the times,
the average processing time and the audit log's own rows differ, because each run makes its data again.

## Follow-ups, not built

- Platform-wide totals without company data: a new backend rule, so Jonathan's decision.
- Processing shows "AI service: Simulated" and "Queue status: Healthy" as fixed text. Nothing checks either.
