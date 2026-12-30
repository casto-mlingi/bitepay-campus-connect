import { it } from "node:test";
import assert from "node:assert/strict";
import { buildReturn, returnable, receiptFromScan, receiptScanText } from "./returns";

const sale = { id: "s", total_amount: 3000, items: [{ product_id: "a", name: "A", price: 1000, qty: 3 }] } as never;

it("refunds part of a sale and stops over-returns", () => {
  const back = buildReturn(sale, [], [{ index: 0, qty: 2 }], false)!;
  assert.equal(back.amount, 2000);
  const credit = { reversal_of: "s", items: back.items } as never;
  assert.deepEqual(returnable(sale, [credit]), [1]);
  assert.equal(buildReturn(sale, [credit], [{ index: 0, qty: 2 }], false), null);
});

it("marks held lines with reason and cost, and leaves shelf lines unmarked", () => {
  const cost = (id: string) => (id === "a" ? 640.456 : 0);
  const held = buildReturn(sale, [], [{ index: 0, qty: 1 }], true, "Expired", cost)!;
  assert.deepEqual(held.items[0], { product_id: "a", name: "A", price: 1000, qty: -1, held: true, unit_cost: 640.46, return_reason: "Expired" });
  const shelf = buildReturn(sale, [], [{ index: 0, qty: 1 }], false, "Customer changed mind", cost)!;
  assert.equal(shelf.items[0].held, undefined);
  assert.equal(shelf.items[0].return_reason, "Customer changed mind");
  assert.equal(held.amount, shelf.amount);
});

it("reads the receipt number out of a scan", () => {
  assert.equal(receiptFromScan("  R-20261230-0042\r\n"), "R-20261230-0042");
  assert.equal(receiptFromScan("Receipt: R-20261230-0042"), "R-20261230-0042");
  assert.equal(receiptFromScan("BP-1234"), "BP-1234");
  assert.equal(receiptFromScan(receiptScanText(" CN-1 ")), "CN-1");
});
