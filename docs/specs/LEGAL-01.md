# LEGAL-01 · Privacy notice and terms pages

## The package (backend `docs/plan/agentic_ai_brainstorm.md`, approved 17 December 2026)

> **LEGAL-01 · Privacy notice and terms pages** (S, risk: low; frontend repository)
> - Goal and tier: a tester, and later a customer, can read what the system does with their data. Moves no tier.
> - Touches: two new public pages; `src/features/public-site/site-chrome.tsx` (the two links); the notice text in
>   English and Bahasa Malaysia as content files.
> - Needs: GOV-01's policy for the facts; FIX-02 merged first. The wording is approved by Jonathan, and by SAIC
>   before a launch.
> - Done when: the notice covers what the Act lists: the data, the purposes, its source, the rights of access and
>   correction with a contact, who receives it (the hosts and the model provider among them), the choices a person
>   has, and whether giving the data is required `[196]`; it exists in both languages; the UAT version says that
>   the system holds demo data and that real documents must not be uploaded; the sign-in page links to it.
> - Not in it: a stored record of who accepted which version. That needs a backend change and is on the launch
>   list.
> - Measure: both links open; a browser test finds both language versions.

`[196]` is the Personal Data Protection Act 2010 (Act 709), reprint as at 15 September 2026. Section 7(1) (the
notice and choice principle) lists what a notice must say:
- that data is being processed, and a description of it;
- the purposes;
- any information on its source;
- the right to request access and correction, with a contact;
- the classes of third parties it is disclosed to;
- the choices and means for limiting processing;
- whether giving it is obligatory or voluntary, and what happens if it is not given.

Section 7(3) asks for the notice in the national language and English.

## What is built

- **Two pages.**
  - `/privacy` is the privacy notice.
  - `/terms` is the terms of use for the test version.
  - Each page shows the English text and then the Bahasa Malaysia text. Each language is in its own
    `<article lang="…">` with an anchor (`#en`, `#ms`), and a language switch at the top jumps between them.
- **Content files.** The text lives in `src/features/public-site/legal/privacy-notice.ts` and `terms-of-use.ts`.
  Each holds one object per language, with the same sections in the same order. `legal-page.tsx` renders them.
- **UAT warning.** Each page opens with it: the system holds demo data, so do not upload real documents.
- **Links.** The full footer's `Privacy · Terms` text becomes two links. The sign-in page gets a "Privacy notice ·
  Terms of use" line under the form.

## The facts, and where each was checked

Each statement in the notice describes what the product does today. Sources are on the backend's
`origin/features`.

| Statement | Source |
|---|---|
| Account data held: name, email, role, company, status, who invited the user and when, and the last sign-in. The password is stored as a hash and the authenticator secret is stored encrypted | `database/PostgreSQL Database schema.sql`: tables `users`, `auth_tokens` and `mfa_backup_codes`, column `totp_secret_enc` |
| Each sign-in and recovery event is recorded with its time, outcome and network address. An email that matches no account is kept only as a 12-character keyed hash | `security/events.py` (module docstring and `record`) |
| Activity is written to an append-only audit log with the user's name | schema: `audit_logs` and trigger `audit_logs_append_only` |
| Company registration requests hold the company name, registration number, contact name and contact email, an optional phone number, staff emails and notes | schema: `company_requests` (`phone` and `notes` can be empty) |
| Uploaded files go to an S3-compatible bucket | `docs/ARCHITECTURE.md`, "Two repositories, five hosts"; `render.yaml`, `S3_BUCKET` |
| Email (sign-in codes, invitations and password resets) goes through Brevo in the hosted set-up | `docs/ARCHITECTURE.md`; `docs/DEPLOY_UAT.md` section 2 ("The Blueprint selects Brevo") |
| The backend runs on Render in Singapore, and the database is on Neon in the same region | `render.yaml`: `region: singapore`, and the comment "Same region as the Neon database (aws-ap-southeast-1)" |
| The frontend is hosted on Vercel | `docs/ARCHITECTURE.md` |
| The model provider is Groq, with the model `openai/gpt-oss-120b`. Only masked text is sent, and scans are read on the server | `render.yaml`: `AI_BASE_URL`, `AI_MODEL`, and `AI_PROVIDERS: custom` with every other provider empty; `docs/ARCHITECTURE.md`, "masked text only"; GOV-01 R4.3 |
| Emails, phone numbers, NRIC numbers, and card and account numbers are masked before the model. Names, addresses, registration and tax numbers, and amounts are not | GOV-01 (`docs/AI_USE_AND_SECURITY_POLICY.md`) R4.3 and R4.4; `services/extraction/lite/privacy.py` |
| The product does not store Ask AccordAI questions. Groq may keep requests for up to 30 days unless zero data retention is on | GOV-01 R4.5 and open question Q6 |
| Documents and records are kept for seven years, and so is the audit log. No deletion job exists yet | GOV-01 R4.7 and R4.8 |
| A person approves every posting. The product never calculates or files tax and never starts a payment | GOV-01 R5.2 and R5.3 |
| A user can be disabled but not deleted | GOV-01; `users.status` includes `disabled`, and no route or query in `services/routes` or `main.py` deletes a user or a company |
| There are no product analytics or advertising trackers | GOV-01 recipients inventory |
| The client company is treated as the data controller for its documents (still to be confirmed) | GOV-01 R3.1 and open question Q4 |
| People have the right of access (s.30) and correction (s.34), answered within 21 days (s.31 and s.35) | Act 709 `[196]` |

## Placeholders for Jonathan

Each placeholder shows on the page as highlighted `[To confirm: …]` text. They are also listed here so none is
forgotten:

1. The operator's legal name and registration number.
2. The operator's postal address.
3. The effective date of each page.
4. The data protection officer, if one is appointed.
5. Which party is the data user for documents and records (GOV-01 Q4, to settle with SAIC).
6. The file storage provider's name, and where Vercel, that provider and Brevo process data (GOV-01 Q10).
7. Whether Groq's zero data retention is on (GOV-01 Q6).
8. How long server logs are kept (GOV-01 R4.6), and how data is deleted at the end of its period (R4.7).
9. For the terms: liability, governing law, and which language prevails if the two texts differ.

## Decisions

1. **One page per document, with both languages on it.**
   - `/privacy` and `/terms` each carry the English and the Bahasa Malaysia text with `lang` set, and a switch
     that jumps between them.
   - This keeps the pages static and needs no language routing. A reader of either language finds the other at
     once.
   - The alternative was separate `/ms` routes, which would add two more pages for the same content.
2. **Content as TypeScript objects, not Markdown.** No Markdown package is installed, and the package rules
   forbid adding one. A plain object per language keeps the sections parallel, and a unit test checks that both
   languages have the same sections.
3. **The wording is marked as a draft.** The plan requires approval by Jonathan, and by SAIC before launch, so
   each page says that the wording has not yet been approved.
4. **The Bahasa Malaysia text is the builder's draft translation.** A fluent speaker needs to review it before
   approval, and the pull request lists this.
5. **Only the hosted configuration is described.**
   - The code can call other model providers (Gemini, Qwen, OpenRouter and Ollama), but `render.yaml` switches on
     only Groq.
   - The notice names Groq and says it will be updated before another provider is used.
6. **A location is given only where a file states it.**
   - `render.yaml` puts Render and Neon in Singapore.
   - No file states a location for Vercel, the storage provider or Brevo, so each of those is a placeholder.
7. **The terms invent no legal terms.**
   - They describe the test service, acceptable use and AI suggestions.
   - The liability, governing-law and prevailing-language clauses are placeholders.
8. **No acceptance record and no checkbox.** The plan leaves a stored record of acceptance to the launch list, so
   the sign-in page only links to the two pages and claims no agreement.
9. **The public site stays light.**
   - The pages use the public site's own `ps-*` styles. Like the rest of the public site (see the top comment in
     `public-site.css`), they are light in both themes.
   - New rules use only `--ps-*` variables and design tokens.
10. **`CONTACT_EMAIL` is the contact for requests**, as the coordinator asked. The pages render it from the
    constant; it is not copied into the content files.

11. **Links meet 4.5:1 contrast.**
    - Links inside the legal text use `--ps-blue-ink`. The public site's default link blue measures just under
      4.5:1 on its page background (axe).
    - On the sign-in page, the two new links take `--color-brand` through one rule in `landing.css`
      (`a.form-legal-link`). The existing `.form-bottom a` colour already fails axe there, so new links in that
      colour would have raised the sign-in screen's axe count above its UI-01 ceiling (7 elements against 5).
12. **Four sign-in reference images were updated, and nothing else.** The sign-in form column is vertically
    centred, so the added line moves every form element up by about half a line (17 px). Playwright's diff shows
    only the form column moving; the right-hand panel and the page around it are unchanged. The footer links do not
    touch any reference image, because the landing reference shows the first viewport only and the footer is below
    it.

## How it was checked

All commands ran on Windows, from this worktree, against `origin/features` at a86b0fd plus this branch.

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 21 warnings (the same 21 as on `features`; none in a changed line). `!important` 1771, at the ceiling |
| `npm run typecheck` | passes |
| `npm test` | 715 tests: 712 pass, 3 skipped, 0 fail. `tests/legal-pages.test.ts` adds 8 |
| `npm run build` | passes. `/privacy` and `/terms` are static, 224 B each, with 118 kB first-load JS |
| `npm run metrics` | every guarded count at its ceiling, none above. First-load JS unchanged (`/` 154 kB, `/login` 410 kB) |
| `npm run audit:check` | 7 advisories, all 7 carried. No new or expired advisory |
| `npm run test:baseline` | 96 passed, after updating the four `public-sign-in` images (decision 12). Before that update: 91 passed, 4 failed on the moved form, and 1 failed on the axe count, which decision 11 fixed |
| `npx playwright test -c tests/browser/legal-pages.config.ts` | 5 passed, and the screenshot test is skipped unless `LEGAL01_SHOTS=1` is set |
| the same spec under the default config | 6 skipped, so `npm run test:browser` gains no failure |

The browser spec checks the following:
- Each page has an `article[lang="en"]` and an `article[lang="ms"]`, with headings in both languages.
- The UAT warning is there in both languages, and the placeholders are marked.
- The language switch jumps to `#ms`.
- The privacy notice gives a `mailto:` contact under the access-and-correction section in both languages.
- The full footer's Privacy and Terms links open the pages, and so do the sign-in page's two links.
- axe reports no WCAG 2.2 A/AA violation, with the nav left out of the scan (see the next list).

Not covered:
- **The nav's "Register company" button.** It is white on `--ps-blue` (about 3.9:1). It is shared by every public
  page and is not in this package, so the axe scan leaves `.ps-nav` out. It is a follow-up.
- **No phone and no browser other than Playwright's Chrome.**
- **No review of the Bahasa Malaysia text by a fluent speaker.**
- **No legal review.**
- **Vercel's preview build is not checked here.**

Screenshots are in `docs/screenshots/legal-01/`:
- the top of each page, in English and in Bahasa Malaysia, in light and dark at 375 and 1440 pixels;
- the sign-in page in the same four combinations;
- the full footer at 1440 pixels.

The dark images match the light ones, because the public site is light-only.
