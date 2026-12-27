import { it } from "node:test";
import assert from "node:assert/strict";
import { accountability } from "./staff-accountability";

it("separates shortages, voids and returns for one person", () => {
  const shifts = [{ cashier_id: "c", opened_at: 1, closed_at: 5, cash_variance: -500, voids: [{ price: 100, qty: 2, at: 3 }] }, { cashier_id: "c", opened_at: 6, closed_at: 8, cash_variance: 50 }, { cashier_id: "x", opened_at: 1, closed_at: 5, cash_variance: -9 }];
  const orders = [{ cashier_id: "c", created_at: 2, total_amount: 1000 }, { cashier_id: "c", created_at: 4, total_amount: -100, is_reversal: true }];
  const a = accountability("c", 0, 10, orders, shifts);
  assert.deepEqual([a.shortCount, a.shortValue, a.overValue, a.voidValue, a.voidRate, a.returnRate], [1, 500, 50, 200, 20, 10]);
});
