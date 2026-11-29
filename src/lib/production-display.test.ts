import { it } from "node:test";
import { strict as assert } from "node:assert";
import { productionDishCost } from "./production-display";
const link = (name: string, quantity: number) => ({ product_id: "dish", commodity_name: name, quantity, unit: "pcs", store_id: "store" });
const pot = (name: string, cost: number | null, created_at = 1) => ({ name, unit_cost: cost, created_at, unit: "pcs", store_id: "store" });
const batch = { product_id: "dish", plates: 40, unit_cost: 9999, created_at: 1 };
it("mapped dishes total actual pot costs without also adding the old dish batch", () => {
  assert.equal(productionDishCost("dish", [link("Wali", 1), link("Maharage", 0.5)], [pot("Wali", 500), pot("Maharage", 1000)], [batch]), 1000);
});
it("missing ingredient cost stays unknown rather than showing a false profitable margin", () => {
  assert.equal(productionDishCost("dish", [link("Wali", 1), link("Maharage", 1)], [pot("Wali", 500), pot("Maharage", null)], [batch]), null);
});
it("latest pot evidence cannot be replaced by older known costs or another unit/store", () => {
  assert.equal(productionDishCost("dish", [link("Wali", 1)], [pot("Wali", 500), pot("Wali", null, 2), { ...pot("Wali", 50, 3), unit: "kg" }, { ...pot("Wali", 20, 4), store_id: "other" }], []), null);
});
it("unmapped legacy dishes retain their batch costs; dishes with no evidence stay unknown", () => {
  assert.equal(productionDishCost("dish", [], [], [batch]), 9999);
  assert.equal(productionDishCost("missing", [], [], [batch]), null);
});