import { it } from "node:test";
import assert from "node:assert/strict";
import { staffPerformance, progress } from "./staff-performance";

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

it("compares the same days of earlier months and skips time before joining", () => {
  const now = new Date(2026, 11, 15, 12).getTime();
  const sale = (month: number, day: number, total: number) => ({ cashier_id: "c", created_at: new Date(2026, month, day).getTime(), total_amount: total });
  const data = { orders: [sale(11, 3, 300), sale(10, 3, 200), sale(10, 28, 999)], shifts: [], grns: [], purchases: [] };
  const sales = progress({ id: "c", name: "C", role: "cashier" }, data, new Date(2026, 10, 1).getTime(), now)[0];
  assert.equal(sales.average, 200);
  assert.equal(sales.change, 50);
});
