# Screen brief: UI-10 Lists and records

Written on 23 December 2026 by the UI-10 builder, because the planner had not written one. It adds detail to UI-10's
row in the backend's `docs/plan/agentic_ui_ux_design.md` (7.1): Documents, Records, Exceptions, Contacts, Catalogue,
Approvals and Audit. Done when: "Each list sorts and pages on the new table". The picture beside this page is
`UI-10-wireframe.svg` (`.png`). It shows places and sizes; colours, type and radii come from the tokens of UI-02.

**Wireframe approved, 23 December 2026.** Jonathan was shown the wireframe, asked "Do you approve this UI-10 wireframe to build?" and answered "Yes, build this". The look of the built screens still needs their sign-off before the merge (section 7).

## 1. The brief

```
Screen: seven lists, used daily by an accountant and a local admin; Audit and Records also by the Super Admin.
Its one job: find the row that needs this person, in the order they choose, and act on it.
Shown first: the list in the server's order (as today), 8 rows.
A row is: one object. Sorting a header goes ascending, descending, then back to the server's order.
Actions on a row: as today.
The AI here: the "read" total on Documents and Fraud Shield warnings on Approvals, as today.
States: loading, error, empty and filtered-empty (today's sentences), content. Phone width.
Left out on purpose: server paging, saved views, multi-column sort, a row animation (no library before UAT).
```

## 2. What changes on each list

Every list gets `pageSizes` 8 / 25 / 50 (first size 8, so a list looks as today until someone changes it).

| List | Columns that sort | Not sortable, and why |
|---|---|---|
| Documents | Document, Type, Supplier / customer, Total (number), Due, Uploaded, Status | Select, Needs fixing, Action |
| Set-aside documents | Document, Type, Set aside, By | Reason, Action. Says that the newest 200 are read, when 200 came back |
| Approved records | Record, Category, Supplier, Invoice date, Total, Currency | Validation and Status (the same on every row), Action |
| Export history | Resource, Format, Rows, Status, Created | Action |
| Super Admin records (by tenant, metadata) | every column with a value | Actions |
| Exceptions | Document, What to do, Severity (by rank), Assigned to (name), Created, Status | Action |
| Contacts | Name, Type, Code, Open balance (amount), Registration no., Email, Phone, Status | |
| Catalogue lists, Products & services | every column; days, rates and prices as numbers, rate date as a date | Actions |
| Audit logs | Timestamp, User, Role, Action, Resource | Details |
| AI call audit | Date, Document, Provider / model, Seconds, Tokens, Outcome | |
| Company Approval queue | Document, Supplier / customer, Amount, Submitted | Actions |

Sorting is on the real value (number, ISO time, name), never the formatted text. Empty values go last both ways. A
total is compared as the number shown; no currency is converted.

The Audit page says above its tables: "Shows the newest 500 entries at most. Sorting and search cover only these."

## 3. Company Approval queue: cards to a table

- **Row:** tick box, ▸, document code and file link with the type, supplier or customer, amount, submitted date,
  Approve / Return / Reject.
- **▸ opens the evidence:** file name, the submitting note, every change (old → new), Open file. A real button with
  `aria-expanded`. Several rows can be open. A change of company or user closes them all.
- **Always visible under the row:** the Fraud Shield warnings with their links, and every reason it cannot be
  approved.
- **Selection:** the shared table's own, as on Approved records. The bar shows only while a row is ticked. "Select
  all (first 100)" takes the first 100 eligible rows of the searched list in the server's order, whatever the sort, as
  today. Ticks carry across pages; a new search clears them.
- **Decision note:** one box above the table, applied to the next action, as today.
- **Phone:** the columns are tick box, document and amount. Supplier and date sit under the code; the three buttons
  sit under the row. So a phone sorts by Document or Amount only.

## 4. What must not change

Who may approve (revision, checks, fraud flags, own submission); the reason a fraud override needs; every confirmation
dialog; the limit of 100; who sees what; the 15-second refresh (it keeps the sort, the page, the ticks and open rows).
No rows or ticks from one company survive a switch to another.

## 5. Build order

1. The pager at 375 px: "Rows per page" shows its whole number.
2. Sort values and page sizes: Audit, Exceptions, Contacts, Catalogue and Products, Records, Documents and Set-aside.
3. Two optional additions to the shared table (no new dependency): content under a row, and a column hidden on a phone.
4. The Approval queue.
5. Also in this pull request: long amounts in the dashboard's "Monthly summary" no longer break inside a number; FE-02's
   spec records Jonathan's answer on the call-back rule ("Keep the current rule").

## 6. Owner questions: recommended default, for the owner to confirm

1. **Which lists?** The seven, with their secondary list tabs. Left out: tables inside a detail page, the ERP registers
   the server pages, and the Super Admin approval tables.
2. **How does approval evidence show?** Compact sortable rows, evidence behind ▸, warnings and blockers always
   visible, confirmation dialogs unchanged.

## 7. For the look sign-off

Before and after at 1440 and 375, light and dark: the Approval queue (closed rows, one open, a flagged row), Documents,
and one plain list.
