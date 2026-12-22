import { it } from "node:test";
import assert from "node:assert/strict";
import { staffDebtBalances, CASH_DEBT_FROM } from "./staff-debts";

it("charges a short drawer to the cashier, but not surpluses or old shifts", () => {
  const s = (id: string, at: number, v: number) => ({ id, store_id: "x", closed_at: at, cashier_id: "c", cash_variance: v });
  const r = staffDebtBalances([s("1", CASH_DEBT_FROM + 1, -500), s("2", CASH_DEBT_FROM + 1, 200), s("3", CASH_DEBT_FROM - 1, -900)], []);
  assert.equal(r.get("c")?.balance, 500);
});

it("adds staff credit to the debt and removes it when reversed", () => {
  const o = (id: string, amount: number) => ({ id, staff_debtor_id: "c", total_amount: amount, created_at: 1 });
  assert.equal(staffDebtBalances([], [], [o("1", 800)]).get("c")?.balance, 800);
  assert.equal(staffDebtBalances([], [], [o("1", 800), o("2", -800)]).get("c")?.balance, 0);
});
