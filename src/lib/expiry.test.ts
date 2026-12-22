import { it } from "node:test";
import assert from "node:assert/strict";
import { onHand } from "./expiry";

it("counts only what is still on hand as expired", () => {
  const b = [{ item_id: "a", expiry: "2026-12-01", pieces: 10 }, { item_id: "a", expiry: "2027-01-01", pieces: 10 }];
  assert.equal(onHand(14, b, "2026-12-22").expired, 4);
  assert.equal(onHand(8, b, "2026-12-22").expired, 0);
});
