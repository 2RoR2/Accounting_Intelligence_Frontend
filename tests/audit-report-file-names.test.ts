import test from "node:test";
import assert from "node:assert/strict";
import { financialReportFileName } from "../src/lib/api/financial-report-query";

// Deep audit 29 Nov 2026: four tab reports downloaded as "balance-sheet.xlsx", "profit-and-loss.pdf", ... while the
// other 20 reports carry their dates.
test("financial report downloads carry their dates", () => {
  assert.equal(financialReportFileName({ report: "balance-sheet", asOf: "2026-11-29" }, "xlsx"), "balance-sheet-2026-11-29.xlsx");
  assert.equal(financialReportFileName({ report: "profit-and-loss", fromDate: "2026-11-01", toDate: "2026-11-29" }, "pdf"),
    "profit-and-loss-2026-11-01-to-2026-11-29.pdf");
  assert.equal(financialReportFileName({ report: "general-ledger", fromDate: "2026-11-01", toDate: "2026-11-29" }, "csv"),
    "general-ledger-2026-11-01-to-2026-11-29.csv");
});
