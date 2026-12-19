/**
 * Synthetic API answers for the UI-01 baseline (business): /api/erp/*, /api/ledger/accounts, /api/settings*, /api/users,
 * /api/tenants, /api/company-requests, /api/processing/*, /api/saved-filters, /api/document-tags and /api/workload.
 * Return undefined for a request this group does not answer.
 *
 * Every company, person, product and number here is invented. Emails use example.test; registration numbers are
 * 2026010000NN. Dates are fixed and no later than 15 December 2026 (the baseline clock).
 *
 * /api/users depends on who asks: a Company Admin sees only Synthetic Trading's people, the Super Admin sees everyone.
 * The request carries no session, so pass `role` when it is known; without it the answer is the company-scoped list.
 */
export type ApiRequest = { method: string; path: string; query: URLSearchParams; body: unknown; role?: string };

// ---------------------------------------------------------------- shared constants
const TENANT_ID = "11111111-1111-4111-8111-111111111111";
const STAMP = "2026-11-02T01:00:00+00:00";

// ---------------------------------------------------------------- companies (Super Admin)
const TENANTS = [
  { id: TENANT_ID, name: "Synthetic Trading Sdn Bhd", registration: "202601000001", adminEmail: "farid@synthetic-trading.example.test", accountLimit: 8, status: "ACTIVE", createdAt: "2026-03-02 01:00:00+00:00" },
  { id: "33333333-3333-4333-8333-333333333301", name: "Example Florist Enterprise", registration: "202601000002", adminEmail: "admin@example-florist.example.test", accountLimit: 3, status: "ACTIVE", createdAt: "2026-05-11 02:30:00+00:00" },
  { id: "33333333-3333-4333-8333-333333333302", name: "Sample Logistics Sdn Bhd", registration: "202601000003", adminEmail: "admin@sample-logistics.example.test", accountLimit: 10, status: "ACTIVE", createdAt: "2026-07-20 03:15:00+00:00" },
  { id: "33333333-3333-4333-8333-333333333303", name: "Demo Bakery Sdn Bhd", registration: "202601000004", adminEmail: "admin@demo-bakery.example.test", accountLimit: 2, status: "SUSPENDED", createdAt: "2026-09-08 06:45:00+00:00" },
];

const PLATFORM_ADMIN_ID = "22222222-2222-4222-8222-222222222203";
const FARID_ID = "22222222-2222-4222-8222-222222222202";
type FixtureUser = {
  id: string; name: string; email: string; role: "SUPER_ADMIN" | "LOCAL_ADMIN" | "ACCOUNTANT"; tenantId: string | null;
  status: "INVITED" | "ACTIVE" | "DISABLED" | "INVITATION_EXPIRED"; invitedBy: string | null; invitedAt: string | null;
  lastLogin: string | null; mustChangePassword: boolean;
};
const user = (
  n: number, name: string, email: string, role: FixtureUser["role"], tenantId: string | null, status: FixtureUser["status"],
  invitedBy: string | null, invitedAt: string | null, lastLogin: string | null,
): FixtureUser => ({
  id: `22222222-2222-4222-8222-2222222222${String(n).padStart(2, "0")}`, name, email, role, tenantId, status, invitedBy, invitedAt, lastLogin,
  mustChangePassword: false,
});

/** Synthetic Trading's people: what its Company Admin sees on /company/users. */
const COMPANY_USERS: FixtureUser[] = [
  user(2, "Farid Ismail", "farid@synthetic-trading.example.test", "LOCAL_ADMIN", TENANT_ID, "ACTIVE", PLATFORM_ADMIN_ID, "2026-03-02 01:05:00+00:00", "2026-12-15 00:50:00+00:00"),
  user(1, "Aina Rahman", "aina@synthetic-trading.example.test", "ACCOUNTANT", TENANT_ID, "ACTIVE", FARID_ID, "2026-03-04 02:10:00+00:00", "2026-12-15 00:55:00+00:00"),
  user(4, "Tan Mei Ling", "meiling@synthetic-trading.example.test", "ACCOUNTANT", TENANT_ID, "ACTIVE", FARID_ID, "2026-04-14 03:20:00+00:00", "2026-12-14 09:12:00+00:00"),
  user(5, "Hafiz Osman", "hafiz@synthetic-trading.example.test", "ACCOUNTANT", TENANT_ID, "INVITED", FARID_ID, "2026-12-12 07:40:00+00:00", null),
  user(6, "Kavitha Raj", "kavitha@synthetic-trading.example.test", "ACCOUNTANT", TENANT_ID, "DISABLED", FARID_ID, "2026-05-06 01:30:00+00:00", "2026-10-30 08:05:00+00:00"),
  user(7, "Daniel Wong", "daniel@synthetic-trading.example.test", "ACCOUNTANT", TENANT_ID, "INVITATION_EXPIRED", FARID_ID, "2026-11-20 02:00:00+00:00", null),
];
/** Everyone on the platform: what the Super Admin sees. */
const PLATFORM_USERS: FixtureUser[] = [
  user(3, "Platform Admin", "platform@accordai.example.test", "SUPER_ADMIN", null, "ACTIVE", null, null, "2026-12-15 00:45:00+00:00"),
  ...COMPANY_USERS,
  user(11, "Nurul Aziz", "admin@example-florist.example.test", "LOCAL_ADMIN", TENANTS[1].id, "ACTIVE", PLATFORM_ADMIN_ID, "2026-05-11 02:35:00+00:00", "2026-12-13 05:20:00+00:00"),
  user(12, "Lim Wei Jie", "weijie@example-florist.example.test", "ACCOUNTANT", TENANTS[1].id, "ACTIVE", "22222222-2222-4222-8222-222222222211", "2026-05-13 04:00:00+00:00", "2026-12-12 03:10:00+00:00"),
  user(21, "Siti Hamid", "admin@sample-logistics.example.test", "LOCAL_ADMIN", TENANTS[2].id, "ACTIVE", PLATFORM_ADMIN_ID, "2026-07-20 03:20:00+00:00", "2026-12-15 00:30:00+00:00"),
  user(22, "Arjun Nair", "arjun@sample-logistics.example.test", "ACCOUNTANT", TENANTS[2].id, "ACTIVE", "22222222-2222-4222-8222-222222222221", "2026-07-22 02:00:00+00:00", "2026-12-14 07:45:00+00:00"),
  user(23, "Chong Kai Xin", "kaixin@sample-logistics.example.test", "ACCOUNTANT", TENANTS[2].id, "ACTIVE", "22222222-2222-4222-8222-222222222221", "2026-08-03 01:15:00+00:00", "2026-12-11 06:30:00+00:00"),
  user(24, "Ravi Kumar", "ravi@sample-logistics.example.test", "ACCOUNTANT", TENANTS[2].id, "INVITED", "22222222-2222-4222-8222-222222222221", "2026-12-10 04:25:00+00:00", null),
  user(31, "Aisyah Karim", "admin@demo-bakery.example.test", "LOCAL_ADMIN", TENANTS[3].id, "ACTIVE", PLATFORM_ADMIN_ID, "2026-09-08 06:50:00+00:00", "2026-11-28 02:40:00+00:00"),
];

const COMPANY_REQUESTS = [
  {
    id: "44444444-4444-4444-8444-444444444401", company: "Sample Printing Enterprise", registration: "202601000005",
    contact: "Goh Siew Lan", email: "owner@sample-printing.example.test", phone: "+60 3-0000 0105", accounts: 4,
    employees: ["staff1@sample-printing.example.test", "staff2@sample-printing.example.test"],
    notes: "Two accountants handle supplier bills; one partner reviews.", submittedAt: "2026-12-14 03:10:00+00:00", status: "PENDING",
  },
  {
    id: "44444444-4444-4444-8444-444444444402", company: "Demo Bakery Sdn Bhd", registration: "202601000004",
    contact: "Aisyah Karim", email: "admin@demo-bakery.example.test", phone: "+60 3-0000 0104", accounts: 2,
    employees: ["kitchen@demo-bakery.example.test"], notes: "", submittedAt: "2026-09-05 08:00:00+00:00", status: "APPROVED",
  },
  {
    id: "44444444-4444-4444-8444-444444444403", company: "Placeholder Ventures", registration: "202601000006",
    contact: "Test Contact", email: "contact@placeholder-ventures.example.test", phone: "+60 3-0000 0106", accounts: 1,
    employees: [], notes: "", submittedAt: "2026-10-21 05:30:00+00:00", status: "REJECTED",
    rejectionReason: "Registration number could not be matched to the company name.",
  },
];

// ---------------------------------------------------------------- processing (Super Admin dashboard)
const PROCESSING_METRICS = [
  { label: "Extraction accuracy", value: "96.4%", target: "95%", met: true, change: "+0.8 pts" },
  { label: "Average processing time", value: "38 s", target: "60 s", met: true, change: "-4 s" },
  { label: "Straight-through rate", value: "81.2%", target: "85%", met: false, change: "+2.1 pts" },
  { label: "Exception rate", value: "7.9%", target: "10%", met: true, change: "-1.3 pts" },
];
const WEEK_TRENDS = [
  { day: "9 Dec", processed: 42, succeeded: 40, failed: 2, accuracy: 95.2, exceptions: 4 },
  { day: "10 Dec", processed: 57, succeeded: 55, failed: 2, accuracy: 96.5, exceptions: 5 },
  { day: "11 Dec", processed: 63, succeeded: 62, failed: 1, accuracy: 98.4, exceptions: 3 },
  { day: "12 Dec", processed: 21, succeeded: 21, failed: 0, accuracy: 100, exceptions: 1 },
  { day: "13 Dec", processed: 8, succeeded: 8, failed: 0, accuracy: 100, exceptions: 0 },
  { day: "14 Dec", processed: 71, succeeded: 68, failed: 3, accuracy: 95.8, exceptions: 6 },
  { day: "15 Dec", processed: 34, succeeded: 33, failed: 1, accuracy: 97.1, exceptions: 2 },
];
const MONTH_TRENDS = [
  { day: "Jul", processed: 612, succeeded: 588, failed: 24, accuracy: 96.1, exceptions: 51 },
  { day: "Aug", processed: 704, succeeded: 683, failed: 21, accuracy: 97, exceptions: 47 },
  { day: "Sep", processed: 688, succeeded: 670, failed: 18, accuracy: 97.4, exceptions: 44 },
  { day: "Oct", processed: 751, succeeded: 733, failed: 18, accuracy: 97.6, exceptions: 40 },
  { day: "Nov", processed: 802, succeeded: 785, failed: 17, accuracy: 97.9, exceptions: 38 },
  { day: "Dec", processed: 296, succeeded: 287, failed: 9, accuracy: 97, exceptions: 21 },
];

// ---------------------------------------------------------------- settings (Company Admin)
const SETTINGS = {
  timezone: "Asia/Kuala_Lumpur", notifications: "enabled", sessionTimeoutMinutes: 60, defaultDocumentView: "all",
  emailAssignmentNotifications: true, processingStatusNotifications: true, uploadMaxSizeMb: 20, allowCameraUploads: true,
};
const COMPANY_PROFILE = {
  companyCode: "SYN", name: "Synthetic Trading Sdn Bhd", registrationNumber: "202601000001",
  adminEmail: "farid@synthetic-trading.example.test", reportingCurrency: "MYR", observedCurrencies: ["MYR", "SGD", "USD"],
};

// ---------------------------------------------------------------- ledger accounts
const ACCOUNT = (n: number) => `55555555-5555-4555-8555-5555555555${String(n).padStart(2, "0")}`;
const LEDGER_ACCOUNTS = [
  { id: ACCOUNT(1), code: "1100", name: "Bank - current account", accountType: "asset" },
  { id: ACCOUNT(2), code: "1200", name: "Trade receivables", accountType: "asset" },
  { id: ACCOUNT(3), code: "1300", name: "Inventory", accountType: "asset" },
  { id: ACCOUNT(4), code: "1400", name: "SST input tax", accountType: "asset" },
  { id: ACCOUNT(5), code: "2100", name: "Trade payables", accountType: "liability" },
  { id: ACCOUNT(6), code: "2200", name: "SST output tax", accountType: "liability" },
  { id: ACCOUNT(7), code: "3000", name: "Share capital", accountType: "equity" },
  { id: ACCOUNT(8), code: "4000", name: "Sales - goods", accountType: "income" },
  { id: ACCOUNT(9), code: "4100", name: "Sales - services", accountType: "income" },
  { id: ACCOUNT(10), code: "4200", name: "Delivery charges recovered", accountType: "income" },
  { id: ACCOUNT(11), code: "5000", name: "Purchases", accountType: "expense" },
  { id: ACCOUNT(12), code: "6100", name: "Office supplies", accountType: "expense" },
  { id: ACCOUNT(13), code: "6200", name: "Courier and postage", accountType: "expense" },
  { id: ACCOUNT(14), code: "6300", name: "Rental", accountType: "expense" },
];

// ---------------------------------------------------------------- contacts, products, catalog
const contact = (n: number, kind: "customer" | "supplier", legalName: string, code: string, email: string, city: string, state: string) => ({
  id: `66666666-6666-4666-8666-6666666666${String(n).padStart(2, "0")}`, kind, legalName, code,
  registrationNumber: `2026010001${String(n).padStart(2, "0")}`, email, phone: `+60 3-0000 02${String(n).padStart(2, "0")}`,
  address: `${n} Jalan Contoh ${n}`, city, state, postcode: `5${String(n).padStart(4, "0")}`,
  defaultExpenseAccountId: kind === "supplier" ? ACCOUNT(11) : null,
  defaultExpenseAccountCode: kind === "supplier" ? "5000" : null, defaultExpenseAccountName: kind === "supplier" ? "Purchases" : null,
  fields: {}, isActive: true, createdAt: STAMP, updatedAt: STAMP,
});
const CONTACTS = [
  contact(1, "customer", "Contoh Retail Sdn Bhd", "C-001", "accounts@contoh-retail.example.test", "Kuala Lumpur", "W.P. Kuala Lumpur"),
  contact(2, "customer", "Sample Cafe Enterprise", "C-002", "billing@sample-cafe.example.test", "Petaling Jaya", "Selangor"),
  contact(3, "customer", "Demo Engineering Sdn Bhd", "C-003", "ap@demo-engineering.example.test", "Kuching", "Sarawak"),
  contact(4, "customer", "Fictional Clinic Sdn Bhd", "C-004", "admin@fictional-clinic.example.test", "Johor Bahru", "Johor"),
  contact(5, "customer", "Placeholder Hardware Trading", "C-005", "orders@placeholder-hardware.example.test", "Ipoh", "Perak"),
  contact(11, "supplier", "Sample Paper Supplies Sdn Bhd", "S-001", "sales@sample-paper.example.test", "Shah Alam", "Selangor"),
  contact(12, "supplier", "Demo Courier Services", "S-002", "billing@demo-courier.example.test", "Kuala Lumpur", "W.P. Kuala Lumpur"),
];

const product = (n: number, name: string, sku: string, kind: "inventory" | "non-inventory" | "service", unit: string,
  salePrice: string, purchasePrice: string, quantity: string, groupName: string, incomeAccount: number, defaultTaxCode: string) => ({
  id: `77777777-7777-4777-8777-7777777777${String(n).padStart(2, "0")}`, name, sku, kind, unit, salePrice, purchasePrice, quantity,
  groupName, incomeAccountId: ACCOUNT(incomeAccount), expenseAccountId: ACCOUNT(11), defaultTaxCode,
  fields: {}, isActive: true, createdAt: STAMP, updatedAt: STAMP,
});
const PRODUCTS = [
  product(1, "A4 copier paper, 80 gsm (box of 5 reams)", "PAP-A4-80", "inventory", "box", "68.00", "52.50", "140.00", "Paper", 8, "ST-10"),
  product(2, "Thermal receipt roll, 80 mm (pack of 10)", "ROL-80-10", "inventory", "pack", "24.90", "17.20", "320.00", "Paper", 8, "ST-10"),
  product(3, "Ink cartridge, black (compatible)", "INK-BK-01", "inventory", "unit", "45.00", "31.00", "85.00", "Printing", 8, "ST-10"),
  product(4, "Office chair, mesh back", "CHR-MSH-01", "inventory", "unit", "389.00", "290.00", "12.00", "Furniture", 8, "ST-10"),
  product(5, "Printer servicing (per visit)", "SVC-PRN", "service", "visit", "150.00", "0.00", "0.00", "Services", 9, "SV-8"),
  product(6, "Same-day delivery within Klang Valley", "SVC-DLV", "service", "trip", "35.00", "0.00", "0.00", "Services", 10, "SV-8"),
  product(7, "Stationery bundle (custom)", "BND-STN", "non-inventory", "set", "120.00", "84.00", "0.00", "Stationery", 8, "ST-5"),
];

const catalog = (n: number, kind: string, code: string | null, name: string, description: string | null, data: Record<string, unknown> = {},
  ledgerAccountId: string | null = null, ledgerAccountCode: string | null = null) => ({
  id: `88888888-8888-4888-8888-8888888888${String(n).padStart(2, "0")}`, kind, code, name, description, data, isActive: true,
  ledgerAccountId, ledgerAccountCode, createdAt: STAMP, updatedAt: STAMP,
});
const CATALOG: Record<string, ReturnType<typeof catalog>[]> = {
  "tax-code": [
    catalog(1, "tax-code", "ST-10", "Sales tax 10%", "Taxable goods at the standard sales tax rate"),
    catalog(2, "tax-code", "ST-5", "Sales tax 5%", "Taxable goods at the reduced sales tax rate"),
    catalog(3, "tax-code", "SV-8", "Service tax 8%", "Taxable services at the standard service tax rate"),
    catalog(4, "tax-code", "SV-6", "Service tax 6%", "Taxable services at the reduced service tax rate"),
    catalog(5, "tax-code", "EX", "Exempt", "Exempt goods or services"),
    catalog(6, "tax-code", "OS", "Out of scope", "Not subject to SST"),
  ],
  "payment-term": [
    catalog(11, "payment-term", null, "Cash on delivery", null, { days: 0 }),
    catalog(12, "payment-term", null, "Net 14", null, { days: 14 }),
    catalog(13, "payment-term", null, "Net 30", null, { days: 30 }),
    catalog(14, "payment-term", null, "Net 60", null, { days: 60 }),
  ],
  "payment-method": [
    catalog(21, "payment-method", null, "Bank transfer", null, { type: "bank" }),
    catalog(22, "payment-method", null, "Cheque", null, { type: "cheque" }),
    catalog(23, "payment-method", null, "Cash", null, { type: "cash" }),
  ],
  "bank-account": [
    catalog(31, "bank-account", "BANK-01", "Operating account", null, { bankName: "Example Bank Berhad", accountNumber: "0000-1111-2222" }, ACCOUNT(1), "1100"),
  ],
  currency: [
    catalog(41, "currency", "MYR", "Malaysian ringgit", null, { symbol: "RM", rate: "1.0000", rateDate: "2026-12-15" }),
    catalog(42, "currency", "SGD", "Singapore dollar", null, { symbol: "S$", rate: "3.3125", rateDate: "2026-12-15" }),
    catalog(43, "currency", "USD", "US dollar", null, { symbol: "US$", rate: "4.4210", rateDate: "2026-12-15" }),
  ],
};

const POSTING_ACCOUNTS = [
  { purpose: "receivable", accountId: ACCOUNT(2), code: "1200", name: "Trade receivables" },
  { purpose: "revenue", accountId: ACCOUNT(8), code: "4000", name: "Sales - goods" },
  { purpose: "tax_output", accountId: ACCOUNT(6), code: "2200", name: "SST output tax" },
  { purpose: "payable", accountId: ACCOUNT(5), code: "2100", name: "Trade payables" },
  { purpose: "expense", accountId: ACCOUNT(11), code: "5000", name: "Purchases" },
  { purpose: "tax_input", accountId: ACCOUNT(4), code: "1400", name: "SST input tax" },
  { purpose: "bank", accountId: ACCOUNT(1), code: "1100", name: "Bank - current account" },
];

// ---------------------------------------------------------------- workspace extras
const SAVED_FILTERS = [
  { id: "99999999-9999-4999-8999-999999999901", name: "Bills over RM 5,000.00", resource: "documents", definition: { minAmount: "5000.00", type: "bill" }, isShared: true },
  { id: "99999999-9999-4999-8999-999999999902", name: "Open exceptions this month", resource: "exceptions", definition: { status: "OPEN", from: "2026-12-01" }, isShared: false },
];
const DOCUMENT_TAGS = [
  { id: "99999999-9999-4999-8999-999999999911", name: "Urgent", color: "#b42318" },
  { id: "99999999-9999-4999-8999-999999999912", name: "Year-end", color: "#175cd3" },
  { id: "99999999-9999-4999-8999-999999999913", name: "Recurring supplier", color: "#64748b" },
];
const WORKLOAD = [
  { id: "99999999-9999-4999-8999-999999999921", documentId: "99999999-9999-4999-8999-999999999931", documentCode: "SYN-DOC-0142", filename: "supplier-bill-paper-dec.pdf", assignedTo: "22222222-2222-4222-8222-222222222201", assigneeName: "Aina Rahman", priority: "high", dueAt: "2026-12-15T08:00:00+00:00" },
  { id: "99999999-9999-4999-8999-999999999922", documentId: "99999999-9999-4999-8999-999999999932", documentCode: "SYN-DOC-0139", filename: "courier-invoice-nov.pdf", assignedTo: "22222222-2222-4222-8222-222222222204", assigneeName: "Tan Mei Ling", priority: "normal", dueAt: "2026-12-14T09:00:00+00:00" },
];

// ---------------------------------------------------------------- document checks
type Finding = { code: string; severity: "block" | "warn" | "info"; field: string; lineIndex?: number; message: string; howToFix: string };
/** What the backend's checks say about a quotation as the form holds it: only the findings the input supports. */
function documentChecks(type: string, body: unknown) {
  const input = (body && typeof body === "object" ? body : {}) as { contactId?: string | null; contactName?: string | null };
  const findings: Finding[] = [];
  if (!input.contactId && !input.contactName) {
    findings.push({
      code: "CONTACT_MISSING", severity: "block", field: "contactId",
      message: type.startsWith("purchase") || type === "bill" ? "No supplier is chosen." : "No customer is chosen.",
      howToFix: "Choose the contact this document is for, or add a new one.",
    });
  }
  const counts = { block: 0, warn: 0, info: 0 };
  findings.forEach((finding) => { counts[finding.severity] += 1; });
  return { findings, counts };
}

const EMPTY_PAGE = { items: [], total: 0, page: 1, pageSize: 20, nextPage: null };

// ---------------------------------------------------------------- unsaved-document PDF preview
/** A one-page A4 PDF with the given lines of text (Helvetica), built with exact xref offsets. ASCII text only. */
function pdf(lines: readonly string[]): string {
  const escape = (text: string) => text.replace(/[\\()]/g, (c) => `\\${c}`);
  const content = ["BT", "/F1 11 Tf", "14 TL", "56 780 Td",
    ...lines.flatMap((line, index) => [index === 0 ? "/F1 18 Tf" : index === 1 ? "/F1 11 Tf" : "", `(${escape(line)}) Tj`, "T*"]).filter(Boolean),
    "ET"].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = out.length;
    out += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}
const previewPdf = (type: string) => pdf([
  type.replace(/-/g, " ").toUpperCase(),
  "",
  "Synthetic Trading Sdn Bhd (202601000001)",
  "1 Jalan Contoh 1, 50000 Kuala Lumpur",
  "",
  "Number: (assigned when saved)          Date: 15 Dec 2026          Valid for 30 days",
  "Customer: (not chosen)",
  "",
  "Description                                   Qty        Unit price        Amount",
  "---------------------------------------------------------------------------------",
  "",
  "Subtotal                                                                RM 0.00",
  "Tax (as typed)                                                          RM 0.00",
  "Total                                                                   RM 0.00",
  "",
  "Draft preview. Nothing is saved.",
]);

function erp(request: ApiRequest): unknown {
  const { method, path, query } = request;
  const parts = path.split("/").slice(3); // after /api/erp
  if (method === "GET" && path === "/api/erp/contacts") {
    const kind = query.get("kind");
    const search = (query.get("search") ?? "").toLowerCase();
    return CONTACTS.filter((c) => (!kind || c.kind === kind) && (!search || c.legalName.toLowerCase().includes(search)));
  }
  if (method === "GET" && path === "/api/erp/contacts/balances") return { asOf: "2026-12-15", currency: "MYR", contacts: [], unmatched: [] };
  if (method === "GET" && parts[0] === "contacts" && parts.length === 2) return CONTACTS.find((c) => c.id === parts[1]);
  if (method === "GET" && path === "/api/erp/products") {
    const search = (query.get("search") ?? "").toLowerCase();
    return PRODUCTS.filter((p) => !search || p.name.toLowerCase().includes(search) || p.sku.toLowerCase().includes(search));
  }
  if (method === "GET" && parts[0] === "catalog" && parts.length === 2) return CATALOG[parts[1]] ?? [];
  if (method === "GET" && path === "/api/erp/posting-accounts") return POSTING_ACCOUNTS;
  if (method === "GET" && path === "/api/erp/sharing-status") {
    return { shareLinks: true, myinvoisPrep: true, myinvoisNote: "MyInvois submission is prepared here and sent by a person." };
  }
  if (method === "POST" && parts[0] === "documents" && parts.length === 3 && parts[2] === "checks") return documentChecks(parts[1], request.body);
  if (method === "POST" && parts[0] === "documents" && parts.length === 3 && parts[2] === "preview.pdf") {
    return { __raw: { contentType: "application/pdf", body: previewPdf(parts[1]) } };
  }
  if (method === "GET" && parts[0] === "documents" && parts.length === 2) return EMPTY_PAGE;
  return undefined;
}

// ---------------------------------------------------------------- handler
export function handle(request: ApiRequest): unknown {
  const { method, path, query } = request;
  if (path.startsWith("/api/erp/")) return erp(request);
  if (method !== "GET") return undefined;
  switch (path) {
    case "/api/ledger/accounts": return LEDGER_ACCOUNTS;
    case "/api/settings": return SETTINGS;
    case "/api/settings/company-profile": return COMPANY_PROFILE;
    case "/api/users": {
      const tenant = query.get("tenant_id");
      if (tenant) return PLATFORM_USERS.filter((u) => u.tenantId === tenant);
      return request.role === "SUPER_ADMIN" ? PLATFORM_USERS : COMPANY_USERS;
    }
    case "/api/tenants": return request.role === "LOCAL_ADMIN" || request.role === "ACCOUNTANT" ? TENANTS.slice(0, 1) : TENANTS;
    case "/api/company-requests": return COMPANY_REQUESTS;
    case "/api/processing/metrics": return PROCESSING_METRICS;
    case "/api/processing/trends": return query.get("period") === "week" || !query.get("period") ? WEEK_TRENDS : MONTH_TRENDS;
    case "/api/saved-filters": return SAVED_FILTERS;
    case "/api/document-tags": return DOCUMENT_TAGS;
    case "/api/workload": return WORKLOAD;
    default: return undefined;
  }
}
