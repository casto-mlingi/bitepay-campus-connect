import { it } from "node:test";
import assert from "node:assert/strict";
import { nextStaffCode } from "./staff-code";

it("builds codes that keep counting up across roles", () => {
  assert.equal(nextStaffCode("Asante Supermarkets", "cashier", []), "ASA-CSH-0001");
  assert.equal(nextStaffCode("Asante", "supervisor", ["ASA-CSH-0007", undefined]), "ASA-SUP-0008");
});
