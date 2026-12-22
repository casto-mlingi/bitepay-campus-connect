import { it } from "node:test";
import assert from "node:assert/strict";
import { buildReturn, returnable } from "./returns";

const sale = { id: "s", total_amount: 3000, items: [{ product_id: "a", name: "A", price: 1000, qty: 3 }] } as never;

it("refunds part of a sale and stops over-returns", () => {
  const back = buildReturn(sale, [], [{ index: 0, qty: 2 }], false)!;
  assert.equal(back.amount, 2000);
  const credit = { reversal_of: "s", items: back.items } as never;
  assert.deepEqual(returnable(sale, [credit]), [1]);
  assert.equal(buildReturn(sale, [credit], [{ index: 0, qty: 2 }], false), null);
});
