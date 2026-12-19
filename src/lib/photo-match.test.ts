import test from "node:test";
import assert from "node:assert/strict";
import { matchPhotos } from "./photo-match";

const items = [
  { id: "a", name: "Coca Cola 500ml", barcode: "6201234567890" },
  { id: "b", name: "Azam Juice", sku: "AZ-01", image: "/api/public/images/x" },
  { id: "c", name: "Sugar 1kg" }, { id: "d", name: "sugar 1KG" },
];

test("photos match by barcode, SKU, then name; unclear ones are listed, not guessed", () => {
  const r = matchPhotos(["6201234567890.jpg", "az01.PNG", "coca-cola_500ml (2).jpeg", "Sugar 1kg.jpg", "unknown.jpg"], items);
  assert.deepEqual(r.map((x) => x.itemId ?? null), ["a", "b", null, null, null]);
  assert.equal(r[0].by, "barcode");
  assert.equal(r[1].by, "sku");
  assert.equal(r[1].replaces, true);
  assert.match(r[2].reason!, /already matched/);
  assert.match(r[3].reason!, /2 items/);
  assert.match(r[4].reason!, /No item/);
});

test("name matching ignores case, punctuation and copy numbers", () => {
  const r = matchPhotos(["COCA_COLA-500ML (1).jpg"], items);
  assert.equal(r[0].itemId, "a");
});

import { intlPhone, customerMessage } from "./delivery";
test("customer messages: phone formats and stage text", () => {
  assert.equal(intlPhone("0712 345 678"), "255712345678");
  assert.equal(intlPhone("+255712345678"), "255712345678");
  assert.equal(intlPhone("712345678"), "255712345678");
  assert.equal(intlPhone("12"), null);
  const o = { id: "x", receipt_no: "W-1", store_id: "s", status: "in-progress", delivery_type: "delivery", payment_status: "unpaid", total_amount: 5000, customer_name: "Juma Ali" } as never;
  const m = customerMessage(o, "Asante Supermarket", "on_the_way");
  assert.match(m, /^Habari Juma, /);
  assert.match(m, /TZS 5,000/);
  assert.match(m, /Asante Supermarket$/);
});
