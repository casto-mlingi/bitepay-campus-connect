import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogRows, stockMovements, ledgerBalances, appBalances, reconcile, changedForMirror } from "./catalog-mirror";
import { retailStock } from "./retail-stock";

const src = {
  products: [
    { id: "p1", store_id: "s1", name: "Soda", barcode: "6001", opening_stock: 10, cost_price: 500, price: 800, created_at: 1 },
    { id: "p2", store_id: "s1", name: "Bread", opening_stock: 0, price: 1500 },
    { id: "px", store_id: "s2", name: "Other shop", opening_stock: 99 },
  ],
  purchases: [
    { id: "b1", store_id: "s1", product_id: "p1", qty: 24, total_cost: 12000, date: 5 },
    { id: "b2", store_id: "s1", raw_id: "r1", qty: 3, total_cost: 1, date: 6 },
  ],
  orders: [
    { id: "o1", store_id: "s1", items: [{ product_id: "p1", qty: 2 }, { product_id: "p1", qty: 1 }, { product_id: "dish", qty: 1 }], created_at: 7, shift_id: "sh1" },
    { id: "o2", store_id: "s1", items: [{ product_id: "p1", qty: -1 }], created_at: 8 },
    { id: "o3", store_id: "s1", items: [{ product_id: "p2", qty: 4 }], created_at: 9 },
  ],
};
const s1 = new Set(["s1"]);

test("ledger equals the app's retail stock rule for every item (before the zero clamp)", () => {
  const ledger = ledgerBalances(stockMovements(src, s1));
  const app = appBalances(src, s1);
  assert.equal(ledger.get("p1"), 10 + 24 - 3 + 1);
  assert.equal(ledger.get("p1"), retailStock(src.products[0], src.purchases as never, src.orders as never));
  assert.equal(ledger.get("p2"), -4, "overselling shows as a negative balance, not hidden");
  assert.deepEqual(reconcile(app, ledger).mismatches, []);
});

test("movement ids are fixed by their source, so re-running never double counts", () => {
  const a = stockMovements(src, s1), b = stockMovements(src, s1);
  assert.deepEqual(a.map((m) => m.id), b.map((m) => m.id));
  assert.equal(new Set(a.map((m) => m.id)).size, a.length);
  assert.deepEqual(a.map((m) => m.id).sort(), ["buy:b1", "open:p1", "sale:o1:p1", "sale:o2:p1", "sale:o3:p2"]);
  assert.equal(a.find((m) => m.id === "sale:o1:p1")!.quantity, -3, "two lines of one item on one sale combine");
  assert.equal(a.find((m) => m.id === "sale:o2:p1")!.movement_type, "refund");
  assert.ok(!a.some((m) => m.product_id === "dish" || m.store_id === "s2"), "no dishes, no other stores");
});

test("catalog rows carry the retail fields and only the chosen stores", () => {
  const rows = catalogRows(src.products, s1);
  assert.deepEqual(rows.map((r) => r.id), ["p1", "p2"]);
  assert.equal(rows[0].barcode, "6001"); assert.equal(rows[1].barcode, null); assert.equal(rows[0].unit, "pcs");
});

test("reconciliation reports exactly the products that differ", () => {
  const app = appBalances(src, s1);
  const ledger = new Map(ledgerBalances(stockMovements(src, s1)));
  ledger.set("p1", 5);
  ledger.delete("p2");
  const r = reconcile(app, ledger);
  assert.equal(r.products, 2); assert.equal(r.matching, 0);
  assert.deepEqual(r.mismatches.map((m) => m.product_id).sort(), ["p1", "p2"]);
  assert.equal(r.missingInLedger, 1);
});

test("an upload's change set mirrors only its new sale lines", () => {
  const out = changedForMirror({ orders: [{ id: "o9", store_id: "s1", items: [{ product_id: "p1", qty: 1 }] }] }, s1, new Set(["p1", "p2"]));
  assert.deepEqual(out.catalog, []);
  assert.deepEqual(out.movements.map((m) => m.id), ["sale:o9:p1"]);
});
