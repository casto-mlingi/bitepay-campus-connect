import { it } from "node:test";
import assert from "node:assert/strict";
import { buildReturn, returnable, receiptFromScan, receiptScanText, reasonSummary } from "./returns";
import { returnCases } from "./return-cases";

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

const basket = { id: "b", total_amount: 10000, items: [{ product_id: "a", name: "A", price: 1000, qty: 4 }, { product_id: "b", name: "B", price: 2000, qty: 2 }, { product_id: "c", name: "C", price: 2000, qty: 1 }] } as never;

it("one return can hold several items, each with its own reason, quantity and route", () => {
  const cost = (id: string) => ({ a: 600, b: 1200, c: 1500 })[id] ?? 0;
  const back = buildReturn(basket, [], [
    { index: 0, qty: 1, reason: "Expired", held: true },          // A: only 1 of the 4 comes back
    { index: 1, qty: 2, reason: "Customer changed mind", held: false },
    { index: 2, qty: 1, reason: "Damaged or faulty", held: true },
  ], false, "", cost)!;
  assert.equal(back.amount, 1000 + 4000 + 2000);
  assert.deepEqual(back.items.map((i) => [i.name, i.qty, i.held ?? false, i.return_reason, i.unit_cost]), [
    ["A", -1, true, "Expired", 600], ["B", -2, false, "Customer changed mind", 1200], ["C", -1, true, "Damaged or faulty", 1500],
  ]);
  assert.equal(reasonSummary([{ index: 0, qty: 1, reason: "Expired" }, { index: 1, qty: 1, reason: "Expired" }, { index: 2, qty: 1, reason: "Other" }]), "Expired, Other");
  assert.equal(reasonSummary([{ index: 0, qty: 1 }], "Wrong item"), "Wrong item");
});

it("only the held items of a mixed return become inspection cases, and A can come back in parts", () => {
  const first = buildReturn(basket, [], [{ index: 0, qty: 1, reason: "Expired", held: true }, { index: 1, qty: 2, reason: "Customer changed mind", held: false }], false, "", () => 600)!;
  const credit1 = { id: "cn1", reversal_of: "b", is_reversal: true, created_at: 1, cancel_reason: "Expired, Customer changed mind", items: first.items } as never;
  const cases = returnCases([basket, credit1]);
  assert.equal(cases.length, 1);
  assert.deepEqual([cases[0].name, cases[0].qty, cases[0].reason], ["A", 1, "Expired"]);
  assert.deepEqual(returnable(basket, [credit1]), [3, 0, 1]);
  const second = buildReturn(basket, [credit1], [{ index: 0, qty: 2, reason: "Damaged or faulty", held: true }], false, "", () => 600)!;
  assert.equal(second.amount, 2000);
  assert.equal(buildReturn(basket, [credit1], [{ index: 0, qty: 4, reason: "Other", held: true }], false), null, "no more than what is left");
});
