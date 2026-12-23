/**
 * UI-10: synthetic rows for the seven lists, more than three pages of each, over the baseline's fake backend. Every
 * name, number and amount here is made up. Anything not listed falls through to ui-baseline.fixtures.ts.
 */
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

export { USERS, type Role };

export const COUNT = 30;
const pad = (n: number, size = 3) => String(n).padStart(size, "0");
const uid = (group: number, n: number) => `${pad(group, 8)}-0000-4000-8000-${pad(n, 12)}`;
const rows = <T>(make: (n: number) => T, count = COUNT) => Array.from({ length: count }, (_, i) => make(i + 1));
const day = (n: number) => `2026-11-${pad(1 + (n % 28), 2)}`;

const PARTIES = ["Zeta Hardware", "alpha Supplies", "Mega Logistics", "Beta Utilities", "Delta Trading"];
/** Totals chosen to show numeric ordering: 2 before 10 before 1,000.01; a negative, a zero and a missing one. */
const TOTALS = ["1000.01", "10.00", "2.00", "-5.00", "0.00", null, "250.50"];
export const total = (n: number) => TOTALS[(n - 1) % TOTALS.length] ?? null;
export const party = (n: number) => `${PARTIES[(n - 1) % PARTIES.length]} ${pad(n, 2)}`;
export const code = (n: number) => `PB-${1000 + n}`;
export const documentId = (n: number) => uid(1, n);

/** Review documents. 3 is flagged by Fraud Shield, 4 has a blocking check, 5 is the admin's own, 6 has a gap in its checks. */
export const FLAGGED = 3, BLOCKED = 4, OWN = 5, INCOMPLETE = 6;
const ADMIN = (USERS.LOCAL_ADMIN as { id: string }).id;
const ACCOUNTANT = (USERS.ACCOUNTANT as { id: string }).id;
const TENANT = (USERS.ACCOUNTANT as { tenantId: string }).tenantId;

function document(n: number, status: string) {
  return {
    id: documentId(n), tenantId: TENANT, ownerId: ACCOUNTANT, assignedTo: ACCOUNTANT,
    name: `supplier-bill-${pad(n)}.pdf`, displayName: `supplier-bill-${pad(n)}.pdf`, code: code(n), kind: "INVOICE", type: "INVOICE",
    category: "ACCOUNTS_PAYABLE", direction: "purchase", directionWarning: null, mimeType: "application/pdf", status,
    createdAt: `${day(n)}T0${n % 9}:00:00Z`, contentRevision: 2, dueDate: n % 6 === 0 ? null : day(n + 7), seconds: 12,
    scenario: "standard", totalAmount: total(n), totalSource: "read", readyToSubmit: false, supplier: party(n), customer: null,
    excludedAt: null, excludedReason: null,
  };
}

const STATUSES = ["IN_REVIEW", "EXCEPTION", "UPLOADED", "COMPLETED"];

function documentPart(n: number, part: string) {
  if (part === "extraction") return { documentId: documentId(n), contentRevision: 2, fields: n === 2 ? [{
    key: "invoice", label: "Invoice number", raw_value: "SH-OO912", value: "SH-00912", current_value: "SH-00912", corrected_by: ACCOUNTANT,
  }] : [], lineItems: [] };
  if (part === "validation") return {
    documentId: documentId(n), contentRevision: 2, status: "IN_REVIEW", validationStatus: n === BLOCKED ? "FAIL" : "PASS",
    reviewRequired: n === BLOCKED, coverageComplete: n !== INCOMPLETE, validationPassed: n !== BLOCKED, passed: 3, warnings: 0,
    failed: n === BLOCKED ? 1 : 0, blocking: n === BLOCKED, notApplicable: 0, accountingApprovalPerformed: false, transactionAnomaly: null,
    results: n === BLOCKED ? [{ rule: "EX-005", result: "FAIL", field: "total", severity: "high", code: "EX-005", required: true,
      preventsApproval: true, message: "Subtotal plus tax is not the total." }] : [],
  };
  return { submissions: [{ id: uid(7, n), submittedBy: n === OWN ? ADMIN : ACCOUNTANT, decision: "SUBMITTED",
    note: n === 2 ? "Invoice number corrected from the scan." : "Ready for approval", createdAt: `${day(n)}T03:00:00Z` }], decisions: [] };
}

export const FLAG_TITLE = "Possible duplicate";
const fraud = (id: string) => ({ flags: id === documentId(FLAGGED) ? [{ code: "DUPLICATE", severity: "high", title: FLAG_TITLE,
  message: "The same supplier and total appear on an earlier bill.", evidence: [], action: "" }] : [], acknowledgements: [] });

const record = (n: number) => ({
  id: uid(2, n), code: `REC-${1000 + n}`, displayName: null, documentId: documentId(n), tenantId: TENANT, createdAt: `${day(n)}T08:00:00Z`,
  category: n % 2 ? "ACCOUNTS_PAYABLE" : "ACCOUNTS_RECEIVABLE", validation: "PASSED", status: "COMPLETED", supplier: party(n),
  customer: "Synthetic Trading Sdn Bhd", invoiceNumber: `INV-${pad(n)}`, referenceNumber: null, invoiceDate: day(n), dueDate: day(n + 7),
  totalAmount: total(n), currency: "MYR",
  snapshot: { contentRevision: 1, lineItems: [], fieldPredictions: [["supplier", party(n)], ["invoice", `INV-${pad(n)}`], ["date", day(n)],
    ["total", total(n) ?? ""], ["currency", "MYR"]].map(([key, value]) => ({ key, label: key, value, current_value: value, raw_value: value })) },
});

const SEVERITIES = ["MEDIUM", "HIGH", "LOW"];
const exception = (n: number) => ({ id: uid(3, n), documentId: documentId(n), tenantId: TENANT, type: "VALIDATION:EX-001",
  severity: SEVERITIES[(n - 1) % 3], assignedTo: ACCOUNTANT, createdAt: `${day(n)}T02:00:00Z`, status: "OPEN",
  message: `Check bill ${pad(n)}.`, documentName: `supplier-bill-${pad(n)}.pdf` });

const contact = (n: number) => ({ id: uid(4, n), kind: n % 2 ? "supplier" : "customer", legalName: party(n), code: `C-${pad(n)}`,
  registrationNumber: `2026${pad(n, 8)}`, email: `ap${n}@example.test`, phone: `082-${pad(n, 6)}`, fields: {}, isActive: n % 5 !== 0,
  createdAt: day(n), updatedAt: day(n) });
const balances = () => ({ asOf: "2026-12-15", currency: "MYR", unmatched: [], contacts: rows((n) => ({
  contactId: uid(4, n), kind: n % 2 ? "supplier" : "customer", receivable: total(n) ?? "0", payable: total(n) ?? "0",
  overdue: "0", openItems: 1, oldestDue: null })).filter((_, index) => total(index + 1) !== null) });

const product = (n: number) => ({ id: uid(5, n), name: `Item ${pad(n)}`, sku: `SKU-${pad(n)}`, kind: "service", unit: "hour",
  salePrice: total(n) ?? "0", purchasePrice: String(n), quantity: "0", incomeAccountId: null, expenseAccountId: null,
  defaultTaxCode: null, fields: {}, isActive: true, createdAt: day(n), updatedAt: day(n) });
const catalogEntry = (kind: string, n: number) => ({ id: uid(6, n), kind, code: `T-${pad(n)}`, name: `Term ${pad(n)}`, description: null,
  data: { days: [100, 9, 30, 2][(n - 1) % 4] }, isActive: true, createdAt: day(n), updatedAt: day(n) });

const auditLog = (n: number) => ({ id: uid(8, n), tenantId: TENANT, user: n % 2 ? "Farid Ismail" : "Aina Rahman",
  role: n % 2 ? "LOCAL_ADMIN" : "ACCOUNTANT", action: "DOCUMENT_APPROVED", resource: code(n), details: "Synthetic entry.",
  timestamp: `${day(n)}T0${n % 9}:15:00Z` });
const aiLog = (n: number) => ({ id: uid(9, n), timestamp: `${day(n)}T01:00:00Z`, documentCode: code(n), provider: "local",
  model: "synthetic", seconds: [100, 9, 30, 2][(n - 1) % 4], promptTokens: n * 10, completionTokens: n, outcome: "OK", imageSent: false });

const excluded = (n: number) => ({ id: documentId(100 + n), code: `PB-${2000 + n}`, name: `wrong-${pad(n)}.pdf`, kind: "INVOICE",
  excludedAt: `${day(n)}T05:00:00Z`, excludedBy: "Farid Ismail", reason: "Uploaded twice." });

export type ApiCall = { method: string; path: string; query: URLSearchParams; body: unknown; role?: Role };

export function answer10(request: ApiCall): unknown {
  const { method, path, query } = request;
  if (method === "GET") {
    if (path === "/api/documents") {
      const review = query.get("status") === "IN_REVIEW";
      const search = (query.get("q") ?? "").toLowerCase();
      return rows((n) => document(n, review ? "IN_REVIEW" : STATUSES[(n - 1) % STATUSES.length]))
        .filter((doc) => !search || doc.name.includes(search) || doc.code.toLowerCase().includes(search));
    }
    if (path === "/api/documents/excluded") return rows(excluded);
    const part = /^\/api\/documents\/(00000001-[0-9a-f-]+)\/(extraction|validation|reviews)$/.exec(path);
    if (part) return documentPart(Number(part[1].slice(-12)), part[2]);
    if (path === "/api/insights/fraud") return fraud(query.get("documentId") ?? "");
    if (path === "/api/records") return rows(record);
    if (path === "/api/exceptions") return rows(exception);
    if (path === "/api/erp/contacts") return rows(contact);
    if (path === "/api/erp/contacts/balances") return balances();
    if (path === "/api/erp/products") return rows(product);
    const catalog = /^\/api\/erp\/catalog\/([a-z-]+)$/.exec(path);
    if (catalog) return rows((n) => catalogEntry(catalog[1], n));
    if (path === "/api/audit") return rows(auditLog);
    if (path === "/api/ai-audit") return rows(aiLog);
  }
  return answer(request);
}
