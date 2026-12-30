/**
 * Public shop endpoints (/s/<code>): no sign-in. Reads return only public store
 * fields and a page of products; guests can place a Lipa Namba order and follow
 * it with a signed tracking link. Every price, stock and fee is decided on the
 * server (online-order.ts), exactly as for signed-in customers.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { isLocalSyncHost } from "./snapshot-safety";

const Slug = z.string().trim().min(1).max(80);
const Point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

async function snapshotNow() {
  const { getSql } = await import("./db.server");
  const { loadEntry } = await import("./sync.functions");
  const sql = getSql();
  const entry = await loadEntry(sql, "global");
  if (!entry) throw new Error("The shop is not available right now");
  return { sql, snapshot: entry.snapshot as Record<string, unknown> };
}

async function shopOrThrow(slug: string) {
  const { snapshot, sql } = await snapshotNow();
  const { findShopStore } = await import("./public-shop");
  const store = findShopStore(snapshot, slug);
  if (!store) throw new Error("This shop link is not active");
  return { snapshot, sql, store };
}

export const publicShopInfo = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => z.object({ slug: Slug }).parse(raw))
  .handler(async ({ data }) => {
    const { snapshot, store } = await shopOrThrow(data.slug);
    const { publicStoreInfo } = await import("./public-shop");
    return publicStoreInfo(store, snapshot);
  });

export const publicShopProducts = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => z.object({ slug: Slug, q: z.string().max(80).default(""), category: z.string().max(80).default("All"), offset: z.number().int().min(0).max(100_000).default(0), limit: z.number().int().min(1).max(60).default(40) }).parse(raw))
  .handler(async ({ data }) => {
    const { snapshot, store } = await shopOrThrow(data.slug);
    const { publicProducts } = await import("./public-shop");
    return publicProducts(snapshot, store, data.q, data.category, data.offset, data.limit);
  });

// Per-address limit on guest orders (in memory; resets when the server restarts).
const recent = new Map<string, number[]>();
const IP_LIMIT = 6, IP_WINDOW = 60 * 60_000;
function clientIp(): string {
  const req = getRequest();
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}
function rateLimited(ip: string, now = Date.now()): boolean {
  const list = (recent.get(ip) ?? []).filter((t) => now - t < IP_WINDOW);
  recent.set(ip, list);
  if (list.length >= IP_LIMIT) return true;
  list.push(now);
  if (recent.size > 5000) recent.clear();
  return false;
}

function guardHost() {
  if (isLocalSyncHost(new URL(getRequest().url).host)) throw new Error("Local testing cannot write to shared customer data");
}

export const placeGuestOrder = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => z.object({
    slug: Slug,
    name: z.string().trim().min(2).max(60),
    phone: z.string().trim().min(9).max(20),
    items: z.array(z.object({ product_id: z.string().min(1).max(120), qty: z.number().int().min(1).max(999) })).min(1).max(100),
    delivery_type: z.enum(["pickup", "delivery"]),
    point: Point.nullable().optional(),
    address: z.string().max(300).optional(),
    note: z.string().max(300).optional(),
  }).parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    if (rateLimited(clientIp())) return { ok: false as const, reason: "Too many orders from this connection. Try again later or call the store." };
    const { sql, store } = await shopOrThrow(data.slug);
    const { guestOrderBlock } = await import("./public-shop");
    const { placeOrderTx } = await import("./online-order.server");
    const { withRetry } = await import("./sync.server");
    const r = await withRetry(() => placeOrderTx(sql, null, {
      store_id: String(store.id), items: data.items, delivery_type: data.delivery_type, point: data.point ?? null,
      address: data.address, note: data.note, payment: "lipa", phone: data.phone,
    }, { name: data.name, check: (snap) => guestOrderBlock(snap, data.phone) }));
    if (!r.ok) return r;
    const { orderTrackingToken } = await import("./auth/session.server");
    return { ok: true as const, order_id: String(r.order.id), token: orderTrackingToken(String(r.order.id)) };
  });

const Track = z.object({ slug: Slug, order_id: z.string().min(1).max(120), token: z.string().min(16).max(64) });

async function trackedOrder(input: z.infer<typeof Track>) {
  const { orderTrackingToken } = await import("./auth/session.server");
  const want = Buffer.from(orderTrackingToken(input.order_id));
  const got = Buffer.from(input.token);
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new Error("Order not found");
  const { snapshot, sql } = await snapshotNow();
  const order = (snapshot.orders as Record<string, any>[] | undefined)?.find((o) => o.id === input.order_id);
  const store = (snapshot.stores as Record<string, any>[] | undefined)?.find((s) => s.id === order?.store_id);
  if (!order || !store) throw new Error("Order not found");
  return { sql, order, store };
}

/** Guest tracking page: status, and settles a Lipa payment the gateway has matched. */
export const guestOrderStatus = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Track.parse(raw))
  .handler(async ({ data }) => {
    let { sql, order, store } = await trackedOrder(data);
    if (order.payment_method === "lipa" && order.payment_status !== "paid" && !order.reversed) {
      const { checkLipaTx } = await import("./online-order.server");
      const r = await checkLipaTx(sql, data.order_id);
      if (r.order) order = r.order;
    }
    const { guestOrderView } = await import("./public-shop");
    return guestOrderView(order, store);
  });

/** Guest tracking page: the rider's moving dot, only while this order is on the way. */
export const guestRiderDot = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Track.extend({ trail: z.boolean().optional() }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, order, store } = await trackedOrder(data);
    const { riderDotFor } = await import("./tracking.server");
    return { dot: await riderDotFor(sql, store, order, !!data.trail), tiles: typeof store.map_tile_url === "string" ? (store.map_tile_url as string) : null };
  });

/** Guest typed the receipt number from their payment SMS. */
export const guestSubmitReceipt = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Track.extend({ reference: z.string().trim().min(6).max(40) }).parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    const { sql, order, store } = await trackedOrder(data);
    const { payLipaTx } = await import("./online-order.server");
    const r = await payLipaTx(sql, String(order.store_id), data.order_id, data.reference);
    const { guestOrderView } = await import("./public-shop");
    return { status: r.status as string, message: "message" in r ? (r.message as string | undefined) : undefined, order: guestOrderView(r.order ?? order, store) };
  });
