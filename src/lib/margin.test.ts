import { it } from "node:test";
import assert from "node:assert/strict";
import { productTotals, judge, DEFAULT_POLICY } from "./margin";

const sale = { total_amount: 1800, cost_amount: 1200, created_at: 5, items: [{ product_id: "a", name: "A", price: 1000, qty: 1 }, { product_id: "b", name: "B", price: 500, qty: 2 }] };

it("shares discounts and saved cost, and a return cancels its sale", () => {
  const cost = (id: string) => (id === "a" ? 800 : 200);
  const t = productTotals([sale], 0, 10, cost);
  assert.equal(t.get("a")!.revenue, 900);
  assert.equal(t.get("a")!.cost, 800);
  const back = { ...sale, total_amount: -1800, cost_amount: -1200, items: sale.items.map((i) => ({ ...i, qty: -i.qty })) };
  assert.equal(productTotals([sale, back], 0, 10, cost).get("a")!.revenue, 0);
});
it("respects approvals until their review date, but never a loss", () => {
  const e = { min: 5, reason: "traffic", by: "o", at: 1, review: "2027-01-01" };
  assert.equal(judge(100, 92, "x", DEFAULT_POLICY, e, "2026-12-24").status, "Approved");
  assert.equal(judge(100, 97, "x", DEFAULT_POLICY, e, "2026-12-24").status, "Below target");
  assert.equal(judge(100, 110, "x", DEFAULT_POLICY, e, "2026-12-24").status, "Loss");
  assert.equal(judge(100, 92, "x", DEFAULT_POLICY, e, "2027-02-01").status, "Critical");
});
