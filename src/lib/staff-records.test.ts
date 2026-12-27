import { it } from "node:test";
import assert from "node:assert/strict";
import { recordBlock } from "./staff-records";

it("stops self-records and supervisors writing about their seniors", () => {
  const sup = { id: "s", isSupervisor: true, isOwner: false };
  assert.equal(recordBlock(sup, { id: "c", role: "cashier" }), "");
  assert.ok(recordBlock(sup, { id: "s", role: "supervisor" }));
  assert.ok(recordBlock(sup, { id: "o", role: "owner" }));
});
