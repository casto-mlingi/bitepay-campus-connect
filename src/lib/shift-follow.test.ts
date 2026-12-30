import test from "node:test";
import assert from "node:assert/strict";
import { ownOpenShifts, pickActiveShift } from "./shift-controls";
import { nextReceiptSeq } from "./receipt-seq";
import { deviceLabelFrom } from "./device-label";

const sh = (id: string, cashier: string, at: number, closed?: number, store = "s1") => ({ id, store_id: store, cashier_id: cashier, opened_at: at, closed_at: closed });

test("a cashier's open shift follows them to any device", () => {
  const shifts = [sh("A", "amina", 100), sh("B", "juma", 200), sh("old", "amina", 10, 50), sh("other", "amina", 300, undefined, "s2")];
  // device with no pointer at all (a second phone)
  assert.equal(pickActiveShift(shifts, "s1", "amina", null)?.id, "A");
  assert.equal(pickActiveShift(shifts, "s1", "juma", null)?.id, "B");
  // closed shifts and other stores never count
  assert.deepEqual(ownOpenShifts(shifts, "s1", "amina").map((s) => s.id), ["A"]);
  assert.equal(pickActiveShift(shifts, "s1", "nobody", null), null);
  assert.equal(pickActiveShift(shifts, null, "amina", null), null);
});

test("a shared till keeps working: a colleague with no shift of their own uses the shift the device points to", () => {
  const shifts = [sh("A", "amina", 100)];
  assert.equal(pickActiveShift(shifts, "s1", "supervisor", "A")?.id, "A");
  assert.equal(pickActiveShift(shifts, "s1", "supervisor", null), null);
  assert.equal(pickActiveShift(shifts, "s1", "supervisor", "gone"), null);
  // a closed shift is not active even if the device still points to it
  assert.equal(pickActiveShift([sh("A", "amina", 100, 200)], "s1", "amina", "A"), null);
});

test("your own shift beats the shift your device points to; with two of your own the pointer chooses, else the newest", () => {
  const shifts = [sh("A", "amina", 100), sh("B", "juma", 200), sh("A2", "amina", 300)];
  assert.equal(pickActiveShift(shifts, "s1", "amina", "B")?.id, "A2", "Juma's shift on this device does not hide Amina's own");
  assert.equal(pickActiveShift(shifts, "s1", "amina", null)?.id, "A2");
  assert.equal(pickActiveShift(shifts, "s1", "amina", "A")?.id, "A", "she picked the older one to close it");
});

test("receipt numbers continue after the highest one already seen today, on any device", () => {
  assert.deepEqual(nextReceiptSeq({ day: "20261231", n: 0 }, "20261231", []), { day: "20261231", n: 1 });
  assert.deepEqual(nextReceiptSeq({ day: "20261230", n: 40 }, "20261231", []), { day: "20261231", n: 1 }, "new day starts again");
  assert.deepEqual(nextReceiptSeq({ day: "20261231", n: 3 }, "20261231", ["R-20261231-001", "R-20261231-007", "R-20261230-099", "CN-20261231-009", undefined, "R-20261231-xyz"]), { day: "20261231", n: 8 });
  assert.deepEqual(nextReceiptSeq({ day: "20261231", n: 12 }, "20261231", ["R-20261231-007"]), { day: "20261231", n: 13 }, "this device is ahead");
});

test("device names", () => {
  assert.equal(deviceLabelFrom("Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit Chrome/120 Mobile Safari", true, 390), "Phone");
  assert.equal(deviceLabelFrom("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", true, 390), "Phone");
  assert.equal(deviceLabelFrom("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", true, 820), "Tablet");
  assert.equal(deviceLabelFrom("Mozilla/5.0 (Linux; Android 13; SM-T870) AppleWebKit Chrome/120 Safari", true, 800), "Tablet");
  assert.equal(deviceLabelFrom("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari", false, 1366), "Computer");
});
