/** Plan M menu shared by accountants and local admins. */
export type NavIcon =
  | "today" | "upload" | "review" | "fix" | "approve" | "bill" | "receipt" | "invoice" | "records"
  | "money-in" | "money-out" | "reconcile" | "contacts" | "accounts" | "reports" | "settings"
  | "users" | "rules" | "audit" | "system" | "profile" | "bank";
export interface NavItem {
  label: string;
  /** Second path segment, e.g. "documents" in /company/documents. */
  page: string;
  /** Optional query that pre-filters the page, e.g. "tab=purchase-bills". */
  query?: string;
  icon: NavIcon;
  count?: "exceptions" | "ai-inbox";
  /** Sub-items: the entry becomes an expandable group (it has no page of its own). */
  children?: NavItem[];
}
export interface NavSection { label: string; items: NavItem[] }

const leaf = (label: string, page: string, query?: string, extra: Partial<NavItem> = {}): NavItem =>
  ({ label, page, query, icon: "review", ...extra });

const SECTIONS: NavSection[] = [
  { label: "", items: [
    { label: "Dashboard", page: "dashboard", icon: "today" },
    // Month-end close assistant (works with AI_ASSIST off; its AI checks then show as off).
    { label: "Month-end close", page: "close", icon: "approve" },
    // Plan M3: what KNT receives is captured here; what it issues is typed under Sales.
    { label: "Inbox", page: "upload", icon: "upload", children: [
      leaf("Upload & capture", "upload"),
      leaf("All documents", "documents"),
      leaf("To review", "documents", "lane=to-review"),
      leaf("Exceptions", "exceptions", undefined, { count: "exceptions" }),
      leaf("Approved records", "records"),
    ] },
    { label: "Sales", page: "sales", icon: "invoice", children: [
      leaf("Quotations", "sales", "type=quotation"),
      leaf("Sales orders", "sales", "type=sales-order"),
      leaf("Delivery orders", "sales", "type=delivery-order"),
      leaf("Invoices", "sales", "type=invoice"),
      leaf("Credit notes", "sales", "type=credit-note"),
      leaf("Debit notes", "sales", "type=debit-note"),
      leaf("Payments received", "sales", "type=payment"),
      // Collections assistant: overdue customers, reminder drafts to copy, promises to pay, batch statements.
      leaf("Collections", "collections"),
    ] },
    { label: "Purchases", page: "purchases", icon: "bill", children: [
      leaf("Bills", "purchases", "type=bill"),
      leaf("Expense receipts", "documents", "tab=receipts"),
      leaf("Supplier credit notes", "purchases", "type=purchase-credit-note"),
      leaf("Supplier debit notes", "purchases", "type=purchase-debit-note"),
      leaf("Payments made", "purchases", "type=purchase-payment"),
    ] },
    { label: "Bank", page: "bank-accounts", icon: "bank", children: [
      leaf("Bank accounts", "bank-accounts"),
      leaf("Money in", "money-in"),
      leaf("Money out", "money-out"),
      leaf("Transfers", "bank-entries", "type=bank-transfer"),
      leaf("Reconciliation", "reconciliation"),
    ] },
    { label: "Contacts", page: "contacts", icon: "contacts" },
    { label: "Accounting", page: "ledger", icon: "accounts", children: [
      leaf("Chart of accounts", "ledger", "section=accounts"),
      leaf("Journals", "ledger", "section=journals"),
      leaf("General ledger", "ledger", "section=general"),
      leaf("Periods & month-end", "ledger", "section=periods"),
    ] },
    { label: "Reports", page: "reports", icon: "reports", children: [
      leaf("All reports", "reports", "view=catalog"),
      leaf("Business summary", "reports", "view=business-summary"),
      leaf("Financial reports", "reports"),
      leaf("Monthly Accounting Pack", "reports", "view=month-pack"),
      leaf("Performance evaluation", "evaluation"),
    ] },
    { label: "Settings", page: "settings", icon: "settings" },
  ] },
];

/**
 * The local admin's own jobs (24 Nov demo: the admin could not find where to approve). Shown only to LOCAL_ADMIN;
 * every page here is refused to accountants by the routes and the backend.
 */
const ADMIN_ITEM: NavItem = { label: "Admin", page: "approvals", icon: "approve", children: [
  leaf("Approval queue", "approvals"),
  leaf("Users & roles", "users"),
  leaf("Check rules", "validation-rules"),
  leaf("Audit trail", "audit"),
  leaf("System", "system"),
] };

/**
 * AI Inbox and Insights (AI features F2/F3/F4). Shown only when the assistant is on (`ai`): the backend answers 403
 * for both when AI_ASSIST is off. The Insights pages live under `insights` in both areas.
 */
const AI_ITEMS: NavItem[] = [
  { label: "AI Inbox", page: "ai-inbox", icon: "approve", count: "ai-inbox" },
  { label: "Insights", page: "insights", icon: "reports" },
];

export function jobNavigation(role?: string, ai = false): NavSection[] {
  if (role !== "LOCAL_ADMIN" && !ai) return SECTIONS;
  const [main] = SECTIONS;
  // The AI links sit right under Dashboard.
  let items = ai ? [main.items[0], ...AI_ITEMS, ...main.items.slice(1)] : main.items;
  if (role === "LOCAL_ADMIN") {
    const settings = items.length - 1; // Admin sits just above Settings
    items = [...items.slice(0, settings), ADMIN_ITEM, ...items.slice(settings)];
  }
  return [{ ...main, items }];
}

/** Every entry that opens a page: plain items and sub-items (groups themselves are not links). */
export const navLeaves = (sections: NavSection[]) =>
  sections.flatMap((section) => section.items.flatMap((item) => item.children ?? [item]));

export const navHref = (prefix: string, item: NavItem) => `/${prefix}/${item.page}${item.query ? `?${item.query}` : ""}`;

/** Match the selected view, including older URLs for the review and ledger pages. */
export function activeNavItem(sections: NavSection[], page: string, search: URLSearchParams | string = ""): NavItem | undefined {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const leaves = navLeaves(sections);
  const items = leaves.filter((item) => item.page === page || (page === "today" && item.page === "dashboard"));
  const matches = (item: NavItem) => [...new URLSearchParams(item.query ?? "")].every(([key, value]) => params.get(key) === value);
  if (page === "documents") {
    // One page, several lists: the review lanes belong to To review (Needs fixing is Exceptions), every type tab to All documents.
    const lane = params.get("lane");
    if (lane === "needs-fixing") return leaves.find((item) => item.page === "exceptions");
    if (lane) return leaves.find((item) => item.query === "lane=to-review");
    return items.find((item) => item.query && matches(item)) ?? items.find((item) => !item.query);
  }
  // A report opened from the catalog (`view=trial-balance`, ...) belongs to All reports, not Financial reports.
  if (page === "reports" && params.get("view") && !items.some((item) => item.query && matches(item))) {
    return items.find((item) => item.query === "view=catalog");
  }
  const exact = items.find((item) => item.query && matches(item)) ?? items.find((item) => !item.query);
  if (exact) return exact;
  if (page === "ledger") return items.find((item) => item.query === "section=general");
  if (page === "sales") return items.find((item) => item.query === "type=invoice");
  if (page === "approvals") return leaves.find((item) => item.query === "lane=to-review");
  return items[0];
}

/** The group that holds an entry (for opening it and for the breadcrumb). */
export const navParent = (sections: NavSection[], item: NavItem | undefined) =>
  item ? sections.flatMap((section) => section.items).find((parent) => parent.children?.includes(item)) : undefined;
