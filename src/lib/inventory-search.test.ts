import { it } from "node:test";
import assert from "node:assert/strict";
import { inventorySearchMatches } from "./inventory-search";

it("scans match the whole barcode and preserve leading zeros", () => {
  const p = { name: "Bread", category: "Bakery", barcode: "00123" };
  assert.equal(inventorySearchMatches(p, " 00123 ", true), true);
  assert.equal(inventorySearchMatches(p, "123", true), false);
  assert.equal(inventorySearchMatches({ ...p, barcode: "001234" }, "00123", true), false);
});
it("unknown scans do not match names, SKUs or items without barcodes", () => {
  assert.equal(inventorySearchMatches({ name: "00123", category: "Bakery", sku: "00123" }, "00123", true), false);
});
it("duplicate barcodes return every exact match including zero-stock items", () => {
  const items = [{ name: "Bread", category: "Bakery", barcode: "00123", stock: 0 }, { name: "Flour", category: "Bakery", barcode: "00123", stock: 4 }];
  assert.equal(items.filter((p) => inventorySearchMatches(p, "00123", true)).length, 2);
});
it("manual typing and clearing keep the existing text search", () => {
  const p = { name: "Bread", category: "Bakery", sku: "AB01", barcode: "00123" };
  for (const q of ["bread", "BAKERY", "AB0", "123", ""]) assert.equal(inventorySearchMatches(p, q, false), true);
  assert.equal(inventorySearchMatches(p, "unknown", false), false);
});