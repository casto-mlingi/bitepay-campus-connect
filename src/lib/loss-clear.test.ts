import test from "node:test";
import assert from "node:assert/strict";
import { clearedIds, previewClear, type LossClear } from "./loss-clear";
import { stockLosses } from "./staff-books";
import { storeBooks, type BranchData } from "./store-finance";

const day = 86_400_000;
const NOW = Date.UTC(2026, 11, 31, 12);
// Stock-count rows: `counted` is set; qty > 0 means stock found again (a negative loss), qty < 0 stock lost.
const count = (id: string, qty: number, value: number, at = NOW - day) => ({ id, store_id: "s1", date: at, qty, total_cost: 0, product_id: "p1", waste_reason: "Stock count", counted: 5, loss_value: value });
const waste = (id: string, qty: number, value: number) => ({ id, store_id: "s1", date: NOW - day, qty, total_cost: 0, product_id: "p1", waste_reason: "Expired", loss_value: value });
const bought = { id: "b1", store_id: "s1", date: NOW - 5 * day, qty: 10, total_cost: 10000, product_id: "p1" };
const rec = (over: Partial<LossClear>): LossClear => ({ id: "c1", store_id: "s1", created_at: NOW, updated_at: NOW, by_id: "own", by_name: "Owner", scope: "stocktake", to: NOW, ids: [], count: 0, found: 0, lost: 0, net: 0, ...over });

test("preview adds up stock found and stock lost, and leaves wastage out of a stock-count clear", () => {
  const rows = [bought, count("a", 4, -4000), count("b", 2, -2000), count("c", -1, 1000), waste("w", -3, 3000)];
  const p = previewClear(rows, [], { storeId: "s1", scope: "stocktake", to: NOW });
  assert.deepEqual([p.count, p.found, p.lost, p.net], [3, 6000, 1000, -5000]);
  assert.deepEqual(new Set(p.ids), new Set(["a", "b", "c"]));
  const all = previewClear(rows, [], { storeId: "s1", scope: "all", to: NOW });
  assert.deepEqual([all.count, all.found, all.lost, all.net], [4, 6000, 4000, -2000]);
});

test("rows after the chosen date, other stores and rows already cleared are left alone", () => {
  const rows = [count("a", 4, -4000), count("late", 1, -1000, NOW + day), { ...count("other", 1, -500), store_id: "s2" }, count("done", 2, -2000)];
  const p = previewClear(rows, [rec({ ids: ["done"] })], { storeId: "s1", scope: "stocktake", to: NOW });
  assert.deepEqual(p.ids, ["a"]);
  assert.equal(p.found, 4000);
});

test("a clear that was taken back covers nothing again", () => {
  const live = rec({ ids: ["a", "b"] }), back = rec({ id: "c2", ids: ["c"], undone_at: NOW });
  assert.deepEqual([...clearedIds([live, back], "s1")].sort(), ["a", "b"]);
  assert.equal(clearedIds([live], "s2").size, 0);
  assert.equal(previewClear([count("a", 4, -4000)], [back], { storeId: "s1", scope: "stocktake", to: NOW }).count, 1);
});

test("rows without a stored value use the average cost and rows worth nothing are skipped", () => {
  const noValue = { id: "n", store_id: "s1", date: NOW - day, qty: 5, total_cost: 0, product_id: "p1", waste_reason: "Stock count", counted: 9 };
  const zero = { ...count("z", 1, 0) };
  const p = previewClear([bought, noValue, zero], [], { storeId: "s1", scope: "stocktake", to: NOW });
  assert.deepEqual(p.ids, ["n"]);
  assert.equal(p.found, 5000);
});

test("stockLosses leaves out cleared rows, and the books follow", () => {
  const rows = [bought, count("a", 4, -4000), count("c", -1, 1000)];
  assert.equal(stockLosses(rows).length, 2);
  assert.deepEqual(stockLosses(rows, new Set(["a"])).map((e) => e.id), ["c"]);
  const base = { store: { id: "s1", business_type: "supermarket" }, orgId: "o", orders: [], purchases: rows, expenses: [], products: [], rawMaterials: [], batches: [], cookedCommodityBatches: [], cookedCommodityUsages: [], vendorPayments: [], fundTransfers: [], transactions: [], shifts: [], cash: 0, bank: 0, customers: [], receivableOrders: [], openBills: [], payLater: [] } as unknown as BranchData;
  const before = storeBooks(base), after = storeBooks({ ...base, lossClears: [rec({ ids: ["a"] })] });
  assert.equal(before.wasteEntries.reduce((n, e) => n + e.amount, 0), -3000);
  assert.equal(after.wasteEntries.reduce((n, e) => n + e.amount, 0), 1000);
  const undone = storeBooks({ ...base, lossClears: [rec({ ids: ["a"], undone_at: NOW })] });
  assert.equal(undone.wasteEntries.length, 2);
});
