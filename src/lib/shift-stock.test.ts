import { test } from "node:test";
import assert from "node:assert/strict";
import { stockCountEnabled, canAutofillCount, shiftMovedProductIds, autofillCountLines, mergeCountEdit } from "./shift-stock";

test("shops default to cash-only closing; food keeps its stock count; owner choice wins", () => {
  assert.equal(stockCountEnabled({}, true), false);
  assert.equal(stockCountEnabled({}, false), true);
  assert.equal(stockCountEnabled({ shift_stock_count: true }, true), true);
  assert.equal(stockCountEnabled({ shift_stock_count: false }, false), false);
  assert.equal(stockCountEnabled(null, true), false);
});

test("cashiers autofill only with manager permission; managers always may; waiters never", () => {
  assert.equal(canAutofillCount({}, "cashier"), false);
  assert.equal(canAutofillCount({ allow_cashier_count_autofill: true }, "cashier"), true);
  assert.equal(canAutofillCount({}, "supervisor"), true);
  assert.equal(canAutofillCount({}, "owner"), true);
  assert.equal(canAutofillCount({ allow_cashier_count_autofill: true }, "waiter"), false);
  assert.equal(canAutofillCount({ allow_cashier_count_autofill: true }, "kitchen"), false);
});

test("only items moved on this shift are listed, refunds included", () => {
  const orders = [
    { shift_id: "s1", items: [{ product_id: "a", qty: 2 }, { product_id: "b", qty: 1 }] },
    { shift_id: "s2", items: [{ product_id: "c", qty: 1 }] },
    { shift_id: "s1", items: [{ product_id: "d", qty: -1 }, { product_id: "a", qty: 1 }] },
    { items: [{ product_id: "e", qty: 1 }] },
  ];
  assert.deepEqual(shiftMovedProductIds("s1", orders), ["a", "b", "d"]);
  assert.deepEqual(shiftMovedProductIds("none", orders), []);
});

test("autofilled lines copy the system quantity and carry the audit mark", () => {
  const lines = autofillCountLines([{ product_id: "a", name: "Soda", expected: 12 }, { product_id: "b", name: "Bread", expected: -2 }], "cashier1", 1000);
  assert.deepEqual(lines[0], { product_id: "a", name: "Soda", expected: 12, counted: 12, is_autofilled: true, autofilled_by: "cashier1", autofilled_at: 1000 });
  assert.equal(lines[1].counted, 0, "negative system stock is never copied as a count");
});

test("changing an autofilled number turns it into a typed count; unchanged keeps the mark", () => {
  const [line] = autofillCountLines([{ product_id: "a", name: "Soda", expected: 12 }], "c1", 5);
  assert.equal(mergeCountEdit(line, 12), line);
  const typed = mergeCountEdit(line, 10);
  assert.deepEqual(typed, { product_id: "a", name: "Soda", expected: 12, counted: 10 });
});
