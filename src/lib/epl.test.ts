import { it } from "node:test";
import assert from "node:assert/strict";
import { eplLabel, EPL } from "./epl";

it("keeps everything inside the safe area, even with long text and big prices", () => {
  const out = eplLabel({ shop: "Asante Supermarket", name: "Asante Towel Assorted Extra Large Family Pack With A Very Long Name", price: 12500000, barcode: "6001234567890", copies: 3 }, 99, 99);
  for (const m of out.matchAll(/^[AB](\d+),(\d+),/gm)) {
    assert.ok(Number(m[1]) <= EPL.width && Number(m[2]) <= EPL.height);
  }
  assert.match(out, /q609\nQ406,24/);
  assert.match(out, /P3\n$/);
  assert.doesNotMatch(out, /\^XA/);
});
