import { it } from "node:test";
import assert from "node:assert/strict";
import { retailStock, retailUnitCost } from "./retail-stock";
it("retail purchase adds stock and sale reduces it", () => { const p = { id: "p", opening_stock: 2, cost_price: 1000 }; const receipts = [{ product_id: "p", qty: 5, total_cost: 5000 }]; assert.equal(retailStock(p, receipts, []), 7); assert.equal(retailStock(p, receipts, [{ items: [{ product_id: "p", qty: 3 }] }]), 4); assert.equal(retailUnitCost(p, receipts), 1000); });
it("refund quantities return stock without losing the original sale", () => { const orders = [{ items: [{ product_id: "p", qty: 3 }] }, { items: [{ product_id: "p", qty: -3 }] }]; assert.equal(retailStock({ id: "p", opening_stock: 5 }, [], orders), 5); });
it("two merged sales preserve both deductions", () => { assert.equal(retailStock({ id: "p", opening_stock: 10 }, [], [{ items: [{ product_id: "p", qty: 2 }] }, { items: [{ product_id: "p", qty: 3 }] }]), 5); });
it("empty starter goods have zero stock, not unlimited", () => { assert.equal(retailStock({ id: "p" }, [], []), 0); });
import { retailStockMap, retailUnitCostMap } from "./retail-stock";
it("bulk stock and cost maps match the per-product rules", () => {
  const products = [{ id: "a", opening_stock: 2, cost_price: 1000 }, { id: "b", opening_stock: 1.5, cost_price: 400 }, { id: "c" }];
  const purchases = [{ product_id: "a", qty: 5, total_cost: 6000 }, { product_id: "b", qty: 2.25, total_cost: 900 }, { qty: 9, total_cost: 1 }];
  const orders = [{ items: [{ product_id: "a", qty: 3 }, { product_id: "b", qty: 0.75 }] }, { items: [{ product_id: "a", qty: -1 }, { product_id: "c", qty: 4 }] }];
  const stock = retailStockMap(products, purchases, orders), cost = retailUnitCostMap(products, purchases);
  for (const p of products) { assert.equal(stock.get(p.id), retailStock(p, purchases, orders)); assert.equal(cost.get(p.id), retailUnitCost(p, purchases)); }
  assert.equal(stock.get("c"), 0);
});
