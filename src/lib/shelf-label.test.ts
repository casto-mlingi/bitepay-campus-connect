import { it } from "node:test";
import assert from "node:assert/strict";
import { code128 } from "./code128";
import { nextBarcodes } from "./shelf-label";

it("numbers missing barcodes without reusing any", () => {
  assert.deepEqual(nextBarcodes(["000001591", "6001234567890"], 2), ["000001592", "000001593"]);
});
it("encodes a Code 128 symbol with start and stop bars", () => {
  assert.match(code128("000001591"), /^11010010000[01]+1100011101011$/); // odd length: set B
  assert.equal(code128("001591").length, 11 * 5 + 13);
});
