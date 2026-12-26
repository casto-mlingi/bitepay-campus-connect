import { it } from "node:test";
import assert from "node:assert/strict";
import { matchStockRows } from "./stock-file";

it("updates only clear matches and never reads a blank as zero", () => {
  const items = [{ id: "x", name: "Item X", barcode: "1" }, { id: "y", name: "Item Y" }];
  const r = matchStockRows([{ Name: "item x", Quantity: 5 }, { Name: "Item Y", Quantity: "" }, { Name: "Other", Quantity: 2 }], items);
  assert.deepEqual([...r.found], [["x", 5]]);
  assert.equal(r.skipped.length, 2);
});
