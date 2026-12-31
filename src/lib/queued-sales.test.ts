import test from "node:test";
import assert from "node:assert/strict";
import { decideReplay, isOpenQueued, likelyRecorded, queuedAmount, REASON_LOOKS_SENT, REASON_NO_SHIFT, REASON_OTHER_SHIFT, QUEUE_VERSION, type QueuedLike } from "./queued-sales";

const T0 = 1_800_000_000_000;
const sale = (over: Partial<QueuedLike> = {}): QueuedLike => ({ id: "PQ-1", store_id: "s1", queued_at: T0, items: [{ product_id: "bread", price: 1500, qty: 3 }], cashier_id: "kas", v: QUEUE_VERSION, ...over });
const order = (over: Record<string, unknown> = {}) => ({ id: "O-1", store_id: "s1", items: [{ product_id: "bread", price: 1500, qty: 3 }], created_at: T0 + 60_000, cashier_id: "kas", ...over });

test("only a sale that is neither sent nor set aside is still waiting", () => {
  assert.equal(isOpenQueued(sale()), true);
  assert.equal(isOpenQueued(sale({ sent_at: T0 })), false);
  assert.equal(isOpenQueued(sale({ aside: { at: T0, reason: "x" } })), false);
  assert.equal(queuedAmount(sale()), 4500);
});

test("a sale that already became an order is marked sent and never recorded a second time", () => {
  const d = decideReplay(sale(), { activeShiftId: "sh1", orders: [order({ queue_id: "PQ-1", id: "O-77" })] });
  assert.deepEqual(d, { action: "recorded", order_id: "O-77" });
});

test("it waits when there is no shift, or when it was rung on another shift", () => {
  assert.deepEqual(decideReplay(sale(), { orders: [] }), { action: "blocked", reason: REASON_NO_SHIFT });
  assert.deepEqual(decideReplay(sale({ shift_id: "old" }), { activeShiftId: "sh1", orders: [] }), { action: "blocked", reason: REASON_OTHER_SHIFT });
  assert.deepEqual(decideReplay(sale({ shift_id: "sh1" }), { activeShiftId: "sh1", orders: [] }), { action: "run" });
});

test("a sale from an older version with no shift is sent onto the open shift", () => {
  assert.deepEqual(decideReplay(sale({ v: undefined }), { activeShiftId: "sh1", orders: [] }), { action: "run" });
});

test("a ghost left by an older version is spotted by its goods, cashier and time, and a person confirms", () => {
  const ghost = sale({ v: undefined });
  assert.equal(likelyRecorded(ghost, [order()])?.id, "O-1");
  assert.deepEqual(decideReplay(ghost, { activeShiftId: "sh1", orders: [order()] }), { action: "blocked", reason: REASON_LOOKS_SENT, match_order_id: "O-1" });
  // "it is a different sale" sends it anyway
  assert.deepEqual(decideReplay({ ...ghost, force_send: true }, { activeShiftId: "sh1", orders: [order()] }), { action: "run" });
});

test("the look-alike check does not fire for a different cashier, other goods, an earlier order, another store or a cancelled order", () => {
  const ghost = sale({ v: undefined });
  assert.equal(likelyRecorded(ghost, [order({ cashier_id: "other" })]), undefined);
  assert.equal(likelyRecorded(ghost, [order({ items: [{ product_id: "milk", price: 1500, qty: 3 }] })]), undefined);
  assert.equal(likelyRecorded(ghost, [order({ items: [{ product_id: "bread", price: 1500, qty: 2 }] })]), undefined);
  assert.equal(likelyRecorded(ghost, [order({ created_at: T0 - 1 })]), undefined);
  assert.equal(likelyRecorded(ghost, [order({ store_id: "s2" })]), undefined);
  assert.equal(likelyRecorded(ghost, [order({ status: "cancelled" })]), undefined);
  assert.equal(likelyRecorded(ghost, [order({ queue_id: "PQ-9" })]), undefined, "an order made from another queued sale is not this ghost");
});

test("a sale made by the current code is never second-guessed by the look-alike check", () => {
  // the cashier really sold the same basket twice: once offline, once online afterwards
  assert.deepEqual(decideReplay(sale(), { activeShiftId: "sh1", orders: [order()] }), { action: "run" });
});

test("the same goods in another order still match", () => {
  const ghost = sale({ v: undefined, items: [{ product_id: "a", price: 1, qty: 1 }, { product_id: "b", price: 1, qty: 2 }] });
  const o = order({ items: [{ product_id: "b", price: 1, qty: 1 }, { product_id: "a", price: 1, qty: 1 }, { product_id: "b", price: 1, qty: 1 }] });
  assert.equal(likelyRecorded(ghost, [o])?.id, "O-1");
});

import { mergeSnapshots } from "./snapshot-merge";

test("a sale marked sent on this phone is not brought back as waiting by the server's old copy", () => {
  const waiting = sale({ id: "PQ-9", queued_at: T0, updated_at: T0 } as Partial<QueuedLike>);
  const sent = { ...waiting, sent_at: T0 + 5000, order_id: "O-9", updated_at: T0 + 5000 };
  const merged = mergeSnapshots({ pendingSales: [sent] }, { pendingSales: [waiting] }) as { pendingSales: QueuedLike[] };
  assert.equal(merged.pendingSales.length, 1);
  assert.equal(isOpenQueued(merged.pendingSales[0]), false);
  // and the other way round: another phone that still holds the waiting copy cannot undo it
  const other = mergeSnapshots({ pendingSales: [waiting] }, { pendingSales: [sent] }) as { pendingSales: QueuedLike[] };
  assert.equal(isOpenQueued(other.pendingSales[0]), false);
});

test("a row from an older version, with no update time, loses to the version a person has since marked", () => {
  const legacy = sale({ id: "PQ-8", v: undefined });
  const marked = { ...legacy, sent_at: T0 + 9000, order_id: "O-8", updated_at: T0 + 9000 };
  const merged = mergeSnapshots({ pendingSales: [marked] }, { pendingSales: [legacy] }) as { pendingSales: QueuedLike[] };
  assert.equal(isOpenQueued(merged.pendingSales[0]), false);
});
