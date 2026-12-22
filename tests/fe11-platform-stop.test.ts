import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { companyRows, heldLanes, noLanes, withHold } from "../src/features/superadmin/platform-stop/model";
import type { PlatformHold } from "../src/lib/api/platform-hold.service";
import { isAllowedWorkspaceRoute } from "../src/lib/constants/routes";

const hold = (over: Partial<PlatformHold>): PlatformHold => ({
  id: "h1", scope: "company", tenantId: "a", companyName: "Alpha", reason: "r", placedBy: "u", placedAt: "2026-12-15T01:00:00Z",
  inForce: true, liftedBy: null, liftedAt: null, liftReason: null, ...over,
});
const tenants = [{ id: "b", name: "Beta", status: "ACTIVE" }, { id: "a", name: "Alpha", status: "SUSPENDED" }, { id: "c", name: "Coral", status: "ACTIVE" }];
const lanes = [{ tenantId: "c", companyName: "Coral", held: false, lanes: { off: 4, shadow: 2, live: 1 } }];

test("FE-11: only a Super Admin reaches the platform stop, in the admin area only", () => {
  assert.equal(isAllowedWorkspaceRoute(["admin", "platform-stop"], "SUPER_ADMIN"), true);
  for (const role of ["LOCAL_ADMIN", "ACCOUNTANT"] as const) {
    for (const area of ["admin", "company", "workspace"]) assert.equal(isAllowedWorkspaceRoute([area, "platform-stop"], role), false);
  }
});

test("FE-11: a hold on one company holds its lanes and leaves the counts as the company chose", () => {
  const before = companyRows(tenants, [], lanes);
  assert.deepEqual(before.map((row) => [row.name, row.held]), [["Alpha", false], ["Beta", false], ["Coral", false]]);
  const held = companyRows(tenants, [hold({ tenantId: "c" })], lanes);
  assert.equal(held[0].name, "Coral", "held companies come first");
  assert.equal(heldLanes(held[0]), 3, "shadow and live lanes are held; off lanes have nothing to hold");
  assert.deepEqual(held[0].lanes, lanes[0].lanes);
  assert.deepEqual(companyRows(tenants, [hold({ tenantId: "c", inForce: false })], lanes), before);
});

test("FE-11: a hold on every company holds each one, beside a company's own", () => {
  const rows = companyRows(tenants, [hold({ id: "all", scope: "all", tenantId: null }), hold({})], []);
  assert.ok(rows.every((row) => row.held));
  assert.deepEqual(rows.map((row) => Boolean(row.own)), [true, false, false]);
  assert.equal(heldLanes(rows[0]), 0, "no counts, no claim about a number of lanes");
});

test("FE-11: no lanes at all is told apart from counts that are missing", () => {
  const rows = companyRows(tenants, [], [{ tenantId: "b", companyName: "Beta", held: false, lanes: { off: 0, shadow: 0, live: 0 } }]);
  assert.deepEqual(rows.map((row) => [row.name, noLanes(row)]), [["Alpha", false], ["Beta", true], ["Coral", false]]);
});

test("FE-11: a write's answer goes into the list and keeps the names already shown", () => {
  const first = hold({ placedByName: "Platform Admin" });
  const after = withHold([first], hold({ companyName: null, inForce: false, liftReason: "done" }));
  assert.equal(after.length, 1);
  assert.deepEqual([after[0].companyName, after[0].placedByName, after[0].inForce, after[0].liftReason], ["Alpha", "Platform Admin", false, "done"]);
  assert.equal(withHold([first], hold({ id: "h2" }))[0].id, "h2");
});

test("FE-11: the screen calls the hold routes and nothing that changes a company", () => {
  const folder = join(__dirname, "../src/features/superadmin/platform-stop");
  const service = readFileSync(join(__dirname, "../src/lib/api/platform-hold.service.ts"), "utf8");
  const source = readdirSync(folder).map((file) => readFileSync(join(folder, file), "utf8")).join("\n");
  assert.deepEqual([...service.matchAll(/"(\/api\/[^"]+)"/g)].map((match) => match[1]).sort(),
    ["/api/agents/policy/platform/holds", "/api/agents/policy/platform/lanes"]);
  assert.doesNotMatch(service, /\b(put|patch|del|api|json)\b\s*[(<]/);
  assert.doesNotMatch(source, /["`]\/api\/|updateAccountLimit|setTenantStatus|\bfetch\(|formatMoney|\bMoney\b/);
});
