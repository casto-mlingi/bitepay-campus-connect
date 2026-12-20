/**
 * Live rider tracking: the pure rules. No database, no network.
 *
 * A rider's phone (the free Traccar Client app, or a vehicle tracker that a Traccar
 * server forwards) posts its position to /api/public/tracking. This file decides:
 *  - what a request means (parsePing),
 *  - whether the position is worth keeping (decidePing),
 *  - what the counter and the customer may see (liveRiders, customerDot).
 *
 * Privacy rules live here so they are tested: positions are kept only while the rider
 * has an order on the road, the customer sees one dot only while their own order is
 * "On the way" and never a phone number, and trails are thinned.
 */
import { deliveryStage, type DeliveryOrderLike } from "./delivery";

export const TRACKING_PATH = "/api/public/tracking";

/** Positions less accurate than this (metres) are cell-tower guesses; ignore them. */
export const MAX_ACCURACY_M = 300;
/** A phone may not be stored more often than this. */
export const MIN_GAP_MS = 5_000;
/** A jump faster than this between two fixes is a bad GPS fix, not a rider. */
export const MAX_SPEED_KMH = 200;
/** A trail point is kept when the rider moved this far or this long ago. */
export const TRAIL_MIN_M = 15;
export const TRAIL_MIN_GAP_MS = 60_000;
/** After this long without a position the board says the phone is silent. */
export const SILENT_AFTER_MS = 5 * 60_000;
export const FUTURE_SLACK_MS = 5 * 60_000;
export const PING_MAX_AGE_MS = 24 * 3_600_000;
/** A phone buffering offline may deliver positions up to this long before "Picked up". */
export const PICKUP_SLACK_MS = 2 * 60_000;
/** Trails are deleted after this many days. */
export const TRAIL_KEEP_DAYS = 30;
/** Most points the customer's page ever receives. */
export const CUSTOMER_TRAIL_POINTS = 80;

/* ---------- Tracking code: what the rider types into the app as "Device identifier" ---------- */

/** 32 symbols, no 0/O/1/I: easy to read out and type. 20 symbols = 100 bits. */
export const TRACK_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const TRACK_CODE_LEN = 20;

/** Build a code from random bytes (at least TRACK_CODE_LEN of them). */
export function newTrackingCode(bytes: Uint8Array): string {
  if (bytes.length < TRACK_CODE_LEN) throw new Error("Not enough random bytes");
  let s = "";
  for (let i = 0; i < TRACK_CODE_LEN; i++) s += TRACK_ALPHABET[bytes[i] & 31];
  return s;
}

/** K7QM-X4TD-9PWR-HV3N-6BCZ: groups of four are easier to type and read back. */
export function formatTrackingCode(code: string): string {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}

/** Accepts the code with or without dashes and spaces, in any case. Null when it can't be a code. */
export function normalizeTrackingCode(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const s = String(raw).toUpperCase().replace(/[\s-]/g, "");
  if (s.length !== TRACK_CODE_LEN) return null;
  for (const ch of s) if (!TRACK_ALPHABET.includes(ch)) return null;
  return s;
}

/* ---------- Geometry ---------- */

export type LatLng = { lat: number; lng: number };

export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* ---------- Reading a request ---------- */

export type Ping = {
  lat: number;
  lng: number;
  /** When the phone took the fix, ms since epoch. */
  at: number;
  speed_kmh: number | null;
  bearing: number | null;
  accuracy: number | null;
  /** Battery percent 0..100. */
  battery: number | null;
};

export type PingParse =
  | { ok: true; code: string; ping: Ping }
  /** status 200 = understood but nothing to keep (the app must not retry); 400/401 = a real problem. */
  | { ok: false; status: 200 | 400 | 401; reason: string };

const KMH_PER_KNOT = 1.852;
const KMH_PER_MS = 3.6;

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseTime(v: unknown, now: number): number | null {
  if (v == null || v === "") return now;
  if (typeof v === "number" || /^\d+(\.\d+)?$/.test(String(v).trim())) {
    const n = Number(v);
    if (!(n > 0)) return null;
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }
  let s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) s = `${s.replace(" ", "T")}Z`;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

type Raw = { code: unknown; lat: number | null; lng: number | null; at: unknown; speed_kmh: number | null; bearing: number | null; accuracy: number | null; battery: number | null; valid?: boolean };

const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** The current Traccar Client app posts JSON; a Traccar server forwarding "json" posts a different JSON. */
function fromJson(j: Record<string, unknown>): Raw | null {
  const loc = asRecord(j.location);
  const coords = asRecord(loc?.coords);
  if (loc && coords) {
    const level = num(asRecord(loc.battery)?.level);
    const speed = num(coords.speed);
    const heading = num(coords.heading);
    return {
      code: j.device_id ?? j.deviceid ?? j.id,
      lat: num(coords.latitude), lng: num(coords.longitude), at: loc.timestamp,
      // The app reports metres per second and -1 when it does not know.
      speed_kmh: speed != null && speed >= 0 ? speed * KMH_PER_MS : null,
      bearing: heading != null && heading >= 0 ? heading : null,
      accuracy: num(coords.accuracy),
      battery: level == null ? null : level <= 1 ? level * 100 : level,
    };
  }
  const pos = asRecord(j.position);
  if (pos) {
    const speed = num(pos.speed);
    const attrs = asRecord(pos.attributes);
    return {
      code: asRecord(j.device)?.uniqueId,
      lat: num(pos.latitude), lng: num(pos.longitude), at: pos.fixTime ?? pos.deviceTime,
      // A Traccar server stores speed in knots.
      speed_kmh: speed != null && speed >= 0 ? speed * KMH_PER_KNOT : null,
      bearing: num(pos.course),
      accuracy: num(pos.accuracy),
      battery: num(attrs?.batteryLevel),
      valid: pos.valid === false ? false : undefined,
    };
  }
  return fromParams(Object.fromEntries(Object.entries(j).map(([k, v]) => [k, typeof v === "object" ? "" : String(v ?? "")])));
}

/** The simple OsmAnd-style request: ?id=...&lat=...&lon=...&timestamp=...&speed=...&bearing=...&batt=... */
function fromParams(p: Record<string, string>): Raw {
  let lat = num(p.lat);
  let lng = num(p.lon ?? p.lng);
  if ((lat == null || lng == null) && p.location) {
    const [a, b] = p.location.split(",");
    lat = num(a); lng = num(b);
  }
  const speed = num(p.speed);
  const valid = p.valid == null ? undefined : !["false", "0"].includes(p.valid.toLowerCase());
  return {
    code: p.id ?? p.deviceid ?? p.device_id,
    lat, lng, at: p.timestamp,
    // Traccar's protocol reports knots unless the app is set otherwise.
    speed_kmh: speed != null && speed >= 0 ? speed * KMH_PER_KNOT : null,
    bearing: num(p.bearing ?? p.heading),
    accuracy: num(p.accuracy),
    battery: num(p.batt),
    valid,
  };
}

/**
 * Turn whatever the phone or tracker sent into one position. `params` is the query string plus
 * any form body; `json` is a parsed JSON body.
 */
export function parsePing(src: { params?: Record<string, string>; json?: unknown }, now: number): PingParse {
  const j = asRecord(src.json);
  const raw = (j ? fromJson(j) : null) ?? fromParams(src.params ?? {});
  const code = normalizeTrackingCode(raw.code);
  if (!code) return { ok: false, status: 401, reason: "Unknown device" };
  if (raw.valid === false) return { ok: false, status: 200, reason: "GPS fix not valid" };
  if (raw.lat == null || raw.lng == null) return { ok: false, status: 400, reason: "Missing position" };
  if (raw.lat < -90 || raw.lat > 90 || raw.lng < -180 || raw.lng > 180) return { ok: false, status: 400, reason: "Position out of range" };
  if (raw.lat === 0 && raw.lng === 0) return { ok: false, status: 200, reason: "No GPS fix yet" };
  const at = parseTime(raw.at, now);
  if (at == null) return { ok: false, status: 400, reason: "Bad time" };
  const clean = (v: number | null, max: number) => (v != null && v >= 0 && v <= max ? v : null);
  return {
    ok: true,
    code,
    ping: {
      lat: raw.lat, lng: raw.lng, at,
      speed_kmh: clean(raw.speed_kmh, 300) == null ? null : Math.round(raw.speed_kmh! * 10) / 10,
      bearing: raw.bearing != null && raw.bearing >= 0 && raw.bearing <= 360 ? Math.round(raw.bearing) % 360 : null,
      accuracy: clean(raw.accuracy, 100_000) == null ? null : Math.round(raw.accuracy!),
      battery: raw.battery != null && raw.battery >= 0 && raw.battery <= 100 ? Math.round(raw.battery) : null,
    },
  };
}

/* ---------- What the rider is doing right now ---------- */

type RoadOrder = Pick<DeliveryOrderLike, "id" | "store_id" | "rider_id" | "out_at" | "status" | "payment_method" | "payment_status" | "reversed" | "is_reversal" | "delivery_type" | "total_amount">;

/** The orders this rider is carrying, and when the first of them left the shop. Null when none. */
export function riderRoad(orders: RoadOrder[], riderId: string, storeId: string): { order_ids: string[]; since: number } | null {
  const mine = orders.filter((o) => o.rider_id === riderId && o.store_id === storeId && o.delivery_type === "delivery" && deliveryStage(o as DeliveryOrderLike) === "on_the_way");
  if (!mine.length) return null;
  return { order_ids: mine.map((o) => o.id), since: Math.min(...mine.map((o) => o.out_at ?? Infinity)) };
}

export type Latest = { lat: number; lng: number; at: number; stored_at: number };

export type PingDecision =
  | { action: "ignore"; reason: string }
  /** `latest`: replace the rider's current position. `trail`: also add it to the driven route. */
  | { action: "store"; latest: boolean; trail: boolean };

export function decidePing(
  ping: Ping,
  ctx: { now: number; trackingOn: boolean; road: { since: number } | null; prev: Latest | null },
): PingDecision {
  const { now, prev } = ctx;
  if (!ctx.trackingOn) return { action: "ignore", reason: "Live tracking is off for this store" };
  if (!ctx.road) return { action: "ignore", reason: "No order on the road" };
  if (ping.at > now + FUTURE_SLACK_MS) return { action: "ignore", reason: "Phone clock is ahead" };
  if (ping.at < now - PING_MAX_AGE_MS) return { action: "ignore", reason: "Too old" };
  if (ping.at < ctx.road.since - PICKUP_SLACK_MS) return { action: "ignore", reason: "Before pick-up" };
  if (ping.accuracy != null && ping.accuracy > MAX_ACCURACY_M) return { action: "ignore", reason: "Not accurate enough" };
  if (prev && now - prev.stored_at < MIN_GAP_MS) return { action: "ignore", reason: "Too often" };
  if (!prev) return { action: "store", latest: true, trail: true };
  if (ping.at <= prev.at) return { action: "store", latest: false, trail: ping.at !== prev.at };
  const dt = ping.at - prev.at;
  const d = distanceM(prev, ping);
  if (dt < 10 * 60_000 && d / 1000 / (dt / 3_600_000) > MAX_SPEED_KMH && d > 100) return { action: "ignore", reason: "Position jumped" };
  return { action: "store", latest: true, trail: d >= TRAIL_MIN_M || dt >= TRAIL_MIN_GAP_MS };
}

/* ---------- Abuse limit (in memory, per server process) ---------- */

export function makeLimiter(max: number, windowMs: number, maxKeys = 5000) {
  const hits = new Map<string, { n: number; reset: number }>();
  return {
    /** True while the key is under its limit. Counts this call. */
    allow(key: string, now: number): boolean {
      if (hits.size > maxKeys) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
      if (hits.size > maxKeys) hits.clear();
      const h = hits.get(key);
      if (!h || h.reset <= now) { hits.set(key, { n: 1, reset: now + windowMs }); return true; }
      h.n += 1;
      return h.n <= max;
    },
  };
}

/* ---------- What the counter and the customer see ---------- */

export type LivePos = Latest & {
  rider_id: string;
  speed_kmh: number | null;
  bearing: number | null;
  accuracy: number | null;
  battery: number | null;
};

type BoardOrder = RoadOrder & { receipt_no?: string; delivery_address?: string; delivery_lat?: number; delivery_lng?: number; rider_name?: string };

export type LiveRider = {
  rider_id: string;
  name: string;
  orders: { id: string; receipt_no: string; address: string | null; to: LatLng | null }[];
  pos: { lat: number; lng: number; at: number; speed_kmh: number | null; bearing: number | null; battery: number | null } | null;
  /** Milliseconds since the last position; null when the phone never reported. */
  age_ms: number | null;
  /** The phone has not reported for a while (or never has) although an order is on the road. */
  silent: boolean;
};

/** Every rider with an order on the road, with the last position the phone sent since pick-up. */
export function liveRiders(orders: BoardOrder[], positions: Map<string, LivePos>, now: number): LiveRider[] {
  const byRider = new Map<string, BoardOrder[]>();
  for (const o of orders) {
    if (!o.rider_id || o.delivery_type !== "delivery" || deliveryStage(o as DeliveryOrderLike) !== "on_the_way") continue;
    byRider.set(o.rider_id, [...(byRider.get(o.rider_id) ?? []), o]);
  }
  const out: LiveRider[] = [];
  for (const [rider_id, list] of byRider) {
    const since = Math.min(...list.map((o) => o.out_at ?? now));
    const p = positions.get(rider_id);
    const fresh = p && p.at >= since - PICKUP_SLACK_MS ? p : undefined;
    const age = fresh ? Math.max(0, now - fresh.at) : null;
    out.push({
      rider_id,
      name: list.find((o) => o.rider_name)?.rider_name ?? "Rider",
      orders: list.map((o) => ({
        id: o.id, receipt_no: o.receipt_no ?? o.id, address: o.delivery_address ?? null,
        to: typeof o.delivery_lat === "number" && typeof o.delivery_lng === "number" ? { lat: o.delivery_lat, lng: o.delivery_lng } : null,
      })),
      pos: fresh ? { lat: fresh.lat, lng: fresh.lng, at: fresh.at, speed_kmh: fresh.speed_kmh, bearing: fresh.bearing, battery: fresh.battery } : null,
      age_ms: age,
      silent: age == null || age > SILENT_AFTER_MS,
    });
  }
  return out.sort((a, b) => Number(b.silent) - Number(a.silent) || a.name.localeCompare(b.name));
}

/** At most `max` points: keeps the first and last, spreads the rest evenly. */
export function thinTrail<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points;
  if (max < 2) return points.slice(-1);
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]);
  return out;
}

export type CustomerDot = {
  lat: number;
  lng: number;
  bearing: number | null;
  /** Seconds since the phone last reported. */
  age_s: number;
  /** The position is old; the page should say so instead of showing a moving dot. */
  stale: boolean;
  /** Straight-line distance to the delivery pin, in km, rounded to 0.1; null when the order has no pin. */
  away_km: number | null;
  to: LatLng | null;
  trail: [number, number][];
};

/**
 * What a customer may see of their rider: one dot, only while their own order is on the way,
 * with no phone number, no speed and no battery. Null otherwise.
 */
export function customerDot(
  order: BoardOrder,
  pos: Latest & { bearing: number | null } | null,
  trail: { lat: number; lng: number }[],
  now: number,
  trackingOn: boolean,
): CustomerDot | null {
  if (!trackingOn || !pos) return null;
  if (order.delivery_type !== "delivery" || deliveryStage(order as DeliveryOrderLike) !== "on_the_way") return null;
  if (pos.at < (order.out_at ?? now) - PICKUP_SLACK_MS) return null;
  const to = typeof order.delivery_lat === "number" && typeof order.delivery_lng === "number" ? { lat: order.delivery_lat, lng: order.delivery_lng } : null;
  const age = Math.max(0, now - pos.at);
  return {
    lat: pos.lat, lng: pos.lng, bearing: pos.bearing,
    age_s: Math.round(age / 1000),
    stale: age > SILENT_AFTER_MS,
    away_km: to ? Math.round(distanceM(pos, to) / 100) / 10 : null,
    to,
    trail: thinTrail(trail, CUSTOMER_TRAIL_POINTS).map((t) => [Math.round(t.lat * 1e5) / 1e5, Math.round(t.lng * 1e5) / 1e5] as [number, number]),
  };
}
