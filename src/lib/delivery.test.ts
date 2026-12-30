import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryQuote, distanceKm, paymentOptions, podReason, riderCash, ridersHoldingCash, roadAlertMin, roadRule, roadLimitMin, directionsLink, riderDebt, planHandover, riderDesk, riderBooks, handoverSlip, type RiderHandover, deliveryStage, parseLocation, normalizeTzPhone, outstanding, onlineCollectionBlock, isOpenReceivable, onlineToCollect, canAssignRider, failAttempt, onTheRoad, LONG_ON_ROAD_MIN, type DeliveryOrderLike } from "./delivery";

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

/* ---------- Rider cash desk: counted amount, shortage as a debt on the rider, write-off ---------- */

const paidOrder = (id: string, payId: string, amount: number, rider: string, at = 1_000) => ({
  id, store_id: "s", status: "completed" as const, delivery_type: "delivery" as const, payment_status: "paid" as const, total_amount: amount,
  payments: [{ id: payId, amount, tender: "cash" as const, held_by: rider, created_at: at }],
});
const row = (over: Partial<RiderHandover>): RiderHandover => ({ id: "h", store_id: "s", rider_id: "r1", rider_name: "Baraka", amount: 0, payment_ids: [], received_by_id: "k", received_by_name: "Kas", created_at: 1, ...over });

test("handover plan: exact count receives everything", () => {
  const p = planHandover({ expected: 12300, debt: 0, counted: 12300 });
  assert.ok(p.ok && p.kind === "exact" && p.short === 0 && p.paid_debt === 0 && p.counted === 12300);
});

test("handover plan: a short count leaves the difference as debt", () => {
  const p = planHandover({ expected: 12300, debt: 0, counted: 11300 });
  assert.ok(p.ok && p.kind === "short" && p.short === 1000 && p.paid_debt === 0);
  const none = planHandover({ expected: 5000, debt: 0, counted: 0 });
  assert.ok(none.ok && none.short === 5000);
});

test("handover plan: counting more pays the old debt, never above it", () => {
  const p = planHandover({ expected: 5000, debt: 1000, counted: 5600 });
  assert.ok(p.ok && p.kind === "payback" && p.paid_debt === 600 && p.short === 0);
  const over = planHandover({ expected: 5000, debt: 1000, counted: 6001 });
  assert.ok(!over.ok);
  const debtOnly = planHandover({ expected: 0, debt: 1000, counted: 400 });
  assert.ok(debtOnly.ok && debtOnly.kind === "payback" && debtOnly.paid_debt === 400);
});

test("handover plan: nothing to receive, bad input", () => {
  assert.ok(!planHandover({ expected: 0, debt: 0, counted: 0 }).ok);
  assert.ok(!planHandover({ expected: 100, debt: 0, counted: -5 }).ok);
  assert.ok(!planHandover({ expected: 100, debt: 0, counted: Number.NaN }).ok);
});

test("rider debt: shortages minus paid back minus written off, per rider", () => {
  const rows = [row({ short: 1000 }), row({ short: 500 }), row({ paid_debt: 700 }), row({ rider_id: "r2", short: 9000 }), row({ written_off: 300 })];
  assert.equal(riderDebt(rows, "r1"), 500);
  assert.equal(riderDebt(rows, "r2"), 9000);
  assert.equal(riderDebt(rows, "nobody"), 0);
  assert.equal(riderDebt([row({ short: 100 }), row({ written_off: 900 })], "r1"), 0);
});

test("a short handover settles the cash he held and leaves only the shortage as debt", () => {
  const orders = [paidOrder("a", "p1", 8000, "r1"), paidOrder("b", "p2", 4300, "r1")];
  const handed = row({ amount: 11300, expected: 12300, short: 1000, payment_ids: ["p1", "p2"], reason: "Customer paid less" });
  assert.equal(riderCash(orders, [handed], "r1").total, 0);
  assert.equal(riderDebt([handed], "r1"), 1000);
  const desk = riderDesk(orders, [handed], { now: 2_000 });
  assert.equal(desk.riders.length, 1);
  assert.deepEqual([desk.riders[0].held, desk.riders[0].debt], [0, 1000]);
});

test("desk: lists riders holding cash or owing, flags old cash and the limit, worst first", () => {
  const H = 3_600_000;
  const now = 100 * H;
  const orders = [paidOrder("a", "p1", 5000, "r1", now - 2 * H), paidOrder("b", "p2", 7000, "r2", now - 20 * H), paidOrder("c", "p3", 90000, "r3", now - H)];
  const owing = row({ rider_id: "r4", rider_name: "Neema", short: 800 });
  const d = riderDesk(orders, [owing], { now, limit: 50000, hours: 12 });
  assert.deepEqual(d.riders.map((r) => r.rider_id), ["r2", "r3", "r1", "r4"].sort((x, y) => d.riders.findIndex((r) => r.rider_id === x) - d.riders.findIndex((r) => r.rider_id === y)));
  const by = (id: string) => d.riders.find((r) => r.rider_id === id)!;
  assert.equal(by("r2").overdue, true);
  assert.equal(by("r1").overdue, false);
  assert.equal(by("r3").over_limit, true);
  assert.equal(by("r4").held, 0);
  assert.equal(d.needAttention, 2);
  assert.equal(d.held, 102000);
  assert.equal(d.debt, 800);
  assert.equal(d.riders[0].rider_id === "r2" || d.riders[0].rider_id === "r3", true);
  assert.equal(by("r2").oldest_at, now - 20 * H);
});

test("books figures: cash riders hold plus what they owe", () => {
  const orders = [paidOrder("a", "p1", 5000, "r1"), paidOrder("b", "p2", 7000, "r2")];
  const settled = row({ rider_id: "r2", payment_ids: ["p2"], amount: 6000, expected: 7000, short: 1000 });
  assert.deepEqual(riderBooks(orders, [settled]), { held: 5000, debt: 1000 });
});

test("slip shows expected, counted, shortage and what the rider still owes", () => {
  const h = row({ amount: 11300, expected: 12300, short: 1000, reason: "Customer paid less", payment_ids: ["p1"], received_by_role: "cashier" });
  const text = handoverSlip(h, { storeName: "Asante", lines: [{ receipt: "W-1", customer: "Amina", amount: 12300 }], debtAfter: 1000 }).join("\n");
  assert.match(text, /Expected:\s+TZS 12,300/);
  assert.match(text, /Counted:\s+TZS 11,300/);
  assert.match(text, /SHORT:\s+TZS 1,000 \(Customer paid less\)/);
  assert.match(text, /Rider still owes: TZS 1,000/);
});

test("too-long-on-the-road limit: the store's own number, otherwise 60", () => {
  assert.equal(roadAlertMin({ road_alert_min: 30 }), 30);
  assert.equal(roadAlertMin({ road_alert_min: 45 }), 45);
  assert.equal(roadAlertMin({}), LONG_ON_ROAD_MIN);
  assert.equal(roadAlertMin(null), LONG_ON_ROAD_MIN);
  assert.equal(roadAlertMin({ road_alert_min: 0 }), LONG_ON_ROAD_MIN);
  assert.equal(roadAlertMin({ road_alert_min: 2 }), LONG_ON_ROAD_MIN);
  assert.equal(roadAlertMin({ road_alert_min: 99999 }), LONG_ON_ROAD_MIN);
  assert.equal(roadAlertMin({ road_alert_min: Number.NaN }), LONG_ON_ROAD_MIN);
});

test("on the road: the warning count follows the limit it is given", () => {
  const now = 10_000_000;
  const min = 60000;
  const out = (id: string, minsAgo: number) => ({ id, store_id: "s", status: "ready" as const, delivery_type: "delivery" as const, channel: "online" as const, payment_method: "wallet" as const, payment_status: "paid" as const, total_amount: 1000, amount_paid: 1000, rider_id: "r1", rider_name: "Juma", out_at: now - minsAgo * min });
  const list = [out("a", 20), out("b", 35), out("c", 70)];
  assert.equal(onTheRoad(list, now).long, 1);
  assert.equal(onTheRoad(list, now, 30).long, 2);
  assert.equal(onTheRoad(list, now, 15).long, 3);
  assert.equal(onTheRoad(list, now, 120).long, 0);
});

test("road rule: fixed by default, by distance when chosen, with safe fallbacks", () => {
  assert.deepEqual(roadRule({}), { mode: "fixed", fixed: 60, base: 15, perKm: 4 });
  assert.deepEqual(roadRule({ road_alert_mode: "distance", road_alert_base_min: 10, road_alert_per_km: 3.5, road_alert_min: 45 }), { mode: "distance", fixed: 45, base: 10, perKm: 3.5 });
  assert.deepEqual(roadRule({ road_alert_mode: "distance", road_alert_base_min: -3, road_alert_per_km: 900 }), { mode: "distance", fixed: 60, base: 15, perKm: 4 });
  assert.equal(roadRule(null).mode, "fixed");
});

test("road limit per order: fixed minutes, or base plus minutes per km", () => {
  const fixed = roadRule({ road_alert_min: 30 });
  assert.equal(roadLimitMin({ delivery_km: 8 }, fixed), 30);
  const byKm = roadRule({ road_alert_mode: "distance", road_alert_base_min: 15, road_alert_per_km: 4 });
  assert.equal(roadLimitMin({ delivery_km: 2 }, byKm), 23);
  assert.equal(roadLimitMin({ delivery_km: 8 }, byKm), 47);
  assert.equal(roadLimitMin({ delivery_km: 0 }, byKm), 15);
  assert.equal(roadLimitMin({}, byKm), 60);
  assert.equal(roadLimitMin({ delivery_km: 5000 }, byKm), 1440);
  assert.equal(roadLimitMin({ delivery_km: 0 }, roadRule({ road_alert_mode: "distance", road_alert_base_min: 0, road_alert_per_km: 4 })), 5);
});

test("on the road: each order is judged against its own distance limit", () => {
  const now = 50_000_000, min = 60000;
  const o = (id: string, km: number, minsAgo: number) => ({ id, store_id: "s", status: "ready" as const, delivery_type: "delivery" as const, channel: "online" as const, payment_method: "wallet" as const, payment_status: "paid" as const, total_amount: 1, amount_paid: 1, delivery_km: km, rider_id: "r", rider_name: "J", out_at: now - minsAgo * min });
  const rule = roadRule({ road_alert_mode: "distance", road_alert_base_min: 15, road_alert_per_km: 4 });
  // 2 km allows 23 min, 8 km allows 47 min
  const list = [o("near-late", 2, 30), o("far-ok", 8, 30), o("far-late", 8, 50)];
  assert.equal(onTheRoad(list, now, (x) => roadLimitMin(x, rule)).long, 2);
});

test("directions link: exact pin first, otherwise the address, otherwise none", () => {
  assert.equal(directionsLink({ pin: { lat: -6.8, lng: 39.28 }, address: "Mikocheni" }), "https://www.google.com/maps/dir/?api=1&destination=-6.8,39.28");
  assert.equal(directionsLink({ address: "Mikocheni B, near the market" }), "https://www.google.com/maps/dir/?api=1&destination=Mikocheni%20B%2C%20near%20the%20market");
  assert.equal(directionsLink({ pin: null, address: "  " }), null);
  assert.equal(directionsLink({ pin: { lat: 0, lng: 0 } }), null);
});
