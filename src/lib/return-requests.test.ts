import test from "node:test";
import assert from "node:assert/strict";
import { approverByPin, approversOf, creditIdFor, decided, pendingOnOrder, requestState, requestsOf, returnNeedsApproval, roleInStore, type ReturnRequest } from "./return-requests";

const plain = (p: { staff_pin?: string }, pin: string) => p.staff_pin === pin; // stands in for the hashed PIN check
const people = [
  { id: "c1", full_name: "Amina", role: "staff", staff_role: "cashier", store_id: "s1", staff_pin: "1111" },
  { id: "s1", full_name: "Juma", role: "staff", staff_role: "supervisor", store_id: "s1", staff_pin: "2222" },
  { id: "o1", full_name: "Gwamaka", role: "staff", staff_role: "owner", store_id: "s1", staff_pin: "3333" },
  { id: "d1", full_name: "Disabled Sup", role: "staff", staff_role: "supervisor", store_id: "s1", staff_pin: "4444", disabled: true },
  { id: "x1", full_name: "Other store sup", role: "staff", staff_role: "supervisor", store_id: "s2", staff_pin: "5555" },
  { id: "m1", full_name: "Both stores", role: "staff", staff_role: "cashier", store_id: "s2", staff_pin: "6666", memberships: [{ store_id: "s1", staff_role: "supervisor" }, { store_id: "s2", staff_role: "cashier" }] },
  { id: "n1", full_name: "No PIN sup", role: "staff", staff_role: "supervisor", store_id: "s1" },
  { id: "k1", full_name: "A customer", role: "customer", staff_role: "owner", store_id: "s1", staff_pin: "7777" },
];
const req = (over: Partial<ReturnRequest> = {}): ReturnRequest => ({
  id: "r1", store_id: "s1", order_id: "o-1", receipt_no: "R-100", lines: [{ index: 0, qty: 1, reason: "Wrong item" }], summary: ["1 × Sugar"], amount: 3000, tender: "cash",
  shift_id: "sh1", status: "pending", by_id: "c1", by_name: "Amina", created_at: 100, updated_at: 100, ...over,
});

test("only a cashier needs someone else's PIN", () => {
  assert.equal(returnNeedsApproval("cashier"), true);
  assert.equal(returnNeedsApproval("grn_manager"), true);
  assert.equal(returnNeedsApproval(undefined), true);
  assert.equal(returnNeedsApproval("supervisor"), false);
  assert.equal(returnNeedsApproval("owner"), false);
});

test("a person's role is read per store", () => {
  assert.equal(roleInStore(people[5], "s1"), "supervisor");
  assert.equal(roleInStore(people[5], "s2"), "cashier");
  assert.equal(roleInStore(people[1], "s9"), undefined);
});

test("approvers are this store's active supervisors and owners who have a PIN", () => {
  assert.deepEqual(approversOf(people, "s1").map((p) => p.id), ["s1", "o1", "m1"]);
});

test("a PIN names the supervisor or owner who typed it, and nobody else", () => {
  assert.equal(approverByPin(people, "s1", "2222", plain)?.full_name, "Juma");
  assert.equal(approverByPin(people, "s1", " 3333 ", plain)?.full_name, "Gwamaka");
  assert.equal(approverByPin(people, "s1", "6666", plain)?.full_name, "Both stores", "works through a membership");
  assert.equal(approverByPin(people, "s1", "1111", plain), null, "the cashier's own PIN is not an approval");
  assert.equal(approverByPin(people, "s1", "4444", plain), null, "a disabled supervisor cannot approve");
  assert.equal(approverByPin(people, "s1", "5555", plain), null, "a supervisor of another store cannot approve here");
  assert.equal(approverByPin(people, "s1", "7777", plain), null, "a customer record is never an approver");
  assert.equal(approverByPin(people, "s1", "9999", plain), null);
  assert.equal(approverByPin(people, "s1", "", plain), null);
  assert.equal(approverByPin(people, "s1", "12", plain), null, "a PIN is 4 to 6 digits");
  assert.equal(approverByPin(people, "s2", "5555", plain)?.id, "x1");
});

test("a request waits only while the cashier's shift is open", () => {
  assert.equal(requestState(req(), new Set(["sh1"])), "pending");
  assert.equal(requestState(req(), new Set(["sh2"])), "expired");
  assert.equal(requestState(req({ shift_id: undefined }), new Set(["sh1"])), "expired");
  assert.equal(requestState(req({ status: "approved" }), new Set()), "approved", "a decided request keeps its status");
});

test("a decision makes a new copy and never edits the old row", () => {
  const before = req();
  const frozen = Object.freeze({ ...before });
  const after = decided(frozen, "approved", { id: "s1", name: "Juma" }, 500, { credit_id: creditIdFor(before), credit_no: "CN-7" });
  assert.equal(before.status, "pending");
  assert.deepEqual([after.status, after.decided_by_name, after.decided_at, after.updated_at, after.credit_id, after.credit_no], ["approved", "Juma", 500, 500, "rtn-r1", "CN-7"]);
  assert.equal(after.amount, 3000);
  assert.equal(decided(before, "rejected", { id: "o1", name: "Gwamaka" }, 600, { note: "Past the return days" }).note, "Past the return days");
});

test("the credit note id comes from the request, so approving twice cannot refund twice", () => {
  assert.equal(creditIdFor(req()), creditIdFor(req({ status: "approved" })));
  assert.notEqual(creditIdFor(req()), creditIdFor(req({ id: "r2" })));
});

test("lists: newest first, one store, one pending request per sale", () => {
  const all = [req({ id: "a", created_at: 1 }), req({ id: "b", created_at: 3, status: "approved" }), req({ id: "c", created_at: 2, store_id: "s2" }), req({ id: "d", created_at: 4, order_id: "o-2" })];
  assert.deepEqual(requestsOf(all, "s1").map((r) => r.id), ["d", "b", "a"]);
  assert.equal(pendingOnOrder(all, "o-1")?.id, "a", "the approved one on the same sale is not pending");
  assert.equal(pendingOnOrder(all, "o-9"), undefined);
});
