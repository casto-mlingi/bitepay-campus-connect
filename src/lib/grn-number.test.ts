import { it } from "node:test";
import assert from "node:assert/strict";
import { nextGrnNo, grnLabel, prefillPackPrice } from "./grn";

it("numbers run per store", () => {
  assert.equal(nextGrnNo([{ store_id: "a", grn_no: 4 }, { store_id: "b", grn_no: 9 }, { store_id: "a" }], "a"), 5);
  assert.equal(grnLabel({ id: "abc-7f2a", grn_no: 5 }), "GRN-000005-7F2A");
  assert.notEqual(grnLabel({ id: "abc-1111", grn_no: 5 }), grnLabel({ id: "abc-2222", grn_no: 5 }));
});
it("prefills the pack price in the invoice's VAT basis", () => {
  assert.equal(prefillPackPrice(1000, 12, "exclusive", true), 12000);
  assert.equal(prefillPackPrice(1000, 12, "inclusive", true), 14160);
  assert.equal(prefillPackPrice(1180, 1, "exclusive", false), 1000);
});
