# RBAC-05 request form · a company admin asks the platform to add a person

Round 17, frontend only. Approved by the owner on 23 December ("Yes, add the form").

## Package text (brief `r17-REQUEST-FORM.md`)

RBAC-05 (backend `docs/specs/RBAC-05.md`) lets the Super Admin add a person to a company only after an active admin of
that company asked for exactly that address and role. No screen could ask. Build:

1. On the Company Admin's Users page, a "Request a person" button beside "Invite accountant", opening a dialog with
   company email, role (Company Admin first, or Accountant) and reason (all required, reason up to 2,000 characters).
   It sends `POST /api/users/add-requests`. On success it says until when the request is good, and that the same email
   and role must be used.
2. On 403 `STEP_UP_REQUIRED`, FE-02's prompt (`useFreshCode`), then the request again, keeping what was typed.
3. In the Super Admin's "Add user" dialog, say that the company's admin must ask first, except for a company's first
   admin. On 409 `COMPANY_REQUEST_REQUIRED`, show the backend's message and keep what was typed.

Not in this package: a list of open requests, disabling an admin, any backend change.

## Decisions made while building

- The success message replaces the form inside the dialog, with a "Done" button, so it stays until read. It names the
  address, the role and the time in Malaysia time.
- Refusals and a cancelled code prompt show above the dialog's buttons, in the backend's own words.
- The button stays enabled when the account limit is reached: asking takes no seat, and the backend does not refuse it.
- The Super Admin's note says "only a company's first Company Admin needs no request". The backend's exception is for
  a `local_admin` while the company has no active one, none who ever activated, and no open invitation.
- The address and the reason live in the dialog's own fields; nothing logs or stores them or the code.
- `tests/browser/request-person.config.ts` is one file more than the brief's list: the spec needs its own production
  server, as other packages' browser specs do.

## How it was checked

- `tests/request-person.test.ts`: what is sent for each role, that nobody but a company admin sends it, and that
  refusals keep the backend's message and code.
- `tests/browser/request-person.spec.ts` (made-up backend, synthetic data):
  `npx playwright test -c tests/browser/request-person.config.ts`. Both roles, the Super Admin's refused then
  accepted add, 409 and both 422 refusals, code cancelled, wrong and right, and the keyboard walk with an
  accessibility scan at 1440 and 375, light and dark.
- `npm run lint`, `typecheck`, `test`, `build`, `metrics`.

## Not tested

- A real backend: `STEP_UP_REQUIRED` and the refusals come from the made-up one, written from the backend's code.
- A screen reader, and browsers other than Chrome.
- The default browser suite was not run. The committed `admin-users` pictures of `ui-baseline.spec.ts` were not
  retaken; they show the page without the new button.

## Follow-ups

- Field labels in every dialog are 3.15:1 against white in the light theme (the shared `.field` style; "Invite
  accountant" has the same). The accessibility scan leaves them out.
- At 375 pixels a long dialog title ("Add user to …") runs under the close button (shared `Modal` heading).
- Open requests are not listed anywhere until FE-10.
