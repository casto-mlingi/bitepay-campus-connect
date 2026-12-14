import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryQuote, distanceKm, paymentOptions, podReason, riderCash, ridersHoldingCash, deliveryStage, parseLocation, normalizeTzPhone, outstanding } from "./delivery";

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
