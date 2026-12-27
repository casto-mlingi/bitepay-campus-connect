import { it } from "node:test";
import assert from "node:assert/strict";
import { recordBlock, visibleRecords, keepRecords } from "./staff-records";

it("stops self-records and supervisors writing about their seniors", () => {
  const sup = { id: "s", isSupervisor: true, isOwner: false };
  assert.equal(recordBlock(sup, { id: "c", role: "cashier" }), "");
  assert.ok(recordBlock(sup, { id: "s", role: "supervisor" }));
  assert.ok(recordBlock(sup, { id: "o", role: "owner" }));
});

it("hides records from colleagues and never loses them on upload", () => {
  const record = { id: "r", store_id: "s", kind: "incident", type: "Other", text: "x", happened: "2026-12-01", by_id: "o", by: "O", at: 1 } as const;
  const person = (id: string, staff_role: string) => ({ id, store_id: "s", staff_role });
  const target = person("c", "cashier");
  assert.equal(visibleRecords([record], person("d", "cashier"), "d", target).length, 0);
  assert.equal(visibleRecords([record], target, "c", target).length, 1);
  assert.equal(keepRecords([record], [], person("d", "cashier"), "d", target).length, 1);
  assert.equal(keepRecords([], [record], person("d", "cashier"), "d", target).length, 0);
});
