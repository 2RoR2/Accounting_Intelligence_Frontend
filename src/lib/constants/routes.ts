import type { Role } from "@/types";

export const PUBLIC_ROUTES = new Set(["login", "welcome", "request-access", "activate", "forgot-password", "reset-password", "help"]);
export const WORKSPACE_AREA: Record<Role, string> = { SUPER_ADMIN: "admin", LOCAL_ADMIN: "company", ACCOUNTANT: "workspace" };
export const WORKSPACE_PAGES: Record<string, ReadonlySet<string>> = {
  admin: new Set(["dashboard", "approvals", "tenants", "platform-stop", "users", "processing", "performance", "records", "audit", "settings", "profile"]),
  // "dashboard" stays allowed for old links; its page redirects to "today" (B3 rebuilds Today).
  company: new Set([
  "today", "system", "performance",
  "dashboard", "documents", "upload", "exceptions",
  "approvals", "contacts", "reconciliation",
  "records", "users", "validation-overview", "validation-rules", "reports", "insights", "audit", "evaluation",
  "settings", "profile", "money-in", "money-out", "ledger", "bank-accounts",
  "sales", "purchases", "bank-entries", "catalog", "myinvois", "ai-inbox", "close", "collections",
  // FE-01: the agent console (Activity, Shadow report, Tier map). Read-only; the backend refuses a Super Admin.
  "agents",
]),
  workspace: new Set(["ai-inbox", "insights", "today", "dashboard","evaluation", "documents", "upload", "exceptions", "contacts", "records", "reports", "settings", "help", "profile", "money-in", "money-out", "reconciliation", "ledger", "bank-accounts", "sales", "purchases", "bank-entries", "catalog", "close", "collections", "agents"]),
};
const DETAIL_PAGES = new Set(["documents", "records", "tenants", "contacts", "sales", "purchases", "bank-entries"]);
export const isPublicRoute = (path: string[]) => path.length === 1 && PUBLIC_ROUTES.has(path[0]);
export function isAllowedWorkspaceRoute(path: string[], role: Role) {
  const [area, page, id] = path;
  const validPage = WORKSPACE_PAGES[area]?.has(page) === true;
  const validDetail = !id || id.startsWith("view-") || DETAIL_PAGES.has(page) || (page === "evaluation" && id === "effort-study");
  return path.length <= 3 && area === WORKSPACE_AREA[role] && validPage && validDetail;
}
