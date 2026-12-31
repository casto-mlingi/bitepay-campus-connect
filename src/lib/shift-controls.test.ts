import { it } from "node:test";
import { strict as assert } from "node:assert";
import { shiftTotals, validHandover, transferTotals, closeFigures, countFigures, needsCount, mayCountShift, validCount } from "./shift-controls";
it("5,000 deposited to bank reduces drawer and increases mobile/bank by 5,000", () => assert.deepEqual(transferTotals("s", [{ id: "t", store_id: "a", shift_id: "s", amount: 5000, from: "cash", created_at: 1 }]), { cash: -5000, mobile: 5000 }));
it("retained float plus manager drop equals counted cash", () => { assert.equal(validHandover(60000, 10000, 50000, 0), true); assert.equal(validHandover(60000, 10000, 49000, 0), false); });
it("shift counts topups, cash change and expenses exactly once", () => assert.deepEqual(shiftTotals("s", 10000, [{ shift_id: "s", cash_delta: 15000, bank_delta: 0 }, { shift_id: "s", cash_delta: -5000, bank_delta: 20000 }], [{ shift_id: "s", order_id: "o", type: "topup", amount: 5000, tender: "cash" }, { shift_id: "s", type: "topup", amount: 10000, tender: "cash" }, { shift_id: "s", type: "deduction", amount: 2000, wallet_payout: true }], [{ shift_id: "s", amount: 3000, method: "cash" }]), { expected_cash: 25000, expected_mobile: 20000 }));
it("closing without counting: the starting float stays, everything else is assumed to go to the safe", () => {
  assert.deepEqual(closeFigures(50000, 65300), { retained_float: 50000, cash_drop: 15300 });
  assert.deepEqual(closeFigures(50000, 30000), { retained_float: 30000, cash_drop: 0 }, "less than the float: all of it stays");
  assert.deepEqual(closeFigures(50000, -200), { retained_float: 0, cash_drop: 0 }, "never negative");
});
it("the manager's count replaces the assumption and gives the difference", () => {
  assert.deepEqual(countFigures(50000, 65300, 65300), { retained_float: 50000, cash_drop: 15300, cash_variance: 0 });
  assert.deepEqual(countFigures(50000, 65300, 64800), { retained_float: 50000, cash_drop: 14800, cash_variance: -500 }, "500 short");
  assert.deepEqual(countFigures(50000, 65300, 66000), { retained_float: 50000, cash_drop: 16000, cash_variance: 700 }, "700 over");
  assert.deepEqual(countFigures(50000, 65300, 20000), { retained_float: 20000, cash_drop: 0, cash_variance: -45300 });
  const c = countFigures(50000, 65300, 64800);
  assert.equal(validHandover(64800, c.retained_float, c.cash_drop, 0), true, "always a valid handover");
});
it("a shift waits for a count only after the simple close", () => {
  assert.equal(needsCount({ cashier_id: "k", closed_at: 5, verified_close: true }), true);
  assert.equal(needsCount({ cashier_id: "k", closed_at: 5, verified_close: true, counted_at: 9 }), false);
  assert.equal(needsCount({ cashier_id: "k", verified_close: true }), false, "still open");
  assert.equal(needsCount({ cashier_id: "k", closed_at: 5 }), false, "closed the old witnessed way: already counted");
});
it("only a supervisor or the owner counts, never the shift's own cashier; only the owner counts again", () => {
  const shift = { cashier_id: "k", closed_at: 5, verified_close: true };
  assert.equal(mayCountShift("supervisor", "m", shift).ok, true);
  assert.equal(mayCountShift("owner", "o", shift).ok, true);
  for (const role of ["cashier", "waiter", "grn_manager", "kitchen", "delivery", undefined]) assert.equal(mayCountShift(role, "m", shift).ok, false, String(role));
  assert.equal(mayCountShift("owner", "k", shift).ok, false, "not your own shift, even as owner");
  assert.equal(mayCountShift("supervisor", "k", shift).ok, false);
  const counted = { ...shift, counted_at: 9 };
  assert.equal(mayCountShift("supervisor", "m", counted).ok, false);
  assert.equal(mayCountShift("owner", "o", counted).ok, true);
  assert.equal(mayCountShift("owner", "o", { cashier_id: "k", closed_at: 5 }).ok, false, "a witnessed close is not counted again");
  assert.equal(mayCountShift("owner", "o", { cashier_id: "k", verified_close: true }).ok, false, "an open shift cannot be counted");
});
it("a count is a whole number of shillings, zero or more", () => {
  for (const n of [0, 1, 65300]) assert.equal(validCount(n), true);
  for (const n of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2]) assert.equal(validCount(n), false);
});
