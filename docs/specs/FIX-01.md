# FIX-01 · Support sessions on the Super Admin console

## The package (plan section 13.7, approved 17 December)

**FIX-01 · Support sessions on the Super Admin console** (M, risk: medium; frontend repository;
**approved 17 December**)
- Goal and tier: the Super Admin can open a logged session for one company, which the backend already
  requires (13.3, row 1). Moves no tier.
- Touches: `src/lib/api/client.ts` (send the header while a session is active); new
  `src/lib/api/support.service.ts`; `src/lib/api/record.service.ts`; a dialog and a banner on the Super
  Admin's company page.
- Needs: nothing new on the backend. It must be live on Vercel before the backend deploy that carries
  SEC-03.
- Done when: on a company's page the Super Admin gives a reason and a session opens; a banner shows the
  company and the time left; the header is sent only by a Super Admin and only while the session is active;
  ending the session, or its expiry, removes the header; a refusal with the code `SUPPORT_SESSION_REQUIRED`
  opens the dialog and no longer shows a broken screen; the session ID is kept in memory and not in the
  browser's storage; the record view works again.
- Measure: a browser test. Without a session the record view is refused and the dialog opens; with one it
  loads; after the session is ended it is refused again.

## The backend it calls (backend `features`, read on 18 December)

| Call | Route | Notes |
|---|---|---|
| Open | `POST /api/support-sessions` `{tenantId, reason, durationMinutes}` → 201 `{id, tenantId, tenantCode, tenantName, reason, permission, grantedAt, expiresAt, status}` | `services/routes/workspace/routes.py:102`. Super Admin only. Reason 3 to 4,000 characters after trimming, minutes 1 to 30 (default 15), company must be active (404 otherwise). Logs `SUPPORT_SESSION_GRANTED` with the reason |
| End | `DELETE /api/support-sessions/{id}` → `{id, status: "REVOKED"}` | Same file, line 129. 404 when it is no longer active. Logs `SUPPORT_SESSION_REVOKED` |
| Use | header `X-Support-Session: <id>` | `main.py:431-542`. On a Super Admin's request to `/api/documents`, `/api/records`, `/api/bank`, `/api/bank-imports`, `/api/ledger`, `/api/reports`, `/api/exports`, `/api/erp`, `/api/search`, `/api/trace` or `/api/record-amendments`: no header → 403 `SUPPORT_SESSION_REQUIRED`; unknown, expired, revoked or another admin's → 403 `SUPPORT_SESSION_INVALID`; a write other than `POST …/support-view` → 403 `SUPPORT_READ_ONLY`. Each allowed read is logged as `PRIVILEGED_FINANCIAL_READ` (path and method, no amounts) |

No route lists or reads back an open session, so a page reload loses the ID (decision 3).

## Screens and states

- **Company page** (`/admin/tenants/{id}`): an "Open support session" button in the header, or "End support
  session" while one is open for this company. The Overview tab needs no session. The Users, Processing,
  Records and Audit Logs tabs show company data: when one of them is refused, the tab shows a short
  explanation with an "Open support session" button instead of the error box, and the dialog opens. When a
  session starts, the tab loads again by itself.
- **Record pages** (`/admin/records`, `/admin/records/{id}`): the same, for the whole page.
- **Dialog** (`Modal`): the company (fixed when the page names one, otherwise a picker of active companies), the
  reason (`Field`, required, 3 to 4,000 characters), the length (15 or 30 minutes), what is logged, and a
  line when it replaces a session for another company. States: loading the companies, error (the backend's
  message), empty (no active company), opening (buttons disabled).
- **Banner** (on every Super Admin screen while a session is open): "Support session", the company, read-only,
  and the time left in minutes and seconds; "Ending soon" in words in the last minute; "Open company" when on
  another screen; "End session".
- **Expired or ended**: the header stops at once; the next refused read shows the explanation. After an expiry
  the dialog opens and says the session ended; after "End session" it does not reopen by itself.

## Decisions made while building

1. **The header goes only to the session company's screens.** A Super Admin screen that is not about that
   company (the dashboard, Processing and Users across companies) sends no header, so it never shows one
   company's documents as if they were the platform's. The client sends the header when a session is open, has
   not expired, and the screen on view is that company's page or a record page. This is stricter than "while a
   session is active" and keeps that rule.
2. **Only a Super Admin can send it.** Only `support.service.ts` opens a session, and it checks the role. The
   client drops the session on any sign-in, sign-out or account activation request, before that request leaves.
3. **Memory only.** The ID lives in one module variable. Nothing goes to `localStorage`, `sessionStorage`, a
   cookie or the URL (a unit test reads the source). A reload therefore loses the ID; the backend session then
   runs out on its own within 30 minutes. The banner's "End session" is the way to end one early.
4. **Expiry uses the server's length, not the two clocks.** The client takes `expiresAt − grantedAt` from the
   response, counts it from when the response arrives, and stops 5 seconds early, so a laptop clock that is
   off cannot keep sending an expired header.
5. **Ending clears the header first**, then asks the server. If the server does not confirm, the screen says the
   session ended here and expires on the server by itself at the end time.
6. **`SUPPORT_SESSION_INVALID`** (revoked elsewhere, expired on the server) drops the session and is handled
   like a refusal.
7. **One session at a time.** Opening one for another company ends the first.
8. **The company page no longer asks for every company's documents.** It used `/api/documents` for a count per
   company; the backend refuses that to a Super Admin outside a session, which broke the whole page. The list
   loses its Documents column, and the Overview shows the count only inside a session for that company. The
   unused audit-log request in the same loader is gone.
9. **`record.service.ts`**: the record metadata request is limited to the session's company, because the
   backend's `/api/records/metadata` filters by its `tenant_id` parameter rather than by the session.

## How it was checked

See the pull request: unit tests, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and the
browser test `tests/browser/support-session.spec.ts` with screenshots.
