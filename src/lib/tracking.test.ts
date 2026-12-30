import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  newTrackingCode, formatTrackingCode, normalizeTrackingCode, TRACK_CODE_LEN, TRACK_ALPHABET,
  parsePing, decidePing, riderRoad, liveRiders, customerDot, thinTrail, makeLimiter, distanceM,
  SILENT_AFTER_MS, MIN_GAP_MS, type Ping, type LivePos,
} from "./tracking";

const CODE = "K7QMX4TD9PWRHV36BCZN";
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);

describe("tracking code", () => {
  it("makes a 20 symbol code from the readable alphabet", () => {
    const bytes = new Uint8Array(32).map((_, i) => i * 37);
    const c = newTrackingCode(bytes);
    assert.equal(c.length, TRACK_CODE_LEN);
    for (const ch of c) assert.ok(TRACK_ALPHABET.includes(ch));
    assert.ok(!/[01OI]/.test(TRACK_ALPHABET));
    assert.equal(TRACK_ALPHABET.length, 32);
  });
  it("needs enough random bytes", () => assert.throws(() => newTrackingCode(new Uint8Array(5))));
  it("groups in fours and reads back with dashes, spaces or lower case", () => {
    assert.equal(formatTrackingCode(CODE), "K7QM-X4TD-9PWR-HV36-BCZN");
    assert.equal(normalizeTrackingCode("k7qm-x4td-9pwr-hv36-bczn"), CODE);
    assert.equal(normalizeTrackingCode(" K7QM X4TD 9PWR HV36 BCZN "), CODE);
  });
  it("rejects anything that cannot be a code", () => {
    for (const bad of ["", "123", "K7QMX4TD9PWRHV36BCZ", "K7QMX4TD9PWRHV36BCZNN", "K7QMX4TD9PWRHV36BCZ0", null, undefined, {}]) assert.equal(normalizeTrackingCode(bad), null);
  });
});

describe("parsePing: the simple OsmAnd-style request", () => {
  it("reads a query string, speed in knots, seconds timestamp", () => {
    const r = parsePing({ params: { id: CODE, lat: "-6.7924", lon: "39.2083", timestamp: String(Math.floor(NOW / 1000)), speed: "10", bearing: "90", accuracy: "12.4", batt: "81" } }, NOW);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.code, CODE);
    assert.equal(r.ping.lat, -6.7924);
    assert.equal(r.ping.lng, 39.2083);
    assert.equal(r.ping.at, Math.floor(NOW / 1000) * 1000);
    assert.equal(r.ping.speed_kmh, 18.5);
    assert.equal(r.ping.bearing, 90);
    assert.equal(r.ping.accuracy, 12);
    assert.equal(r.ping.battery, 81);
  });
  it("accepts deviceid, millisecond and ISO timestamps, and a missing timestamp means now", () => {
    const a = parsePing({ params: { deviceid: CODE, lat: "1", lon: "2", timestamp: String(NOW) } }, NOW);
    assert.ok(a.ok && a.ping.at === NOW);
    const b = parsePing({ params: { id: CODE, lat: "1", lon: "2", timestamp: "2026-12-20T12:00:00Z" } }, NOW);
    assert.ok(b.ok && b.ping.at === NOW);
    const c = parsePing({ params: { id: CODE, lat: "1", lon: "2", timestamp: "2026-12-20 12:00:00" } }, NOW);
    assert.ok(c.ok && c.ping.at === NOW);
    const d = parsePing({ params: { id: CODE, lat: "1", lon: "2" } }, NOW);
    assert.ok(d.ok && d.ping.at === NOW);
  });
  it("reads location=lat,lon", () => {
    const r = parsePing({ params: { id: CODE, location: "-6.8,39.3" } }, NOW);
    assert.ok(r.ok && r.ping.lat === -6.8 && r.ping.lng === 39.3);
  });
  it("401 without a usable code, 400 for a bad position or time", () => {
    assert.deepEqual(parsePing({ params: { lat: "1", lon: "2" } }, NOW), { ok: false, status: 401, reason: "Unknown device" });
    assert.equal((parsePing({ params: { id: "nope", lat: "1", lon: "2" } }, NOW) as { status: number }).status, 401);
    assert.equal((parsePing({ params: { id: CODE } }, NOW) as { status: number }).status, 400);
    assert.equal((parsePing({ params: { id: CODE, lat: "91", lon: "2" } }, NOW) as { status: number }).status, 400);
    assert.equal((parsePing({ params: { id: CODE, lat: "1", lon: "181" } }, NOW) as { status: number }).status, 400);
    assert.equal((parsePing({ params: { id: CODE, lat: "abc", lon: "2" } }, NOW) as { status: number }).status, 400);
    assert.equal((parsePing({ params: { id: CODE, lat: "1", lon: "2", timestamp: "yesterday-ish" } }, NOW) as { status: number }).status, 400);
  });
  it("answers 200 (nothing to keep, do not retry) for no fix yet and invalid fixes", () => {
    assert.equal((parsePing({ params: { id: CODE, lat: "0", lon: "0" } }, NOW) as { status: number }).status, 200);
    assert.equal((parsePing({ params: { id: CODE, lat: "1", lon: "2", valid: "false" } }, NOW) as { status: number }).status, 200);
    assert.equal((parsePing({ params: { id: CODE, lat: "1", lon: "2", valid: "0" } }, NOW) as { status: number }).status, 200);
  });
  it("drops nonsense speed, bearing, accuracy and battery instead of storing them", () => {
    const r = parsePing({ params: { id: CODE, lat: "1", lon: "2", speed: "9999", bearing: "700", accuracy: "-3", batt: "250" } }, NOW);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.ping.speed_kmh, null);
    assert.equal(r.ping.bearing, null);
    assert.equal(r.ping.accuracy, null);
    assert.equal(r.ping.battery, null);
  });
});

describe("parsePing: JSON bodies", () => {
  it("reads what the Traccar Client app posts (speed m/s, battery 0..1)", () => {
    const body = {
      location: { timestamp: "2026-12-20T12:00:00.000Z", coords: { latitude: -6.8, longitude: 39.25, accuracy: 9.6, speed: 5, heading: 180, altitude: 40 }, is_moving: true, battery: { level: 0.52, is_charging: false }, extras: {} },
      device_id: CODE,
    };
    const r = parsePing({ json: body }, NOW);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.code, CODE);
    assert.equal(r.ping.speed_kmh, 18);
    assert.equal(r.ping.bearing, 180);
    assert.equal(r.ping.accuracy, 10);
    assert.equal(r.ping.battery, 52);
    assert.equal(r.ping.at, NOW);
  });
  it("treats -1 speed and heading as unknown", () => {
    const r = parsePing({ json: { device_id: CODE, location: { timestamp: "2026-12-20T12:00:00Z", coords: { latitude: 1, longitude: 2, speed: -1, heading: -1 } } } }, NOW);
    assert.ok(r.ok && r.ping.speed_kmh === null && r.ping.bearing === null);
  });
  it("reads what a Traccar server forwards as json (speed in knots, course)", () => {
    const r = parsePing({ json: { position: { latitude: -6.8, longitude: 39.2, speed: 20, course: 45, fixTime: "2026-12-20T11:59:00.000+00:00", attributes: { batteryLevel: 77 } }, device: { uniqueId: CODE } } }, NOW);
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.ping.speed_kmh, 37);
    assert.equal(r.ping.bearing, 45);
    assert.equal(r.ping.battery, 77);
    assert.equal(r.ping.at, NOW - 60_000);
  });
  it("falls back to flat json fields", () => {
    const r = parsePing({ json: { id: CODE, lat: 1, lon: 2 } }, NOW);
    assert.ok(r.ok && r.ping.lat === 1);
  });
  it("a json body of the wrong shape is a bad request, not a crash", () => {
    assert.equal((parsePing({ json: { location: { coords: {} }, device_id: CODE } }, NOW) as { status: number }).status, 400);
    assert.equal((parsePing({ json: [1, 2, 3] }, NOW) as { status: number }).status, 401);
    assert.equal((parsePing({ json: "text" }, NOW) as { status: number }).status, 401);
  });
});

const ping = (over: Partial<Ping> = {}): Ping => ({ lat: -6.8, lng: 39.25, at: NOW, speed_kmh: 20, bearing: 90, accuracy: 10, battery: 80, ...over });
const road = { since: NOW - 10 * 60_000 };

describe("decidePing", () => {
  const base = { now: NOW, trackingOn: true, road, prev: null as null | { lat: number; lng: number; at: number; stored_at: number } };
  it("keeps the first position while an order is on the road", () => {
    assert.deepEqual(decidePing(ping(), base), { action: "store", latest: true, trail: true });
  });
  it("ignores everything when the store has tracking off or the rider has nothing on the road", () => {
    assert.equal(decidePing(ping(), { ...base, trackingOn: false }).action, "ignore");
    assert.equal(decidePing(ping(), { ...base, road: null }).action, "ignore");
  });
  it("ignores positions from before pick-up, but allows a small slack for a buffering phone", () => {
    assert.equal(decidePing(ping({ at: road.since - 5 * 60_000 }), base).action, "ignore");
    assert.equal(decidePing(ping({ at: road.since - 60_000 }), base).action, "store");
  });
  it("ignores clocks in the future, positions over a day old and cell-tower guesses", () => {
    assert.equal(decidePing(ping({ at: NOW + 6 * 60_000 }), base).action, "ignore");
    assert.equal(decidePing(ping({ at: NOW - 25 * 3_600_000 }), { ...base, road: { since: 0 } }).action, "ignore");
    assert.equal(decidePing(ping({ accuracy: 800 }), base).action, "ignore");
    assert.equal(decidePing(ping({ accuracy: null }), base).action, "store");
  });
  it("does not store a phone more often than every few seconds", () => {
    const prev = { lat: -6.8, lng: 39.25, at: NOW - 2000, stored_at: NOW - 2000 };
    assert.equal(decidePing(ping({ at: NOW, lat: -6.801 }), { ...base, prev }).action, "ignore");
    const older = { lat: -6.8, lng: 39.25, at: NOW - 30_000, stored_at: NOW - MIN_GAP_MS - 1 };
    assert.equal(decidePing(ping({ at: NOW, lat: -6.801 }), { ...base, prev: older }).action, "store");
  });
  it("always updates the latest position but thins the trail", () => {
    const prev = { lat: -6.8, lng: 39.25, at: NOW - 20_000, stored_at: NOW - 20_000 };
    // Same place 20 s later: current position updates, no new trail point.
    assert.deepEqual(decidePing(ping(), { ...base, prev }), { action: "store", latest: true, trail: false });
    // Moved about 50 m: trail point.
    assert.deepEqual(decidePing(ping({ lat: -6.8 - 0.00045 }), { ...base, prev }), { action: "store", latest: true, trail: true });
    // Stood still for two minutes: one trail point.
    const long = { ...prev, at: NOW - 120_000, stored_at: NOW - 120_000 };
    assert.deepEqual(decidePing(ping(), { ...base, prev: long }), { action: "store", latest: true, trail: true });
  });
  it("ignores a fix that would mean driving faster than 200 km/h", () => {
    const prev = { lat: -6.8, lng: 39.25, at: NOW - 30_000, stored_at: NOW - 30_000 };
    // About 5.5 km in 30 s = 660 km/h.
    assert.deepEqual(decidePing(ping({ lat: -6.85 }), { ...base, prev }), { action: "ignore", reason: "Position jumped" });
    // A long gap makes the same distance fine.
    const gap = { ...prev, at: NOW - 9 * 60_000, stored_at: NOW - 9 * 60_000 };
    assert.equal(decidePing(ping({ lat: -6.85 }), { ...base, prev: gap }).action, "store");
  });
  it("a late (buffered) position is added to the trail but never replaces the latest", () => {
    const prev = { lat: -6.8, lng: 39.25, at: NOW, stored_at: NOW - 10_000 };
    assert.deepEqual(decidePing(ping({ at: NOW - 30_000, lat: -6.799 }), { ...base, prev }), { action: "store", latest: false, trail: true });
    assert.deepEqual(decidePing(ping({ at: NOW }), { ...base, prev }), { action: "store", latest: false, trail: false });
  });
});

type O = Parameters<typeof riderRoad>[0][number] & { receipt_no?: string; delivery_address?: string; delivery_lat?: number; delivery_lng?: number; rider_name?: string };
const order = (over: Partial<O> = {}): O => ({
  id: "o1", store_id: "s1", rider_id: "r1", rider_name: "Baraka", status: "ready", delivery_type: "delivery", payment_method: "wallet", payment_status: "paid",
  total_amount: 5000, out_at: NOW - 600_000, receipt_no: "W-1", delivery_address: "Mikocheni B", delivery_lat: -6.77, delivery_lng: 39.25, ...over,
});

describe("riderRoad", () => {
  it("finds the orders the rider carries and the earliest pick-up", () => {
    const r = riderRoad([order(), order({ id: "o2", out_at: NOW - 300_000 }), order({ id: "o3", rider_id: "r2" }), order({ id: "o4", out_at: undefined }), order({ id: "o5", store_id: "s2" })], "r1", "s1");
    assert.deepEqual(r, { order_ids: ["o1", "o2"], since: NOW - 600_000 });
  });
  it("is null when nothing is on the road, an order is delivered, or it is a pickup", () => {
    assert.equal(riderRoad([order({ status: "completed" })], "r1", "s1"), null);
    assert.equal(riderRoad([order({ delivery_type: "pickup" })], "r1", "s1"), null);
    assert.equal(riderRoad([], "r1", "s1"), null);
  });
});

const livePos = (over: Partial<LivePos> = {}): LivePos => ({ rider_id: "r1", lat: -6.79, lng: 39.24, at: NOW - 20_000, stored_at: NOW - 20_000, speed_kmh: 22, bearing: 30, accuracy: 8, battery: 55, ...over });

describe("liveRiders (counter)", () => {
  it("lists a rider with the position and the orders he carries", () => {
    const [r] = liveRiders([order(), order({ id: "o2", receipt_no: "W-2", delivery_lat: undefined, delivery_lng: undefined })], new Map([["r1", livePos()]]), NOW);
    assert.equal(r.name, "Baraka");
    assert.equal(r.orders.length, 2);
    assert.deepEqual(r.orders[0].to, { lat: -6.77, lng: 39.25 });
    assert.equal(r.orders[1].to, null);
    assert.equal(r.age_ms, 20_000);
    assert.equal(r.silent, false);
    assert.equal(r.pos?.speed_kmh, 22);
  });
  it("marks a rider silent when the phone is old or has never reported, and lists silent riders first", () => {
    const rows = liveRiders(
      [order(), order({ id: "o2", rider_id: "r2", rider_name: "Neema" }), order({ id: "o3", rider_id: "r3", rider_name: "Asha" })],
      new Map([["r1", livePos()], ["r2", livePos({ rider_id: "r2", at: NOW - SILENT_AFTER_MS - 1000 })]]),
      NOW,
    );
    assert.deepEqual(rows.map((r) => [r.name, r.silent]), [["Asha", true], ["Neema", true], ["Baraka", false]]);
    assert.equal(rows[0].pos, null);
    assert.equal(rows[0].age_ms, null);
  });
  it("ignores a position from before this trip", () => {
    const [r] = liveRiders([order({ out_at: NOW - 60_000 })], new Map([["r1", livePos({ at: NOW - 3_600_000 })]]), NOW);
    assert.equal(r.pos, null);
    assert.equal(r.silent, true);
  });
  it("leaves out orders that are not on the road", () => {
    assert.deepEqual(liveRiders([order({ status: "completed" }), order({ id: "x", out_at: undefined })], new Map(), NOW), []);
  });
});

describe("customerDot (privacy)", () => {
  const trail = Array.from({ length: 300 }, (_, i) => ({ lat: -6.8 + i * 0.0001, lng: 39.25 }));
  it("shows one dot with distance to the door, thinned trail, and nothing about the rider's phone", () => {
    const d = customerDot(order(), livePos(), trail, NOW, true);
    assert.ok(d);
    assert.equal(d!.lat, -6.79);
    assert.equal(d!.age_s, 20);
    assert.equal(d!.stale, false);
    assert.equal(typeof d!.away_km, "number");
    assert.ok(d!.trail.length <= 80);
    const keys = Object.keys(d!).sort();
    assert.deepEqual(keys, ["age_s", "away_km", "bearing", "lat", "lng", "stale", "to", "trail"]);
  });
  it("is hidden unless the order is on the way and the store has tracking on", () => {
    assert.equal(customerDot(order(), livePos(), trail, NOW, false), null);
    assert.equal(customerDot(order({ status: "completed" }), livePos(), trail, NOW, true), null);
    assert.equal(customerDot(order({ out_at: undefined }), livePos(), trail, NOW, true), null);
    assert.equal(customerDot(order({ delivery_type: "pickup" }), livePos(), trail, NOW, true), null);
    assert.equal(customerDot(order(), null, trail, NOW, true), null);
  });
  it("never shows where the rider was before he picked this order up", () => {
    assert.equal(customerDot(order({ out_at: NOW - 60_000 }), livePos({ at: NOW - 3_600_000 }), trail, NOW, true), null);
  });
  it("marks an old position stale and gives no distance when the order has no pin", () => {
    const d = customerDot(order({ delivery_lat: undefined, delivery_lng: undefined }), livePos({ at: NOW - SILENT_AFTER_MS - 5000 }), [], NOW, true);
    assert.equal(d!.stale, true);
    assert.equal(d!.away_km, null);
    assert.equal(d!.to, null);
  });
});

describe("helpers", () => {
  it("thinTrail keeps the first and last point and respects the limit", () => {
    const pts = Array.from({ length: 1000 }, (_, i) => i);
    const t = thinTrail(pts, 50);
    assert.equal(t.length, 50);
    assert.equal(t[0], 0);
    assert.equal(t[49], 999);
    assert.deepEqual(thinTrail([1, 2, 3], 50), [1, 2, 3]);
  });
  it("distanceM is about right", () => {
    const d = distanceM({ lat: -6.8, lng: 39.25 }, { lat: -6.8, lng: 39.26 });
    assert.ok(d > 1090 && d < 1130);
    assert.equal(distanceM({ lat: 1, lng: 1 }, { lat: 1, lng: 1 }), 0);
  });
  it("makeLimiter allows up to the limit per window and then recovers", () => {
    const l = makeLimiter(3, 1000);
    assert.deepEqual([1, 2, 3, 4, 5].map(() => l.allow("ip", 0)), [true, true, true, false, false]);
    assert.equal(l.allow("other", 0), true);
    assert.equal(l.allow("ip", 1001), true);
  });
  it("makeLimiter cannot grow without bound", () => {
    const l = makeLimiter(1, 1000, 10);
    for (let i = 0; i < 100; i++) l.allow(`k${i}`, 0);
    assert.equal(l.allow("k0", 0), true);
  });
});
