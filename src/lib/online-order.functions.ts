/**
 * Online-order endpoints. Customers never write orders or wallet rows from
 * their phone: these calls do it on the server (see online-order.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { isLocalSyncHost } from "./snapshot-safety";

const Point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const PlaceInput = z.object({
  store_id: z.string().min(1).max(120),
  items: z.array(z.object({ product_id: z.string().min(1).max(120), qty: z.number().int().min(1).max(999) })).min(1).max(200),
  delivery_type: z.enum(["pickup", "delivery"]),
  point: Point.nullable().optional(),
  address: z.string().max(300).optional(),
  note: z.string().max(300).optional(),
  payment: z.enum(["wallet", "lipa", "pod"]),
  phone: z.string().max(30).optional(),
});
const OrderRef = z.object({ order_id: z.string().min(1).max(120) });

function guardHost() {
  if (isLocalSyncHost(new URL(getRequest().url).host)) throw new Error("Local testing cannot write to shared customer data");
}

async function session() {
  const { readSessionCookie } = await import("./auth/session.server");
  const s = readSessionCookie();
  if (!s) throw new Error("Please sign in again.");
  const { getSql } = await import("./db.server");
  return { s, sql: getSql() };
}

export const placeOnlineOrderFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => PlaceInput.parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    const { s, sql } = await session();
    if (s.role !== "customer") throw new Error("Sign in with a customer account to order");
    const { placeOrderTx } = await import("./online-order.server");
    const { withRetry } = await import("./sync.server");
    return withRetry(() => placeOrderTx(sql, s.uid, data));
  });

async function ownOrder(orderId: string) {
  const { s, sql } = await session();
  const { loadEntry } = await import("./sync.functions");
  const entry = await loadEntry(sql, "global");
  const order = (entry?.snapshot.orders as Record<string, any>[] | undefined)?.find((o) => o.id === orderId);
  const { canSeeOrder } = await import("./online-order.server");
  if (!entry || !canSeeOrder(entry.snapshot, s.uid, order)) throw new Error("Order not found");
  return { sql, order: order! };
}

/** Customer or staff: has the Lipa Namba payment arrived? Settles the order when it has. */
export const checkOrderPayment = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => OrderRef.parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    const { sql, order } = await ownOrder(data.order_id);
    if (order.payment_method !== "lipa") return { status: "n/a", payment_status: order.payment_status as string, reversed: !!order.reversed };
    const { checkLipaTx } = await import("./online-order.server");
    const r = await checkLipaTx(sql, data.order_id);
    return { status: r.status, payment_status: String(r.order?.payment_status ?? order.payment_status), reversed: !!r.order?.reversed };
  });

/** Signed-in customer (or store staff): the rider's moving dot, only while this order is on the way. */
export const orderRiderDot = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => OrderRef.extend({ trail: z.boolean().optional() }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, order } = await ownOrder(data.order_id);
    const { loadEntry } = await import("./sync.functions");
    const entry = await loadEntry(sql, "global");
    const store = (entry?.snapshot.stores as Record<string, any>[] | undefined)?.find((s) => s.id === order.store_id);
    if (!store) return { dot: null, tiles: null as string | null };
    const { riderDotFor } = await import("./tracking.server");
    return { dot: await riderDotFor(sql, store, order, !!data.trail), tiles: typeof store.map_tile_url === "string" ? (store.map_tile_url as string) : null };
  });

/** Customer typed the receipt number from their payment SMS. */
export const submitOrderReceipt = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => OrderRef.extend({ reference: z.string().trim().min(6).max(40) }).parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    const { sql, order } = await ownOrder(data.order_id);
    if (order.payment_method !== "lipa") throw new Error("This order is not paid by Lipa Namba");
    const { payLipaTx } = await import("./online-order.server");
    const r = await payLipaTx(sql, String(order.store_id), data.order_id, data.reference);
    return { status: r.status as string, message: "message" in r ? (r.message as string | undefined) : undefined, payment_status: String(r.order?.payment_status ?? order.payment_status), reversed: !!r.order?.reversed };
  });

const MenuInput = z.object({
  store_id: z.string().min(1).max(120),
  items: z.array(z.object({ product_id: z.string().min(1).max(120), qty: z.number().int().min(1).max(999) })).min(1).max(200),
  delivery_type: z.enum(["pickup", "delivery"]),
  address: z.string().max(300).optional(),
  note: z.string().max(300).optional(),
});

/** Food-menu checkout: the server charges the wallet (customer phones cannot write wallet rows). */
export const placeMenuOrderFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => MenuInput.parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    const { s, sql } = await session();
    if (s.role !== "customer") throw new Error("Sign in with a customer account to order");
    const { placeMenuOrderTx } = await import("./online-order.server");
    const { withRetry } = await import("./sync.server");
    return withRetry(() => placeMenuOrderTx(sql, s.uid, data));
  });

export const confirmCustomQuoteFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => z.object({ request_id: z.string().min(1).max(120) }).parse(raw))
  .handler(async ({ data }) => {
    guardHost();
    const { s, sql } = await session();
    if (s.role !== "customer") throw new Error("Customers only");
    const { confirmCustomQuoteTx } = await import("./online-order.server");
    const { withRetry } = await import("./sync.server");
    return withRetry(() => confirmCustomQuoteTx(sql, s.uid, data.request_id));
  });
