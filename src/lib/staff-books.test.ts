import { it } from "node:test";
import assert from "node:assert/strict";
import { stockLosses, debtCosts, debtMoves } from "./staff-books";

it("values wasted stock at average cost", () => {
  const rows = [{ id: "b", date: 1, qty: 10, total_cost: 1000, product_id: "p" }, { id: "w", date: 2, qty: -2, total_cost: 0, product_id: "p", waste_reason: "Expired" }];
  assert.equal(stockLosses(rows)[0].amount, 200);
});
it("counts deductions and write-offs as costs, not cash repayments", () => {
  const pay = (method: "cash" | "salary" | "writeoff") => ({ id: method, store_id: "s", staff_id: "c", amount: 100, method, created_at: 1 });
  const all = [pay("cash"), pay("salary"), pay("writeoff")];
  assert.equal(debtCosts(all).length, 2);
  assert.equal(debtMoves([], all).reduce((n, m) => n + m.amount, 0), 300);
});
