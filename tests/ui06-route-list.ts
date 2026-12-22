/** UI-06: shared by tests/ui06-routes.test.ts and tests/browser/ui06-roles.spec.ts (not a test file itself). */
/** Every page address before UI-06, read from src/app on `features` at 8075ce6 (80 pages). */
export const ROUTES_BEFORE_UI06 = [
  "/", "/about-us", "/activate",
  "/admin/approvals", "/admin/audit", "/admin/dashboard", "/admin/performance", "/admin/processing", "/admin/profile",
  "/admin/records", "/admin/records/[id]", "/admin/settings", "/admin/tenants", "/admin/tenants/[id]", "/admin/users",
  "/company-registration",
  "/company/ai-inbox", "/company/approvals", "/company/audit", "/company/bank-accounts", "/company/bank-entries",
  "/company/bank-entries/[id]", "/company/catalog", "/company/close", "/company/collections", "/company/contacts",
  "/company/contacts/[id]", "/company/dashboard", "/company/documents", "/company/documents/[id]", "/company/evaluation",
  "/company/exceptions", "/company/insights", "/company/ledger", "/company/money-in", "/company/money-out",
  "/company/myinvois", "/company/performance", "/company/profile", "/company/purchases", "/company/purchases/[id]",
  "/company/reconciliation", "/company/records", "/company/reports", "/company/sales", "/company/sales/[id]",
  "/company/settings", "/company/system", "/company/today", "/company/upload", "/company/users",
  "/company/validation-overview", "/company/validation-rules",
  "/dev/mascot", "/faq", "/features", "/forgot-password", "/help", "/login", "/request-access", "/reset-password",
  "/share/[token]", "/welcome",
  "/workspace/[...path]", "/workspace/ai-inbox", "/workspace/close", "/workspace/collections", "/workspace/dashboard",
  "/workspace/documents", "/workspace/documents/[id]", "/workspace/exceptions", "/workspace/insights",
  "/workspace/ledger", "/workspace/money-in", "/workspace/money-out", "/workspace/profile", "/workspace/records",
  "/workspace/reports", "/workspace/today", "/workspace/upload",
];
/** Pages added by later packages, each with its own page file. FE-01: the local admin's agent console (the
 *  accountant's /workspace/agents is served by the catch-all, so it adds no page file). */
export const ROUTES_ADDED_AFTER_UI06 = ["/company/agents", "/admin/platform-stop"];
