import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryQuote, distanceKm, paymentOptions, podReason, riderCash, ridersHoldingCash, deliveryStage, parseLocation, normalizeTzPhone, outstanding, onlineCollectionBlock, isOpenReceivable, onlineToCollect, canAssignRider, failAttempt, onTheRoad, LONG_ON_ROAD_MIN, type DeliveryOrderLike } from "./delivery";

const store = { store_lat: -6.8, store_lng: 39.28, delivery_free_km: 3, delivery_per_km: 1000 };
// ~0.009 degrees latitude ≈ 1 km
const north = (km: number) => ({ lat: -6.8 + km * 0.008993, lng: 39.28 });

test("distance is the straight line in km", () => {
  assert.equal(distanceKm({ lat: -6.8, lng: 39.28 }, north(5)), 5);
});

test("free inside the radius, every started km beyond is charged", () => {
  assert.deepEqual(deliveryQuote(store, north(2)), { ok: true, km: 2, fee: 0, free_km: 3, per_km: 1000 });
  assert.equal((deliveryQuote(store, north(3)) as { fee: number }).fee, 0);
  assert.equal((deliveryQuote(store, north(4.2)) as { fee: number }).fee, 2000, "1.2 km over = 2 started km");
  assert.equal((deliveryQuote(store, north(7)) as { fee: number }).fee, 4000);
});

test("max distance, missing pin and legacy flat fee", () => {
  const r = deliveryQuote({ ...store, delivery_max_km: 10 }, north(12));
  assert.equal(r.ok, false);
  assert.equal(deliveryQuote(store, null).ok, false);
  assert.deepEqual(deliveryQuote({ delivery_fee: 2500 }, null), { ok: true, km: null, fee: 2500, free_km: 3, per_km: 0 });
  assert.equal((deliveryQuote({ store_lat: -6.8, store_lng: 39.28 }, north(20)) as { fee: number }).fee, 0, "no per-km rate = free");
});

test("guests prepay; pay on delivery is for account holders up to the store limit", () => {
  const s = { pod_limit: 50000 };
  assert.equal(podReason(s, false, 10000, true), "Create an account to pay on delivery");
  assert.equal(podReason(s, true, 10000, true), null);
  assert.match(String(podReason(s, true, 60000, true)), /up to 50,000/);
  assert.match(String(podReason({}, true, 1000, true)), /does not take/);
  assert.match(String(podReason(s, true, 1000, false)), /home delivery/);
  const guest = paymentOptions(s, { signedIn: false, walletOn: true, lipaOn: true, total: 1000, delivery: true });
  assert.deepEqual(guest.filter((o) => o.allowed).map((o) => o.method), ["lipa"]);
});

test("rider cash: only cash held by the rider, minus handovers", () => {
  const orders = [
    { id: "a", store_id: "s", status: "completed" as const, delivery_type: "delivery" as const, payment_status: "paid" as const, total_amount: 10000, payments: [{ id: "p1", amount: 10000, tender: "cash" as const, held_by: "r1" }] },
    { id: "b", store_id: "s", status: "completed" as const, delivery_type: "delivery" as const, payment_status: "paid" as const, total_amount: 5000, payments: [{ id: "p2", amount: 5000, tender: "mobile" as const, held_by: "r1" }] },
    { id: "c", store_id: "s", status: "completed" as const, delivery_type: "delivery" as const, payment_status: "paid" as const, total_amount: 3000, payments: [{ id: "p3", amount: 3000, tender: "cash" as const, held_by: "r1" }] },
  ];
  assert.equal(riderCash(orders, [], "r1").total, 13000);
  assert.equal(riderCash(orders, [{ rider_id: "r1", payment_ids: ["p1"] }], "r1").total, 3000);
  assert.deepEqual(ridersHoldingCash(orders, [{ rider_id: "r1", payment_ids: ["p1", "p3"] }]), []);
});

test("stages", () => {
  const base = { id: "x", store_id: "s", delivery_type: "delivery" as const, total_amount: 1, status: "new" as const, payment_status: "unpaid" as const };
  assert.equal(deliveryStage({ ...base, payment_method: "lipa" }), "awaiting_payment");
  assert.equal(deliveryStage({ ...base, payment_method: "pod" }), "new");
  assert.equal(deliveryStage({ ...base, status: "ready", out_at: 1 }), "on_the_way");
  assert.equal(deliveryStage({ ...base, status: "ready" }), "packed");
  assert.equal(deliveryStage({ ...base, reversed: true }), "cancelled");
  assert.equal(outstanding({ total_amount: 5000, amount_paid: 2000, payment_status: "unpaid" }), 3000);
});

test("locations from map links and phones", () => {
  assert.deepEqual(parseLocation("https://www.google.com/maps/@-6.7924,39.2083,15z"), { lat: -6.7924, lng: 39.2083 });
  assert.deepEqual(parseLocation("https://maps.google.com/?q=-6.81,39.29"), { lat: -6.81, lng: 39.29 });
  assert.deepEqual(parseLocation("-6.81, 39.29"), { lat: -6.81, lng: 39.29 });
  assert.equal(parseLocation("Mbezi beach"), null);
  assert.equal(normalizeTzPhone("0754 123 456"), "255754123456");
  assert.equal(normalizeTzPhone("+255 654123456"), "255654123456");
  assert.equal(normalizeTzPhone("12345"), null);
});

/* ---------- Dispatch rules ---------- */

const ord = (o: Partial<DeliveryOrderLike> = {}): DeliveryOrderLike => ({ id: "o1", store_id: "s1", status: "ready", delivery_type: "delivery", channel: "online", payment_method: "pod", payment_status: "unpaid", total_amount: 5000, ...o });

test("the Sales desk cannot take money for an online order that is still in the delivery pipeline", () => {
  assert.match(onlineCollectionBlock(ord({ status: "new" }))!, /Online orders board/);
  assert.match(onlineCollectionBlock(ord({ status: "ready", out_at: 1 }))!, /rider takes the money/, "even while the rider is on the road");
  assert.equal(onlineCollectionBlock(ord({ status: "completed" })), null);
  assert.equal(onlineCollectionBlock(ord({ channel: undefined, status: "new" })), null, "ordinary sales are untouched");
  assert.equal(onlineCollectionBlock(ord({ reversed: true })), "This order was cancelled");
});

test("the Sales desk list holds only unpaid, live, non-online orders", () => {
  const base = { channel: undefined, payment_status: "unpaid" as const };
  assert.equal(isOpenReceivable(base), true);
  assert.equal(isOpenReceivable({ ...base, channel: "online" }), false, "online orders belong to the delivery board");
  assert.equal(isOpenReceivable({ ...base, reversed: true }), false, "a cancelled unpaid order must not stay collectable");
  assert.equal(isOpenReceivable({ ...base, is_reversal: true }), false);
  assert.equal(isOpenReceivable({ ...base, closed_out: true }), false);
  assert.equal(isOpenReceivable({ ...base, payment_status: "paid" }), false);
});

test("online orders waiting for collection on delivery are counted for the notice", () => {
  const list = [
    ord({ id: "a", total_amount: 5000 }),
    ord({ id: "b", total_amount: 3000, amount_paid: 1000 }),
    ord({ id: "c", payment_method: "wallet", payment_status: "paid" }),
    ord({ id: "d", payment_method: "lipa" }),
    ord({ id: "e", status: "completed", payment_status: "paid" }),
    ord({ id: "f", reversed: true }),
  ];
  assert.deepEqual(onlineToCollect(list), { count: 2, total: 7000 });
});

test("a rider can be chosen after the order is accepted and until the rider leaves", () => {
  assert.equal(canAssignRider(ord({ status: "new" })), false, "accept first");
  assert.equal(canAssignRider(ord({ status: "in-progress" })), true, "while it is being packed");
  assert.equal(canAssignRider(ord({ status: "ready" })), true);
  assert.equal(canAssignRider(ord({ status: "ready", out_at: 5 })), false, "already on the road");
  assert.equal(canAssignRider(ord({ status: "ready", delivery_type: "pickup" })), false);
  assert.equal(canAssignRider(ord({ status: "in-progress", payment_method: "lipa", payment_status: "unpaid" })), false, "unpaid Lipa order waits for payment");
});

test("a failed delivery brings the order back to the counter with its history", () => {
  const out = ord({ status: "ready", rider_id: "r1", rider_name: "Juma", out_at: 1000, assigned_at: 900 });
  const back = failAttempt(out, { now: 5000, by_name: "Juma", reason: "Customer not reachable", note: "  phone off " });
  assert.equal(deliveryStage(back), "packed");
  assert.equal(back.rider_id, undefined);
  assert.equal(back.out_at, undefined);
  assert.equal(outstanding(back), 5000, "nothing was collected, the full amount is still due");
  assert.deepEqual(back.delivery_attempts, [{ at: 5000, rider_id: "r1", rider_name: "Juma", by_name: "Juma", reason: "Customer not reachable", note: "phone off" }]);
  const again = failAttempt({ ...back, rider_id: "r2", rider_name: "Asha", out_at: 9000 }, { now: 12000, by_name: "Asha", reason: "Other" });
  assert.equal(again.delivery_attempts!.length, 2, "attempts add up");
  assert.equal("note" in again.delivery_attempts![1], false);
});

test("the road summary counts what is out, what is to be collected and who is late", () => {
  const now = 10_000_000;
  const min = 60_000;
  const list = [
    ord({ id: "a", rider_id: "r1", rider_name: "Juma", out_at: now - 20 * min, total_amount: 5000 }),
    ord({ id: "b", rider_id: "r1", rider_name: "Juma", out_at: now - (LONG_ON_ROAD_MIN + 5) * min, payment_method: "wallet", payment_status: "paid" }),
    ord({ id: "c", rider_id: "r2", rider_name: "Asha", out_at: now - 5 * min, total_amount: 2500 }),
    ord({ id: "d", status: "ready" }),
    ord({ id: "e", status: "completed", payment_status: "paid", out_at: now - 90 * min }),
  ];
  const r = onTheRoad(list, now);
  assert.equal(r.count, 3);
  assert.equal(r.toCollect, 7500);
  assert.equal(r.longest, LONG_ON_ROAD_MIN + 5);
  assert.equal(r.long, 1);
  assert.deepEqual(r.riders.map((x) => [x.name, x.count, x.toCollect]), [["Juma", 2, 5000], ["Asha", 1, 2500]]);
  assert.deepEqual(onTheRoad([], now), { count: 0, toCollect: 0, longest: 0, long: 0, riders: [] });
});
