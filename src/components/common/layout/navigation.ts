/**
 * The menu shared by accountants and local admins, in the order an accountant works (29 Nov nav cleanup):
 * Home · Capture and review · Sales, purchases and bank · Books and month-end · Reports and insights · Contacts
 * · (Company admin) · Settings. Each section is drawn with a separator; on the collapsed rail every top-level entry
 * is one icon, so each icon below means one thing and no two top-level entries share an icon.
 */
export type NavIcon =
  | "dashboard" | "ai-inbox" | "documents" | "sales" | "purchases" | "bank" | "accounting" | "month-end"
  | "reports" | "insights" | "contacts" | "admin" | "settings" | "agents";
export interface NavItem {
  label: string;
  /** Second path segment, e.g. "documents" in /company/documents. */
  page: string;
  /** Optional query that pre-filters the page, e.g. "tab=purchase-bills". */
  query?: string;
  /** Top-level entries only: sub-items are text links inside their group. */
  icon?: NavIcon;
  count?: "exceptions" | "ai-inbox";
  /** Sub-items: the entry becomes an expandable group (its own link opens the first sub-item). */
  children?: NavItem[];
}
/** `label` names the section for screen readers (the rail and the menu show a separator, not a heading). */
export interface NavSection { label: string; items: NavItem[] }

const leaf = (label: string, page: string, query?: string, extra: Partial<NavItem> = {}): NavItem =>
  ({ label, page, query, ...extra });

const DASHBOARD: NavItem = { label: "Dashboard", page: "dashboard", icon: "dashboard" };
// Plan M3: what the client sends is captured and reviewed here; what it issues is typed under Sales.
// Named "Documents" (it was "Inbox") so it is not confused with the AI Inbox next to it.
const DOCUMENTS: NavItem = { label: "Documents", page: "upload", icon: "documents", children: [
  leaf("Upload & capture", "upload"),
  leaf("All documents", "documents"),
  leaf("To review", "documents", "lane=to-review"),
  leaf("Exceptions", "exceptions", undefined, { count: "exceptions" }),
  leaf("Approved records", "records"),
] };
const SALES: NavItem = { label: "Sales", page: "sales", icon: "sales", children: [
  leaf("Quotations", "sales", "type=quotation"),
  leaf("Sales orders", "sales", "type=sales-order"),
  leaf("Delivery orders", "sales", "type=delivery-order"),
  leaf("Invoices", "sales", "type=invoice"),
  leaf("Credit notes", "sales", "type=credit-note"),
  leaf("Debit notes", "sales", "type=debit-note"),
  leaf("Payments received", "sales", "type=payment"),
  // Collections assistant: overdue customers, reminder drafts to copy, promises to pay, batch statements.
  leaf("Collections", "collections"),
] };
const PURCHASES: NavItem = { label: "Purchases", page: "purchases", icon: "purchases", children: [
  leaf("Bills", "purchases", "type=bill"),
  leaf("Expense receipts", "documents", "tab=receipts"),
  leaf("Supplier credit notes", "purchases", "type=purchase-credit-note"),
  leaf("Supplier debit notes", "purchases", "type=purchase-debit-note"),
  leaf("Payments made", "purchases", "type=purchase-payment"),
] };
const BANK: NavItem = { label: "Bank", page: "bank-accounts", icon: "bank", children: [
  leaf("Bank accounts", "bank-accounts"),
  leaf("Money in", "money-in"),
  leaf("Money out", "money-out"),
  leaf("Transfers", "bank-entries", "type=bank-transfer"),
  leaf("Reconciliation", "reconciliation"),
] };
const ACCOUNTING: NavItem = { label: "Accounting", page: "ledger", icon: "accounting", children: [
  leaf("Chart of accounts", "ledger", "section=accounts"),
  leaf("Journals", "ledger", "section=journals"),
  leaf("General ledger", "ledger", "section=general"),
] };
// Month-end close assistant (works with AI_ASSIST off; its AI checks then show as off) and the period locks.
const MONTH_END: NavItem = { label: "Month-end", page: "close", icon: "month-end", children: [
  leaf("Month-end close", "close"),
  leaf("Periods", "ledger", "section=periods"),
] };
const REPORTS: NavItem = { label: "Reports", page: "reports", icon: "reports", children: [
  leaf("All reports", "reports", "view=catalog"),
  leaf("Business summary", "reports", "view=business-summary"),
  leaf("Monthly Accounting Pack", "reports", "view=month-pack"),
  leaf("Performance evaluation", "evaluation"),
] };

/**
 * FE-01: the agent console, for the local admin and the accountant whether or not the assistant is on (the agent
 * routes do not depend on AI_ASSIST). Read-only: it shows what agents proposed and why.
 */
const AGENTS: NavItem = { label: "Agents", page: "agents", icon: "agents" };

const SECTIONS: NavSection[] = [
  { label: "Home", items: [DASHBOARD, AGENTS] },
  { label: "Capture and review", items: [DOCUMENTS] },
  { label: "Sales, purchases and bank", items: [SALES, PURCHASES, BANK] },
  { label: "Books and month-end", items: [ACCOUNTING, MONTH_END] },
  { label: "Reports and insights", items: [REPORTS] },
  { label: "Contacts", items: [{ label: "Contacts", page: "contacts", icon: "contacts" }] },
  { label: "Settings", items: [{ label: "Settings", page: "settings", icon: "settings" }] },
];

/**
 * The local admin's own jobs (24 Nov demo: the admin could not find where to approve). Shown only to LOCAL_ADMIN;
 * every page here is refused to accountants by the routes and the backend.
 */
const ADMIN_SECTION: NavSection = { label: "Company admin", items: [{ label: "Admin", page: "approvals", icon: "admin", children: [
  leaf("Approval queue", "approvals"),
  leaf("Users & roles", "users"),
  leaf("Check rules", "validation-rules"),
  leaf("Audit trail", "audit"),
  leaf("System", "system"),
] }] };

/**
 * AI Inbox and Insights (AI features F2/F3/F4). Shown only when the assistant is on (`ai`): the backend answers 403
 * for both when AI_ASSIST is off. The Insights pages live under `insights` in both areas.
 */
const AI_INBOX: NavItem = { label: "AI Inbox", page: "ai-inbox", icon: "ai-inbox", count: "ai-inbox" };
const INSIGHTS: NavItem = { label: "Insights", page: "insights", icon: "insights" };

export function jobNavigation(role?: string, ai = false): NavSection[] {
  if (role !== "LOCAL_ADMIN" && !ai) return SECTIONS;
  const sections = SECTIONS.map((section) => {
    // AI Inbox sits right under Dashboard (Agents after it); Insights right after Reports.
    if (ai && section.label === "Home") return { ...section, items: [DASHBOARD, AI_INBOX, ...section.items.slice(1)] };
    if (ai && section.label === "Reports and insights") return { ...section, items: [...section.items, INSIGHTS] };
    return section;
  });
  // Company admin sits just above Settings.
  if (role === "LOCAL_ADMIN") sections.splice(sections.length - 1, 0, ADMIN_SECTION);
  return sections;
}

/** Every top-level entry (plain links and groups), in menu order. */
export const navTopLevel = (sections: NavSection[]) => sections.flatMap((section) => section.items);

/** Every entry that opens a page: plain items and sub-items (groups themselves are not links). */
export const navLeaves = (sections: NavSection[]) =>
  navTopLevel(sections).flatMap((item) => item.children ?? [item]);

export const navHref = (prefix: string, item: NavItem) => `/${prefix}/${item.page}${item.query ? `?${item.query}` : ""}`;

/** Match the selected view, including older URLs for the review and ledger pages. */
export function activeNavItem(sections: NavSection[], page: string, search: URLSearchParams | string = ""): NavItem | undefined {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const leaves = navLeaves(sections);
  const items = leaves.filter((item) => item.page === page || (page === "today" && item.page === "dashboard"));
  const matches = (item: NavItem) => [...new URLSearchParams(item.query ?? "")].every(([key, value]) => params.get(key) === value);
  if (page === "documents") {
    // One page, several lists: every review lane (Needs fixing too: it lists documents, audit R7) belongs to To review,
    // every type tab to All documents. Exceptions is its own page and list.
    const lane = params.get("lane");
    if (lane) return leaves.find((item) => item.query === "lane=to-review");
    return items.find((item) => item.query && matches(item)) ?? items.find((item) => !item.query);
  }
  // Every report is a catalog page (audit R2): a report view, or an old bare /reports URL, belongs to All reports.
  if (page === "reports" && !items.some((item) => item.query && matches(item))) {
    return items.find((item) => item.query === "view=catalog");
  }
  const exact = items.find((item) => item.query && matches(item)) ?? items.find((item) => !item.query);
  if (exact) return exact;
  // Ledger views opened from the dashboard (monthly ledger, trial balance, ...) have no menu entry of their own:
  // nothing is highlighted and the shell's breadcrumb names the view. A bare /ledger is the General ledger.
  if (page === "ledger") return params.get("section") ? undefined : items.find((item) => item.query === "section=general");
  if (page === "sales") return items.find((item) => item.query === "type=invoice");
  if (page === "approvals") return leaves.find((item) => item.query === "lane=to-review");
  return items[0];
}

/** The group that holds an entry (for opening it and for the breadcrumb). */
export const navParent = (sections: NavSection[], item: NavItem | undefined) =>
  item ? navTopLevel(sections).find((parent) => parent.children?.includes(item)) : undefined;
