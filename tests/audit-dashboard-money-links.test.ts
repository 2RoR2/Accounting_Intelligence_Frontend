import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moneyKpiHref } from "../src/lib/dashboard-links";

test("the dashboard's invoice and bill totals open the list that adds up to them", () => {
  assert.equal(moneyKpiHref("/workspace", "invoice", "Outstanding"), "/workspace/reports?view=aged-receivables-detail");
  assert.equal(moneyKpiHref("/workspace", "invoice", "Overdue"), "/workspace/collections");
  assert.equal(moneyKpiHref("/company", "bill", "Outstanding"), "/company/reports?view=aged-payables-detail");
  assert.equal(moneyKpiHref("/company", "bill", "Overdue"), "/company/reports?view=aged-payables-detail");
  const page = readFileSync(new URL("../src/features/common/today/dashboard-page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /records\?category=ACCOUNTS_(RECEIVABLE|PAYABLE)/);
});
