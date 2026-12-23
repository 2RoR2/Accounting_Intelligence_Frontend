import test from "node:test";
import assert from "node:assert/strict";
import {
  DASHBOARD_WIDGETS, DEFAULT_ORDER, dropPlacement, isDefaultOrder, layoutKey, loadLayout, moveWidget, normalizeOrder, resetLayout,
  saveLayout, shiftWidget, widgetColumns, type DashboardWidgetId, type LayoutStorage,
} from "../src/lib/dashboard-layout";

function memoryStorage(initial: Record<string, string> = {}): LayoutStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = value; },
    removeItem: (key) => { delete data[key]; },
  };
}
const brokenStorage: LayoutStorage = {
  getItem: () => { throw new Error("SecurityError: storage is blocked"); },
  setItem: () => { throw new Error("QuotaExceededError"); },
  removeItem: () => { throw new Error("SecurityError: storage is blocked"); },
};

test("the default order has every panel once, starting with Attention needed and Month-end", () => {
  assert.equal(new Set(DEFAULT_ORDER).size, DASHBOARD_WIDGETS.length);
  assert.deepEqual(DEFAULT_ORDER.slice(0, 2), ["attention", "monthEnd"]);
  assert.equal(isDefaultOrder(DEFAULT_ORDER), true);
  assert.equal(isDefaultOrder([...DEFAULT_ORDER].reverse()), false);
});

test("a saved order is kept; unknown, repeated and wrongly typed entries are dropped; new panels are appended", () => {
  assert.deepEqual(normalizeOrder(["recentDocuments", "attention"]).slice(0, 2), ["recentDocuments", "attention"]);
  assert.equal(normalizeOrder(["recentDocuments", "attention"]).length, DEFAULT_ORDER.length);
  assert.deepEqual(normalizeOrder(["attention", "attention", "gone", 7, null, "monthEnd"]).slice(0, 2), ["attention", "monthEnd"]);
  assert.equal(normalizeOrder(["attention", "attention", "gone"]).length, DEFAULT_ORDER.length);
  for (const bad of [null, undefined, "attention", 5, {}, []]) assert.deepEqual(normalizeOrder(bad), DEFAULT_ORDER);
});

test("moving a panel before or after another keeps the rest in order", () => {
  const order = ["attention", "monthEnd", "money", "monthlyLedger"] as DashboardWidgetId[];
  assert.deepEqual(moveWidget(order, "monthlyLedger", "attention", "before"), ["monthlyLedger", "attention", "monthEnd", "money"]);
  assert.deepEqual(moveWidget(order, "attention", "money", "after"), ["monthEnd", "money", "attention", "monthlyLedger"]);
  assert.deepEqual(moveWidget(order, "attention", "monthEnd", "before"), order, "dropping next to itself changes nothing");
  assert.deepEqual(moveWidget(order, "attention", "attention", "after"), order);
  assert.deepEqual(moveWidget(order, "attention", "nowhere" as DashboardWidgetId, "after"), order);
  assert.deepEqual(order, ["attention", "monthEnd", "money", "monthlyLedger"], "the input is not changed");
});

test("keyboard moves go one place earlier or later and stop at the ends", () => {
  const order = ["attention", "monthEnd", "money"] as DashboardWidgetId[];
  assert.deepEqual(shiftWidget(order, "monthEnd", -1), ["monthEnd", "attention", "money"]);
  assert.deepEqual(shiftWidget(order, "monthEnd", 1), ["attention", "money", "monthEnd"]);
  assert.deepEqual(shiftWidget(order, "attention", -1), order);
  assert.deepEqual(shiftWidget(order, "money", 1), order);
});

test("a drop lands before or after by the pointer: left/right for half-width panels, top/bottom for full-width ones", () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };
  assert.equal(dropPlacement(rect, { x: 150, y: 240 }, "half"), "before");
  assert.equal(dropPlacement(rect, { x: 450, y: 60 }, "half"), "after");
  assert.equal(dropPlacement(rect, { x: 450, y: 60 }, "full"), "before");
  assert.equal(dropPlacement(rect, { x: 150, y: 240 }, "full"), "after");
});

test("the default layout is work then close (seven and five twelfths), Money across the page, then pairs", () => {
  assert.deepEqual(DEFAULT_ORDER, ["attention", "monthEnd", "money", "invoicesOutstanding", "billsOutstanding", "monthlyLedger",
    "reviewDocuments", "recentDocuments"]);
  assert.deepEqual(widgetColumns(DEFAULT_ORDER), {
    attention: 7, monthEnd: 5, money: 12, invoicesOutstanding: 6, billsOutstanding: 6, monthlyLedger: 12, reviewDocuments: 12, recentDocuments: 12,
  });
});

test("a moved order leaves no hole: a half panel with no partner fills its row, and the close stays the narrow one", () => {
  const swapped = widgetColumns(["monthEnd", "attention"] as DashboardWidgetId[]);
  assert.deepEqual([swapped.monthEnd, swapped.attention], [5, 7]);
  const spans = widgetColumns(["attention", "money", "monthEnd", "reviewDocuments"] as DashboardWidgetId[]);
  assert.deepEqual(spans, { attention: 12, money: 12, monthEnd: 6, reviewDocuments: 6 });
  assert.equal(widgetColumns(["invoicesOutstanding", "billsOutstanding", "reviewDocuments"] as DashboardWidgetId[]).reviewDocuments, 12);
});

test("an order saved before the new layout is not read back, and does not break the page", () => {
  const old = JSON.stringify(["recentDocuments", "moneyKpis", "income", "attention"]);
  assert.deepEqual(loadLayout(memoryStorage({ "accordai-dashboard-layout-v1:u": old }), "u"), DEFAULT_ORDER);
  assert.equal(layoutKey("u"), "accordai-dashboard-layout-v2:u");
  assert.deepEqual(loadLayout(memoryStorage({ [layoutKey("u")]: old }), "u").slice(0, 2), ["recentDocuments", "attention"],
    "panels that no longer exist are dropped");
});

test("each user has their own saved order, and it survives a reload", () => {
  const storage = memoryStorage();
  const custom = shiftWidget(DEFAULT_ORDER, "monthEnd", -1);
  assert.equal(saveLayout(storage, "user-1", custom), true);
  assert.deepEqual(loadLayout(storage, "user-1"), custom);
  assert.deepEqual(loadLayout(storage, "user-2"), DEFAULT_ORDER);
  assert.notEqual(layoutKey("user-1"), layoutKey("user-2"));
  assert.deepEqual(JSON.parse(storage.data[layoutKey("user-1")]), custom);
});

test("saving the default order stores nothing, and reset removes a saved order", () => {
  const storage = memoryStorage();
  saveLayout(storage, "user-1", shiftWidget(DEFAULT_ORDER, "monthEnd", 1));
  assert.ok(layoutKey("user-1") in storage.data);
  saveLayout(storage, "user-1", DEFAULT_ORDER);
  assert.equal(layoutKey("user-1") in storage.data, false);
  saveLayout(storage, "user-1", shiftWidget(DEFAULT_ORDER, "monthEnd", 1));
  assert.equal(resetLayout(storage, "user-1"), true);
  assert.deepEqual(loadLayout(storage, "user-1"), DEFAULT_ORDER);
  assert.deepEqual(storage.data, {});
});

test("a corrupt or old saved value falls back to the default order", () => {
  for (const raw of ["not json", "{\"a\":1}", "null", "[1,2,3]", "\"attention\""]) {
    assert.deepEqual(loadLayout(memoryStorage({ [layoutKey("u")]: raw }), "u"), DEFAULT_ORDER, raw);
  }
});

test("without usable browser storage the page still works: nothing throws and the default order is used", () => {
  assert.deepEqual(loadLayout(brokenStorage, "u"), DEFAULT_ORDER);
  assert.equal(saveLayout(brokenStorage, "u", shiftWidget(DEFAULT_ORDER, "monthEnd", 1)), false);
  assert.equal(resetLayout(brokenStorage, "u"), false);
  assert.deepEqual(loadLayout(null, "u"), DEFAULT_ORDER);
  assert.equal(saveLayout(null, "u", DEFAULT_ORDER), false);
  assert.equal(resetLayout(null, "u"), false);
});
