# AccordAI: web app

**AccordAI** is an AI-assisted accounting workspace for small Malaysian firms. It reads supplier bills, invoices and receipts, checks every value against the page, flags fraud before anyone pays, and keeps the books up to month-end close. A person approves everything that posts.

This repository is the **Next.js web app**. The API is in [2RoR2/Accounting_Intelligence_Backend](https://github.com/2RoR2/Accounting_Intelligence_Backend), which also documents the features, measured results and architecture.

- **Live system:** https://accounting-intelligence-frontend.vercel.app/
- **Release shown at the final demo (2 Dec 2026):** tag [`v1.0-final-demo`](https://github.com/2RoR2/Accounting_Intelligence_Frontend/releases/tag/v1.0-final-demo)
- **Project:** COS40005 final-year project, Group 14, Swinburne University of Technology Sarawak, for the **Sarawak Artificial Intelligence Centre (SAIC)**

![AccordAI landing page: the calculator reveals the bill it is reading](docs/screenshots/public-site/landing-lens-hover.jpg)

## What's in the app

- **Public site:** landing page, Features, FAQ and About us (`src/features/public-site`)
- **Accountant workspace:** AI Inbox, document review beside the original page, upload and camera capture, records, bank matching, reports, month-end close, collections, Ask AccordAI (full screen with Ctrl+Shift+F)
- **Company admin workspace:** approvals, posting, users, settings, audit trail
- **Platform admin workspace:** companies, processing and performance

## Stack

Next.js (App Router), React, strict TypeScript, Tailwind CSS and Lucide icons. All data comes from the FastAPI backend through the typed services in `src/lib/api`; the frontend never replaces backend authorisation. Hosted on Vercel.

## Security

The browser never holds secrets or decides who may see what: sign-in, multi-factor codes, roles and company isolation are enforced by the backend. The app sends security headers, never stores passwords, and shows AI output only as suggestions a person confirms. The full set of AI and platform controls is described in the backend's [Security and privacy](https://github.com/2RoR2/Accounting_Intelligence_Backend#security-and-privacy) section.

## Run locally

```sh
npm install
npm run dev
```

Open http://localhost:3000. The backend must be running on `http://127.0.0.1:8000`, or set `BACKEND_URL` in `.env.local`. Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

Developer notes (integration details, validation, styling): [`docs/DEVELOPER_GUIDE.md`](docs/DEVELOPER_GUIDE.md). Screenshots of each feature: [`docs/screenshots`](docs/screenshots).

## Branches

- `main`: released code. `v1.0-final-demo` is the build shown on 2 Dec 2026.
- `features`: integration branch; Vercel builds a preview for every pull request.

## Team

| Member | Areas of work |
|---|---|
| Jonathan | Team lead; system architecture, backend and AI features; integration and hosting; evaluation and UAT (accuracy, load test, audit); demos and project management (Jira, Confluence, report templates) |
| Rachel | Cybersecurity; integration, repository and hosting (Render, Vercel); bug fixes and interface improvements |
| Angeline | UX and interface design |
| Aina | Scrum Master; validation and anomaly review |
| Aleeya | Ledger and data; Neon database |

Integration and hosting were shared by Jonathan and Rachel.

Built with the accountants at SAIC.
