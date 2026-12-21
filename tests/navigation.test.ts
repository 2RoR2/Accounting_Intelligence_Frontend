import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { activeNavItem, jobNavigation, navHref, navLeaves, navParent, navTopLevel } from "../src/components/common/layout/navigation";
import { isAllowedWorkspaceRoute } from "../src/lib/constants/routes";
import { roleHome } from "../src/lib/permissions";

const menu = jobNavigation();
const topLevel = navTopLevel(menu);
const children = (group: string) => topLevel.find((item) => item.label === group)?.children?.map((item) => item.label);

test("the menu follows the accountant's day, in sections (29 Nov nav cleanup)", () => {
  assert.deepEqual(menu.map(({ label }) => label), ["Home", "Capture and review", "Sales, purchases and bank", "Books and month-end",
    "Reports and insights", "Contacts", "Settings"]);
  // FE-01 added Agents (the agent console) under Dashboard.
  assert.deepEqual(topLevel.map(({ label }) => label), ["Dashboard", "Agents", "Documents", "Sales", "Purchases", "Bank", "Accounting", "Month-end", "Reports", "Contacts", "Settings"]);
  assert.deepEqual(children("Documents"), ["Upload & capture", "All documents", "To review", "Exceptions", "Approved records"]);
  assert.deepEqual(children("Sales"), ["Quotations", "Sales orders", "Delivery orders", "Invoices", "Credit notes", "Debit notes",
    "Payments received", "Collections"]);
  assert.deepEqual(children("Purchases"), ["Bills", "Expense receipts", "Supplier credit notes", "Supplier debit notes", "Payments made"]);
  assert.deepEqual(children("Bank"), ["Bank accounts", "Money in", "Money out", "Transfers", "Reconciliation"]);
  assert.deepEqual(children("Accounting"), ["Chart of accounts", "Journals", "General ledger"]);
  assert.deepEqual(children("Month-end"), ["Month-end close", "Periods"]);
  // Audit R2: "Financial reports" is folded into All reports; each core report is a catalog page.
  assert.deepEqual(children("Reports"), ["All reports", "Business summary", "Monthly Accounting Pack", "Performance evaluation"]);
  assert.equal(children("Settings"), undefined);
  assert.equal(navLeaves(menu).filter((item) => item.page === "exceptions").length, 1);
});

test("only one entry is called Inbox: the AI one; document capture is Documents", () => {
  for (const [role, ai] of [["ACCOUNTANT", false], ["ACCOUNTANT", true], ["LOCAL_ADMIN", true]] as const) {
    const labels = navTopLevel(jobNavigation(role, ai)).map(({ label }) => label);
    assert.deepEqual(labels.filter((label) => /inbox/i.test(label)), ai ? ["AI Inbox"] : [], role);
    assert.ok(labels.includes("Documents"));
  }
});

test("every top-level entry has its own icon, and no icon is used twice (the collapsed rail shows icons only)", () => {
  const shell = readFileSync(new URL("../src/components/common/layout/app-shell.tsx", import.meta.url), "utf8");
  const start = shell.indexOf("const NAV_ICONS");
  const map = shell.slice(start, shell.indexOf("};", start));
  const glyphs = [...map.matchAll(/^\s*"?([a-z-]+)"?: (\w+),/gm)].map(([, key, glyph]) => [key, glyph] as const);
  const glyphOf = new Map(glyphs);
  for (const [role, ai] of [["ACCOUNTANT", true], ["LOCAL_ADMIN", true], ["ACCOUNTANT", false], ["LOCAL_ADMIN", false]] as const) {
    const top = navTopLevel(jobNavigation(role, ai));
    for (const item of top) assert.ok(item.icon && glyphOf.get(item.icon), `${role}: ${item.label} has no icon`);
    const used = top.map((item) => glyphOf.get(item.icon!));
    assert.deepEqual(used, [...new Set(used)], `${role}: an icon is used twice`);
  }
  // The sidebar footer's icons differ from the menu's, and the old arrows are gone.
  for (const footer of ["CircleHelp", "ArrowLeftRight"]) assert.ok(!glyphs.some(([, glyph]) => glyph === footer), footer);
  for (const old of ["ArrowDownToLine", "ArrowUpFromLine"]) assert.ok(!shell.includes(old), `${old} is gone`);
});

test("the collapsed rail names every icon, shows a label on hover and focus, and keeps the badges", () => {
  const shell = readFileSync(new URL("../src/components/common/layout/app-shell.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/navigation.css", import.meta.url), "utf8");
  assert.match(shell, /aria-label=\{navName\(item\.label, count\)\} \{\.\.\.railTipProps/);
  assert.match(shell, /aria-label=\{rail \? navName\(item\.label, groupCount\) : undefined\}/);
  assert.match(shell, /onFocus: \(event: FocusEvent<HTMLElement>\) => showRailTip/);
  assert.match(shell, /className="nav-rail-tip" role="tooltip"/);
  assert.match(shell, /aria-label="Switch account"[\s\S]{0,120}\{\.\.\.railTipProps\("Switch account \(signs you out\)"\)\}/);
  assert.match(shell, /event\.key === "Escape"\) setRailTip\(null\)/);
  assert.match(css, /\.nav-tree-item:focus-within > \.nav-submenu/);
  assert.match(css, /\.nav-item > \.nav-count\.nav-rail-count/);
  assert.match(css, /nav > \.nav-group \+ \.nav-group/);
  assert.match(readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8"), /import "@\/styles\/navigation\.css";/);
});

test("every menu entry opens a page that role may open", () => {
  for (const [role, area] of [["ACCOUNTANT", "workspace"], ["LOCAL_ADMIN", "company"]] as const) {
    for (const item of navLeaves(menu)) {
      assert.ok(isAllowedWorkspaceRoute([area, item.page], role), `${role} cannot open ${item.page}`);
    }
  }
});

test("System and the other admin pages are for local admins only", () => {
  for (const page of ["system", "approvals", "users", "validation-rules", "audit"]) {
    assert.ok(isAllowedWorkspaceRoute(["company", page], "LOCAL_ADMIN"));
    assert.ok(!isAllowedWorkspaceRoute(["workspace", page], "ACCOUNTANT"));
  }
  assert.ok(!isAllowedWorkspaceRoute(["workspace", "system"], "ACCOUNTANT"));
});

test("the Dashboard is home again; B3's /today URL stays valid while it redirects there", () => {
  assert.equal(roleHome("ACCOUNTANT"), "/workspace/dashboard");
  assert.equal(roleHome("LOCAL_ADMIN"), "/company/dashboard");
  assert.ok(isAllowedWorkspaceRoute(["company", "today"], "LOCAL_ADMIN"));
  assert.ok(isAllowedWorkspaceRoute(["workspace", "today"], "ACCOUNTANT"));
  assert.ok(isAllowedWorkspaceRoute(["company", "performance"], "LOCAL_ADMIN"));
});

test("no two menu entries open the same page and query", () => {
  const targets = navLeaves(menu).map((item) => navHref("company", item));
  assert.deepEqual(targets, [...new Set(targets)]);
  const labels = navLeaves(menu).map((item) => item.label);
  assert.deepEqual(labels, [...new Set(labels)]);
});

test("the documents page highlights the entry of the list it shows", () => {
  // The bug: the plain list used to light up To review.
  assert.equal(activeNavItem(menu, "documents", "")?.label, "All documents");
  assert.equal(activeNavItem(menu, "documents", "tab=purchase-bills")?.label, "All documents");
  assert.equal(activeNavItem(menu, "documents", "tab=supplier-credit-notes")?.label, "All documents");
  assert.equal(activeNavItem(menu, "documents", "tab=sales-debit-notes")?.label, "All documents");
  assert.equal(activeNavItem(menu, "documents", "tab=nonsense")?.label, "All documents");
  for (const lane of ["to-review", "ready", "waiting-approval"]) {
    assert.equal(activeNavItem(menu, "documents", `lane=${lane}`)?.label, "To review", lane);
  }
  // Audit R7: Needs fixing lists documents, so it sits under To review; Exceptions is its own list.
  assert.equal(activeNavItem(menu, "documents", "lane=needs-fixing")?.label, "To review");
  assert.equal(activeNavItem(menu, "approvals")?.label, "To review");
  assert.equal(navParent(menu, activeNavItem(menu, "documents", ""))?.label, "Documents");
  const all = navLeaves(menu).find((item) => item.label === "All documents");
  assert.equal(all && navHref("workspace", all), "/workspace/documents");
});

test("the highlighted entry follows the page", () => {
  assert.equal(activeNavItem(menu, "documents", "lane=to-review")?.label, "To review");
  assert.equal(activeNavItem(menu, "documents", "lane=ready")?.label, "To review");
  assert.equal(activeNavItem(menu, "sales", "type=debit-note")?.label, "Debit notes");
  assert.equal(activeNavItem(menu, "ledger", "section=general")?.label, "General ledger");
  assert.equal(activeNavItem(menu, "purchases", "type=purchase-credit-note")?.label, "Supplier credit notes");
  assert.equal(activeNavItem(menu, "purchases", "type=purchase-debit-note")?.label, "Supplier debit notes");
  assert.equal(activeNavItem(menu, "documents", "tab=receipts")?.label, "Expense receipts");
  assert.equal(activeNavItem(menu, "sales", "type=payment")?.label, "Payments received");
  assert.equal(navParent(menu, activeNavItem(menu, "sales", "type=invoice"))?.label, "Sales");
  assert.equal(activeNavItem(menu, "reports")?.label, "All reports");
  assert.equal(activeNavItem(menu, "reports", "tab=balance-sheet")?.label, "All reports");
  assert.equal(activeNavItem(menu, "reports", "view=profit-and-loss")?.label, "All reports");
  assert.equal(activeNavItem(menu, "reports", "view=month-pack")?.label, "Monthly Accounting Pack");
  assert.equal(activeNavItem(menu, "reports", "view=catalog")?.label, "All reports");
  assert.equal(activeNavItem(menu, "reports", "view=business-summary")?.label, "Business summary");
  assert.equal(activeNavItem(menu, "evaluation")?.label, "Performance evaluation");
  assert.equal(activeNavItem(menu, "ledger", "section=journals")?.label, "Journals");
  assert.equal(activeNavItem(menu, "ledger", "section=periods")?.label, "Periods");
  assert.equal(navParent(menu, activeNavItem(menu, "ledger", "section=periods"))?.label, "Month-end");
  assert.equal(activeNavItem(menu, "close")?.label, "Month-end close");
  assert.equal(navParent(menu, activeNavItem(menu, "close"))?.label, "Month-end");
  assert.equal(activeNavItem(menu, "ledger")?.label, "General ledger");
  // The dashboard's ledger links (monthly ledger, trial balance) are not menu entries: nothing is highlighted.
  assert.equal(activeNavItem(menu, "ledger", "section=monthly"), undefined);
  assert.equal(activeNavItem(menu, "ledger", "section=trial"), undefined);
  assert.equal(activeNavItem(menu, "today")?.label, "Dashboard");
  assert.equal(activeNavItem(menu, "dashboard")?.label, "Dashboard");
  const receipts = navLeaves(menu).find((item) => item.label === "Expense receipts");
  assert.equal(receipts && navHref("company", receipts), "/company/documents?tab=receipts");
});

test("the local admin's menu has an Admin group with the approval queue (24 Nov demo: approve could not be found)", () => {
  const admin = jobNavigation("LOCAL_ADMIN");
  const top = navTopLevel(admin).map(({ label }) => label);
  assert.deepEqual(top, ["Dashboard", "Agents", "Documents", "Sales", "Purchases", "Bank", "Accounting", "Month-end", "Reports", "Contacts", "Admin", "Settings"]);
  assert.equal(admin.at(-2)?.label, "Company admin");
  const group = navTopLevel(admin).find(({ label }) => label === "Admin");
  assert.deepEqual(group?.children?.map(({ label }) => label), ["Approval queue", "Users & roles", "Check rules", "Audit trail", "System"]);
  for (const item of group?.children ?? []) assert.ok(isAllowedWorkspaceRoute(["company", item.page], "LOCAL_ADMIN"), item.page);
  assert.equal(activeNavItem(admin, "approvals", "")?.label, "Approval queue");
  assert.equal(jobNavigation("ACCOUNTANT"), jobNavigation());
  assert.ok(!navTopLevel(jobNavigation("ACCOUNTANT", true)).some(({ label }) => label === "Admin"));
});

test("with the assistant on, AI Inbox sits under Dashboard and Insights after Reports; no page left the menu", () => {
  for (const role of ["ACCOUNTANT", "LOCAL_ADMIN"] as const) {
    const sections = jobNavigation(role, true);
    assert.deepEqual(sections[0].items.map(({ label }) => label), ["Dashboard", "AI Inbox", "Agents"]);
    assert.deepEqual(sections.find(({ label }) => label === "Reports and insights")?.items.map(({ label }) => label), ["Reports", "Insights"]);
    // Every page the menu opened before the 29 Nov cleanup is still in it.
    const hrefs = navLeaves(sections).map((item) => navHref("x", item));
    for (const page of ["dashboard", "ai-inbox", "agents", "insights", "close", "upload", "documents", "documents?lane=to-review", "exceptions", "records",
      "collections", "ledger?section=accounts", "ledger?section=journals", "ledger?section=general", "ledger?section=periods",
      // Bare "reports" (the old Financial reports) left the menu in audit R2: it redirects to the catalog.
      "reports?view=catalog", "reports?view=business-summary", "reports?view=month-pack", "evaluation", "contacts", "settings"]) {
      assert.ok(hrefs.includes(`/x/${page}`), `${role} lost ${page}`);
    }
  }
});

test("deep-audit fixes in the top bar: one-line breadcrumb, real sign-out, ledger views named, bell count explained", () => {
  const shell = readFileSync(new URL("../src/components/common/layout/app-shell.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/navigation.css", import.meta.url), "utf8");
  // Switch account signs out with the account menu's logout before opening the sign-in page.
  assert.match(shell, /try \{ await logout\(\); \} finally \{ router\.push\("\/login"\); \}/);
  assert.doesNotMatch(shell, /<Link href="\/login" className="nav-item"/);
  // Breadcrumb: short company name with the full name as tooltip, kept on one line.
  assert.match(shell, /\{isAdmin \? "AccordAI Platform" : workspaceName\}/);
  assert.match(css, /\.topbar-left \.breadcrumb-home \{[^}]*text-overflow: ellipsis/);
  // Ledger views without a menu entry get "Accounting / <view>".
  assert.match(shell, /monthly: "Monthly ledger", trial: "Trial balance"/);
  // The bell's number is split into what it counts.
  assert.match(shell, /plural\(unreadNotifications, "unread notification"\)\} · \$\{plural\(openExceptions\.length, "open exception"\)\}/);
});
