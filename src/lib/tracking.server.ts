/**
 * Live rider tracking: storage and the receiving of positions.
 *
 * Positions live in their own tables, never in the main snapshot, so thousands of pings a
 * day cannot slow the app's sync. Tracking codes are stored only as SHA-256 hashes.
 * The same SQL is in scripts/live-tracking.sql for anyone who prefers to create the tables
 * by hand; running either is safe more than once.
 */
import { createHash, randomBytes } from "node:crypto";
import type { getSql } from "@/lib/db.server";
import {
  parsePing, decidePing, riderRoad, customerDot, newTrackingCode, TRAIL_KEEP_DAYS, PICKUP_SLACK_MS,
  type Ping, type LivePos, type Latest, type CustomerDot,
} from "./tracking";
import { deliveryStage, type DeliveryOrderLike } from "./delivery";

type Sql = ReturnType<typeof getSql>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let ensured: Promise<void> | null = null;

/** Creates the tracking tables once per server process (idempotent). */
export function ensureTrackingTables(sql: Sql): Promise<void> {
  ensured ??= (async () => {
    await sql`create table if not exists rider_trackers (
      rider_id text not null,
      store_id text not null,
      code_hash text not null,
      created_by text,
      created_at timestamptz not null default now(),
      revoked_at timestamptz,
      last_seen timestamptz,
      primary key (rider_id, store_id)
    )`;
    await sql`create unique index if not exists rider_trackers_code on rider_trackers (code_hash)`;
    await sql`create table if not exists rider_positions (
      rider_id text primary key,
      store_id text not null,
      lat double precision not null,
      lng double precision not null,
      speed_kmh real,
      bearing real,
      accuracy real,
      battery real,
      recorded_at timestamptz not null,
      stored_at timestamptz not null default now()
    )`;
    await sql`create table if not exists rider_trail (
      rider_id text not null,
      store_id text not null,
      recorded_at timestamptz not null,
      lat double precision not null,
      lng double precision not null,
      speed_kmh real,
      primary key (rider_id, recorded_at)
    )`;
    await sql`create index if not exists rider_trail_age on rider_trail (recorded_at)`;
  })().catch((e) => { ensured = null; throw e; });
  return ensured;
}

export const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");

/* ---------- Receiving a position ---------- */

let lastPrune = 0;

/** Deletes trails (and stale positions) older than TRAIL_KEEP_DAYS, at most once an hour per process. */
export function maybePrune(sql: Sql, now: number) {
  if (now - lastPrune < 3_600_000) return;
  lastPrune = now;
  void pruneTracking(sql).catch((e) => console.error("Tracking cleanup failed:", e instanceof Error ? e.message : e));
}

export async function pruneTracking(sql: Sql): Promise<number> {
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const gone = await sql`delete from rider_trail where ctid in (
      select ctid from rider_trail where recorded_at < now() - make_interval(days => ${TRAIL_KEEP_DAYS}) limit 20000)`;
    total += gone.count;
    if (gone.count < 20000) break;
  }
  await sql`delete from rider_positions where recorded_at < now() - make_interval(days => ${TRAIL_KEEP_DAYS})`;
  return total;
}

export type PingResult = { status: number; body: string };

/**
 * Everything the public endpoint does after reading the request. Returns 200 whenever the phone
 * should not retry (kept or deliberately ignored), 401 for an unknown code, 400 for a bad request.
 */
export async function receivePing(sql: Sql, input: { params?: Record<string, string>; json?: unknown; now?: number }): Promise<PingResult> {
  const now = input.now ?? Date.now();
  const parsed = parsePing({ params: input.params, json: input.json }, now);
  if (!parsed.ok) return { status: parsed.status, body: parsed.reason };
  await ensureTrackingTables(sql);

  const [t] = await sql<{ rider_id: string; store_id: string; lat: number | null; lng: number | null; recorded_at: Date | null; stored_at: Date | null }[]>`
    select t.rider_id, t.store_id, p.lat, p.lng, p.recorded_at, p.stored_at
    from rider_trackers t left join rider_positions p on p.rider_id = t.rider_id and p.store_id = t.store_id
    where t.code_hash = ${hashCode(parsed.code)} and t.revoked_at is null`;
  if (!t) return { status: 401, body: "Unknown device" };

  // "Phone connected" for the setup screen. Only the time is kept, never where the phone is.
  await sql`update rider_trackers set last_seen = now()
    where rider_id = ${t.rider_id} and store_id = ${t.store_id} and (last_seen is null or last_seen < now() - interval '10 seconds')`;

  const { loadEntry } = await import("./sync.functions");
  const entry = await loadEntry(sql, "global");
  const snap = (entry?.snapshot ?? {}) as Record<string, Row[] | undefined>;
  const store = snap.stores?.find((s) => s.id === t.store_id);
  const rider = snap.profiles?.find((p) => p.id === t.rider_id);
  const trackingOn = !!store && store.live_tracking === true && !!rider && !rider.disabled;
  const road = trackingOn ? riderRoad((snap.orders ?? []) as Parameters<typeof riderRoad>[0], t.rider_id, t.store_id) : null;
  const prev: Latest | null = t.recorded_at && t.stored_at && t.lat != null && t.lng != null
    ? { lat: t.lat, lng: t.lng, at: t.recorded_at.getTime(), stored_at: t.stored_at.getTime() } : null;

  const d = decidePing(parsed.ping, { now, trackingOn, road, prev });
  if (d.action === "ignore") return { status: 200, body: `ignored: ${d.reason}` };

  const p = parsed.ping;
  if (d.latest) await saveLatest(sql, t.rider_id, t.store_id, p, now);
  if (d.trail) {
    await sql`insert into rider_trail (rider_id, store_id, recorded_at, lat, lng, speed_kmh)
      values (${t.rider_id}, ${t.store_id}, ${new Date(p.at)}, ${p.lat}, ${p.lng}, ${p.speed_kmh})
      on conflict (rider_id, recorded_at) do nothing`;
  }
  maybePrune(sql, now);
  return { status: 200, body: "ok" };
}

async function saveLatest(sql: Sql, riderId: string, storeId: string, p: Ping, now: number) {
  await sql`insert into rider_positions (rider_id, store_id, lat, lng, speed_kmh, bearing, accuracy, battery, recorded_at, stored_at)
    values (${riderId}, ${storeId}, ${p.lat}, ${p.lng}, ${p.speed_kmh}, ${p.bearing}, ${p.accuracy}, ${p.battery}, ${new Date(p.at)}, ${new Date(now)})
    on conflict (rider_id) do update set
      store_id = excluded.store_id, lat = excluded.lat, lng = excluded.lng, speed_kmh = excluded.speed_kmh, bearing = excluded.bearing,
      accuracy = excluded.accuracy, battery = excluded.battery, recorded_at = excluded.recorded_at, stored_at = excluded.stored_at
    where rider_positions.recorded_at < excluded.recorded_at`;
}

/* ---------- Reading positions ---------- */

type PosRow = { rider_id: string; lat: number; lng: number; speed_kmh: number | null; bearing: number | null; accuracy: number | null; battery: number | null; recorded_at: Date; stored_at: Date };

export async function positionsFor(sql: Sql, storeId: string, riderIds: string[]): Promise<Map<string, LivePos>> {
  const out = new Map<string, LivePos>();
  if (!riderIds.length) return out;
  await ensureTrackingTables(sql);
  const rows = await sql<PosRow[]>`
    select rider_id, lat, lng, speed_kmh, bearing, accuracy, battery, recorded_at, stored_at
    from rider_positions where store_id = ${storeId} and rider_id in ${sql(riderIds)}`;
  for (const r of rows) {
    out.set(r.rider_id, {
      rider_id: r.rider_id, lat: r.lat, lng: r.lng, at: r.recorded_at.getTime(), stored_at: r.stored_at.getTime(),
      speed_kmh: r.speed_kmh, bearing: r.bearing, accuracy: r.accuracy, battery: r.battery,
    });
  }
  return out;
}

/** The driven route since `since` (oldest first), at most `limit` of the newest points. */
export async function trailFor(sql: Sql, storeId: string, riderId: string, since: number, limit = 600): Promise<{ lat: number; lng: number; at: number }[]> {
  await ensureTrackingTables(sql);
  const rows = await sql<{ lat: number; lng: number; recorded_at: Date }[]>`
    select lat, lng, recorded_at from rider_trail
    where rider_id = ${riderId} and store_id = ${storeId} and recorded_at >= ${new Date(since)}
    order by recorded_at desc limit ${limit}`;
  return rows.reverse().map((r) => ({ lat: r.lat, lng: r.lng, at: r.recorded_at.getTime() }));
}

/** What one customer may see of their own order's rider. Null when nothing should show. */
export async function riderDotFor(sql: Sql, store: Row, order: Row, withTrail: boolean, now = Date.now()): Promise<CustomerDot | null> {
  if (store.live_tracking !== true || !order.rider_id) return null;
  if (order.delivery_type !== "delivery" || deliveryStage(order as DeliveryOrderLike) !== "on_the_way") return null;
  const pos = (await positionsFor(sql, String(order.store_id), [String(order.rider_id)])).get(String(order.rider_id)) ?? null;
  if (!pos) return null;
  const trail = withTrail ? await trailFor(sql, String(order.store_id), String(order.rider_id), Number(order.out_at) - PICKUP_SLACK_MS) : [];
  return customerDot(order as Parameters<typeof customerDot>[0], pos, trail, now, true);
}

/* ---------- Rider codes (managers only, see tracking.functions.ts) ---------- */

/** New code for a rider; the old one stops working at once. The code is returned once and never stored. */
export async function issueTracker(sql: Sql, storeId: string, riderId: string, by: string): Promise<string> {
  await ensureTrackingTables(sql);
  const code = newTrackingCode(randomBytes(32));
  await sql`insert into rider_trackers (rider_id, store_id, code_hash, created_by)
    values (${riderId}, ${storeId}, ${hashCode(code)}, ${by})
    on conflict (rider_id, store_id) do update set code_hash = excluded.code_hash, created_by = excluded.created_by,
      created_at = now(), revoked_at = null, last_seen = null`;
  return code;
}

export async function revokeTracker(sql: Sql, storeId: string, riderId: string) {
  await ensureTrackingTables(sql);
  await sql`update rider_trackers set revoked_at = now() where rider_id = ${riderId} and store_id = ${storeId} and revoked_at is null`;
}

export async function trackerRows(sql: Sql, storeId: string): Promise<{ rider_id: string; created_at: number; last_seen: number | null }[]> {
  await ensureTrackingTables(sql);
  const rows = await sql<{ rider_id: string; created_at: Date; last_seen: Date | null }[]>`
    select rider_id, created_at, last_seen from rider_trackers where store_id = ${storeId} and revoked_at is null`;
  return rows.map((r) => ({ rider_id: r.rider_id, created_at: r.created_at.getTime(), last_seen: r.last_seen ? r.last_seen.getTime() : null }));
}
