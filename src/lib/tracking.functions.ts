/**
 * Live tracking for signed-in staff: issue a rider's tracking code, see which phones are
 * connected, and read the live map. Customers read their own rider's dot through
 * guestRiderDot (public-shop.functions) or orderRiderDot (online-order.functions).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Permission } from "./staff-rules";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The signed-in staff member, only when their role at this store holds the permission. */
async function requireAt(storeId: string, perm: Permission) {
  const { readSessionCookie } = await import("./auth/session.server");
  const s = readSessionCookie();
  if (!s || s.role !== "staff") throw new Error("Please sign in again.");
  const { getSql } = await import("./db.server");
  const sql = getSql();
  const { loadEntry } = await import("./sync.functions");
  const entry = await loadEntry(sql, "global");
  const snap = (entry?.snapshot ?? {}) as Record<string, Row[] | undefined>;
  const me = snap.profiles?.find((p) => p.id === s.uid && !p.disabled);
  const role = me?.memberships?.find((m: Row) => m.store_id === storeId)?.staff_role ?? (me?.store_id === storeId ? me?.staff_role : undefined);
  const { PERMISSIONS } = await import("./staff-rules");
  if (!role || !PERMISSIONS[role as keyof typeof PERMISSIONS]?.includes(perm)) throw new Error("You are not allowed to do this at this store.");
  return { sql, uid: s.uid, snap };
}

const Store = z.object({ store_id: z.string().min(1).max(120) });
const Rider = Store.extend({ rider_id: z.string().min(1).max(120) });

function ridersOf(snap: Record<string, Row[] | undefined>, storeId: string): Row[] {
  return (snap.profiles ?? []).filter((p) => !p.disabled && p.role === "staff" &&
    ((p.memberships ?? []).find((m: Row) => m.store_id === storeId)?.staff_role ?? (p.store_id === storeId ? p.staff_role : undefined)) === "delivery");
}

/** Which riders of this store have a tracking code and when their phone last connected. */
export const trackerOverview = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Store.parse(raw))
  .handler(async ({ data }) => {
    const { sql, snap } = await requireAt(data.store_id, "team.manage_cashier");
    const { trackerRows } = await import("./tracking.server");
    const rows = await trackerRows(sql, data.store_id);
    const riders = new Set(ridersOf(snap, data.store_id).map((r) => r.id as string));
    return { riders: rows.filter((r) => riders.has(r.rider_id)) };
  });

/** A new code for one rider. Shown once; the earlier code stops working at once. */
export const issueRiderTracker = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Rider.parse(raw))
  .handler(async ({ data }) => {
    const { sql, uid, snap } = await requireAt(data.store_id, "team.manage_cashier");
    if (!ridersOf(snap, data.store_id).some((r) => r.id === data.rider_id)) throw new Error("This person is not a rider of this store.");
    const { issueTracker } = await import("./tracking.server");
    const { formatTrackingCode } = await import("./tracking");
    const code = await issueTracker(sql, data.store_id, data.rider_id, uid);
    return { code, display: formatTrackingCode(code) };
  });

export const revokeRiderTracker = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Rider.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireAt(data.store_id, "team.manage_cashier");
    const { revokeTracker } = await import("./tracking.server");
    await revokeTracker(sql, data.store_id, data.rider_id);
    return { ok: true as const };
  });

/**
 * Riders on the road with their last position, for the counter's map. The driven trail is sent
 * only for the one rider the counter has selected, so a busy day stays light.
 */
export const liveRidersFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Store.extend({ trail_for: z.string().max(120).optional() }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, snap } = await requireAt(data.store_id, "delivery.manage");
    const store = snap.stores?.find((s) => s.id === data.store_id);
    const tracking_on = store?.live_tracking === true;
    const tiles: string | null = typeof store?.map_tile_url === "string" ? store.map_tile_url : null;
    if (!tracking_on) return { tracking_on, now: Date.now(), tiles, riders: [], trail: [] as [number, number][] };
    const { liveRiders, thinTrail } = await import("./tracking");
    const { positionsFor, trailFor } = await import("./tracking.server");
    const orders = ((snap.orders ?? []) as Row[]).filter((o) => o.store_id === data.store_id);
    const now = Date.now();
    const ids = [...new Set(orders.filter((o) => o.rider_id).map((o) => String(o.rider_id)))];
    const positions = await positionsFor(sql, data.store_id, ids);
    const riders = liveRiders(orders as Parameters<typeof liveRiders>[0], positions, now);
    let trail: [number, number][] = [];
    const pick = data.trail_for ? riders.find((r) => r.rider_id === data.trail_for) : undefined;
    if (pick?.pos) {
      const carried = new Set(pick.orders.map((o) => o.id));
      const since = Math.min(...orders.filter((o) => carried.has(o.id) && o.out_at).map((o) => Number(o.out_at))) - 120_000;
      const pts = await trailFor(sql, data.store_id, pick.rider_id, since);
      trail = thinTrail(pts, 200).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5] as [number, number]);
    }
    return { tracking_on, now, tiles, riders, trail };
  });
