# Sidebar navigation cleanup (29 Nov 2026)

Accountant (`/workspace/*`) and local admin (`/company/*`) menu. Source: `src/components/common/layout/navigation.ts`
(entries) and `app-shell.tsx` (icons, rail behaviour); styles in `src/styles/navigation.css`.
The super admin's platform menu (`/admin/*`) is unchanged.

## Before

One unlabelled list. Icons in **bold** were used by more than one top-level entry.

| Entry | Icon | Route | Sub-items |
| --- | --- | --- | --- |
| Dashboard | LayoutDashboard | `dashboard` | |
| AI Inbox (AI on) | **ClipboardCheck** | `ai-inbox` (badge) | |
| Insights (AI on) | **ChartNoAxesCombined** | `insights` | |
| Month-end close | **ClipboardCheck** | `close` | |
| Inbox | Upload (up arrow) | → `upload` | Upload & capture, All documents, To review, Exceptions (badge), Approved records |
| Sales | ArrowDownToLine (down arrow) | → `sales?type=quotation` | Quotations, Sales orders, Delivery orders, Invoices, Credit notes, Debit notes, Payments received, Collections |
| Purchases | ArrowUpFromLine (up arrow) | → `purchases?type=bill` | Bills, Expense receipts, Supplier credit notes, Supplier debit notes, Payments made |
| Bank | Building2 | → `bank-accounts` | Bank accounts, Money in, Money out, Transfers, Reconciliation |
| Contacts | Users | `contacts` | |
| Accounting | BookOpen | → `ledger?section=accounts` | Chart of accounts, Journals, General ledger, Periods & month-end |
| Reports | **ChartNoAxesCombined** | → `reports?view=catalog` | All reports, Business summary, Financial reports, Monthly Accounting Pack, Performance evaluation |
| Admin (local admin) | **ClipboardCheck** | → `approvals` | Approval queue, Users & roles, Check rules, Audit trail, System |
| Settings | Settings2 | `settings` | |
| Help (footer) | CircleHelp | dialog | |
| Switch account (footer) | LogOut | `/login` | |

Collapsed rail: icons only, no separators, badges hidden, and hovering widened the whole menu ("peek"). The old rail
fly-out CSS was clipped by the menu's scrolling, so sub-pages could not be reached from the rail.

## After

Sections in the order an accountant works, separated by a line (no headings, so the open menu looks as before).
Every top-level icon is used once.

| Section | Entry | Icon (lucide) | Meaning | Route | Sub-items |
| --- | --- | --- | --- | --- | --- |
| Home | Dashboard | LayoutDashboard | overview | `dashboard` | |
| | AI Inbox (AI on) | Inbox | things the AI wants you to look at | `ai-inbox` (badge) | |
| Capture and review | **Documents** (was "Inbox") | FileScan | capture and review what the client sends | → `upload` | Upload & capture, All documents, To review, Exceptions (badge), Approved records |
| Sales, purchases and bank | Sales | Receipt | what the business issues | → `sales?type=quotation` | unchanged (8, incl. Collections) |
| | Purchases | ShoppingCart | what the business buys | → `purchases?type=bill` | unchanged (5) |
| | Bank | Landmark | bank accounts and cash | → `bank-accounts` | unchanged (5) |
| Books and month-end | Accounting | BookOpen | the books | → `ledger?section=accounts` | Chart of accounts, Journals, General ledger |
| | **Month-end** (new group) | CalendarCheck | close the month | → `close` | Month-end close, **Periods** (was "Periods & month-end" under Accounting) |
| Reports and insights | Reports | FileBarChart | report catalog and packs | → `reports?view=catalog` | unchanged (5) |
| | Insights (AI on) | LineChart | AI trends and commentary | `insights` | |
| Contacts | Contacts | Users | customers and suppliers | `contacts` | |
| Company admin (local admin) | Admin | ShieldCheck | approvals, users, rules, audit | → `approvals` | unchanged (5) |
| Settings | Settings | Settings2 | | `settings` | |
| footer | Help | CircleHelp | | dialog | |
| footer | Switch account | ArrowLeftRight | | `/login` | |

Names: "Inbox" → **Documents**, so the only "Inbox" is the AI Inbox. "Month-end close" now sits in a **Month-end**
group with **Periods** (the same `ledger?section=periods` page, which used to hide under Accounting as
"Periods & month-end"; the ledger page title follows). No route was added or removed; every page the old menu opened
is still in it (checked by `tests/navigation.test.ts`). Breadcrumbs follow the new names, and Catalog & products,
MyInvois preparation and My profile get their own breadcrumb title instead of "Dashboard".

## Collapsed rail

- Hover or keyboard focus shows the entry's label beside the icon (Escape hides it). Groups show their sub-pages in a
  fly-out that Tab moves into. This replaces the hover "peek" that widened the whole menu.
- Every icon link and footer button has an accessible name (with the count when there is a badge).
- Badges stay: AI Inbox on its icon; open exceptions on the Documents icon.
- Active entry keeps its highlight; sections are separated by a short line.
- The open (expanded) menu behaves as before: group chevrons, scroll memory, badges on sub-items.

## Top bar (deep-audit follow-ups, 29 Nov)

- Breadcrumb stays on one line: the company's short name (office is in the sidebar; full name on hover), shortened
  with an ellipsis if needed, so the page title is never squeezed.
- **Switch account** now signs out first (the account menu's logout) and then opens the sign-in page. It used to only
  open `/login`, leaving the session signed in.
- Ledger views the dashboard links to (`ledger?section=monthly`, `trial`) read "Accounting / Monthly ledger" or
  "Trial balance" instead of highlighting General ledger.
- The bell's number is explained in its panel and its screen-reader name, e.g. "18 unread notifications · 3 open
  exceptions" (`after-admin-topbar-bell-dark.png`).

## Screenshots

`before-*` from `origin/features` at 6fe12d1, `after-*` from this branch. 1440×1000 and 390×844, light and dark,
accountant and local admin, on Sales › Invoices with the AI Inbox mock on (`NEXT_PUBLIC_AI_INBOX_MOCK=1`) and the
browser's `/api/*` calls stubbed (demo user, 3 open exceptions, no backend).

| State | Files |
| --- | --- |
| Expanded | `{before,after}-{accountant,admin}-expanded-{light,dark}.png` |
| Collapsed | `{before,after}-{accountant,admin}-collapsed-{light,dark}.png` |
| Phone menu | `{before,after}-{accountant,admin}-mobile-{light,dark}.png` |
| Rail label on hover | `after-{accountant,admin}-collapsed-tooltip-{light,dark}.png` |
| Rail fly-out on hover | `after-{accountant,admin}-collapsed-flyout-{light,dark}.png` |
| Rail label on keyboard focus | `after-{accountant,admin}-collapsed-keyboard-{light,dark}.png` |
