import { it } from "node:test";
import assert from "node:assert/strict";
import { staffPerformance } from "./staff-performance";

it("counts a cashier's own completed sales and shift hours", () => {
  const data = {
    orders: [{ cashier_id: "c", created_at: 5, total_amount: 1000 }, { cashier_id: "c", created_at: 6, total_amount: 500, reversed: true }, { cashier_id: "x", created_at: 5, total_amount: 900 }],
    shifts: [{ cashier_id: "c", opened_at: 0, closed_at: 7_200_000 }], grns: [], purchases: [],
  };
  const f = Object.fromEntries(staffPerformance({ id: "c", name: "C", role: "cashier" }, 0, 100, data));
  assert.equal(f["Sales (TZS)"], "1,000");
  assert.equal(f["Customers served"], "1");
  assert.equal(f["Hours on shift"], "2.0");
});
