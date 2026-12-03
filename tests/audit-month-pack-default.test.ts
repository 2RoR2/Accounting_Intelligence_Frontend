import test from "node:test";
import assert from "node:assert/strict";
import { defaultPackPeriod } from "../src/features/common/reports/report-pack-logic";

test("the Monthly Accounting Pack starts on the latest ended period", () => {
  const periods = [
    { periodCode: "2026-09", endsOn: "2026-09-30" }, { periodCode: "2026-11", endsOn: "2026-11-30" },
    { periodCode: "2026-10", endsOn: "2026-10-31" },
  ];
  assert.equal(defaultPackPeriod(periods, "2026-11-29"), "2026-10");
  assert.equal(defaultPackPeriod(periods, "2026-12-01"), "2026-11");
  assert.equal(defaultPackPeriod([{ periodCode: "2026-11", endsOn: "2026-11-30" }], "2026-11-29"), "2026-11");
  assert.equal(defaultPackPeriod([], "2026-11-29"), "");
});
