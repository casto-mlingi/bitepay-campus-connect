import { it } from "node:test";
import { strict as assert } from "node:assert";
import { shiftTotals, validHandover, transferTotals, closeFigures, countFigures, needsCount, mayCountShift, validCount, isStaleShift, STALE_SHIFT_MS, salesOutsideShift } from "./shift-controls";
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

it("a shift open for a day or more is stale; a closed or fresh one is not", () => {
  const opened = 1_000_000;
  assert.equal(isStaleShift({ opened_at: opened }, opened + STALE_SHIFT_MS - 1), false);
  assert.equal(isStaleShift({ opened_at: opened }, opened + STALE_SHIFT_MS), true);
  assert.equal(isStaleShift({ opened_at: opened, closed_at: opened + 5 }, opened + 9 * STALE_SHIFT_MS), false);
});
it("sales outside the shift: same cashier, same store, inside the hours, other shift or none, no refunds", () => {
  const shift = { id: "A", store_id: "s", cashier_id: "k", opened_at: 100, closed_at: 200 };
  const row = (over: object) => ({ store_id: "s", cashier_id: "k", shift_id: "B", created_at: 150, total_amount: 1000, ...over });
  const r = salesOutsideShift(shift, [row({}), row({ shift_id: undefined, total_amount: 500 }), row({ shift_id: "A" }), row({ cashier_id: "x" }), row({ store_id: "t" }), row({ created_at: 99 }), row({ created_at: 201 }), row({ is_reversal: true, total_amount: -1000 }), row({ total_amount: 0 })], 999);
  assert.deepEqual(r, { count: 2, amount: 1500, withoutShift: 1 });
  assert.equal(salesOutsideShift({ ...shift, closed_at: undefined }, [row({ created_at: 900 })], 1000).count, 1, "an open shift looks up to now");
});
it("moving money between bank and a mobile network, or between two networks, never touches the drawer", () => {
  const row = (id: string, from: "cash" | "bank", to: "cash" | "bank", from_account: never | string, to_account: string) => ({ id, store_id: "a", shift_id: "s", amount: 7000, from, to, from_account, to_account, created_at: 1 }) as Parameters<typeof transferTotals>[1][number];
  assert.deepEqual(transferTotals("s", [row("t1", "bank", "bank", "bank", "mpesa"), row("t2", "bank", "bank", "mixx", "airtel")]), { cash: 0, mobile: -0 });
  assert.deepEqual(transferTotals("s", [row("t3", "cash", "bank", "cash", "mpesa")]), { cash: -7000, mobile: 7000 }, "cash into M-Pesa leaves the drawer");
  assert.deepEqual(transferTotals("s", [row("t4", "bank", "cash", "airtel", "cash")]), { cash: 7000, mobile: -7000 }, "Airtel money into the drawer");
});
