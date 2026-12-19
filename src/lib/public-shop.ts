/**
 * Public shop link (/s/<code>): anyone can browse a store and order as a guest.
 * Pure helpers shared by the server endpoints and the screens. Nothing here
 * exposes costs, stock quantities or other customers' data.
 */
import { stockFor } from "./online-order";
import { storeFeatures } from "./store-modules";
import { isRetail } from "./business-rules";
import { activeLipaNumbers } from "./lipa-numbers";
import { taxMode } from "./vat";
import { normalizeTzPhone } from "./delivery";

type Row = Record<string, any>;
type Snapshot = Record<string, unknown>;
const rows = (s: Snapshot, f: string): Row[] => (Array.isArray(s[f]) ? (s[f] as Row[]) : []);

/** Short code fixed by the store id, so a printed QR keeps working when the store is renamed. */
export const shopCode = (storeId: string) => storeId.replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase();
const slugify = (name: string) => name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
/** /s/asante-supermarket-1a2b3c — the name part is only for people; the code at the end finds the store. */
export const shopPath = (store: { id: string; name: string }) => `/s/${slugify(store.name) || "shop"}-${shopCode(store.id)}`;
export const codeFromSlug = (slug: string) => (slug.match(/([a-z0-9]{1,6})$/i)?.[1] ?? "").toLowerCase();

/** A store that takes online orders, found by the code at the end of its link. */
export function findShopStore(snapshot: Snapshot, slug: string): Row | null {
  const code = codeFromSlug(slug);
  if (!code) return null;
  const hits = rows(snapshot, "stores").filter((s) => shopCode(String(s.id)) === code);
  const store = hits.length === 1 ? hits[0] : null;
  if (!store || !isRetail(store.business_type) || !storeFeatures(store as never).onlineOrders) return null;
  return store;
}

/** What a visitor may know about the store. */
export function publicStoreInfo(store: Row, snapshot: Snapshot) {
  const products = rows(snapshot, "products").filter((p) => p.store_id === store.id && !p.archived_at && Number(p.price) > 0);
  const count = new Map<string, number>();
  for (const p of products) count.set(p.category || "Other", (count.get(p.category || "Other") ?? 0) + 1);
  return {
    id: String(store.id),
    name: String(store.name),
    location: String(store.location ?? ""),
    phone: String(store.contact_phone ?? ""),
    logo: typeof store.receipt_logo === "string" && store.receipt_logo.length < 200_000 ? store.receipt_logo : "",
    lipa: activeLipaNumbers(store.lipa_numbers).map((l) => ({ id: l.id, provider: l.provider, number: l.number, account_name: l.account_name })),
    delivery: {
      store_lat: store.store_lat, store_lng: store.store_lng, delivery_free_km: store.delivery_free_km,
      delivery_per_km: store.delivery_per_km, delivery_max_km: store.delivery_max_km, delivery_min_order: store.delivery_min_order, delivery_fee: store.delivery_fee,
    },
    vat: { vrn_number: taxMode(store) === "none" ? "" : String(store.vrn_number ?? ""), tax: store.tax ?? {} },
    loyalty: Number(store.loyalty_percentage ?? 1),
    wallets: storeFeatures(store as never).prepaidWallet,
    categories: [...count].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, count: n })),
    total: products.length,
  };
}
export type PublicStore = ReturnType<typeof publicStoreInfo>;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Every word must appear in the name, category, barcode or SKU; names starting with the query come first. */
export function searchProducts<P extends { name: string; category?: string; barcode?: string; sku?: string }>(list: P[], query: string, category: string): P[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const hits = list.filter((p) => {
    if (category !== "All" && (p.category || "Other") !== category) return false;
    if (!words.length) return true;
    const hay = norm(`${p.name} ${p.category ?? ""} ${p.barcode ?? ""} ${p.sku ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
  if (!words.length) return hits.sort((a, b) => a.name.localeCompare(b.name));
  const q = norm(query.trim());
  return hits.sort((a, b) => Number(!norm(a.name).startsWith(q)) - Number(!norm(b.name).startsWith(q)) || a.name.localeCompare(b.name));
}

// Stock of a whole store is worked out once per saved copy of the data.
const stockMemo = new WeakMap<object, Map<string, Map<string, number>>>();
function storeStock(snapshot: Snapshot, storeId: string): Map<string, number> {
  let byStore = stockMemo.get(snapshot);
  if (!byStore) { byStore = new Map(); stockMemo.set(snapshot, byStore); }
  let m = byStore.get(storeId);
  if (!m) {
    m = stockFor(snapshot, storeId, new Set(rows(snapshot, "products").filter((p) => p.store_id === storeId).map((p) => String(p.id))));
    byStore.set(storeId, m);
  }
  return m;
}

export type PublicProduct = { id: string; name: string; price: number; category: string; image?: string; emoji?: string; gradient?: string; tax_code?: string; in_stock: boolean };

/** One page of products for the public shop: in-stock first, then by search order. */
export function publicProducts(snapshot: Snapshot, store: Row, q: string, category: string, offset: number, limit: number) {
  const stock = storeStock(snapshot, String(store.id));
  const live = rows(snapshot, "products").filter((p) => p.store_id === store.id && !p.archived_at && Number(p.price) > 0) as { id: string; name: string; category?: string; barcode?: string; sku?: string }[];
  const found = searchProducts(live, q, category || "All");
  const ordered = [...found.filter((p) => (stock.get(p.id) ?? 0) > 0), ...found.filter((p) => (stock.get(p.id) ?? 0) <= 0)];
  const page: PublicProduct[] = ordered.slice(offset, offset + limit).map((raw) => {
    const p = raw as Row;
    return { id: String(p.id), name: String(p.name), price: Math.round(Number(p.price)), category: String(p.category || "Other"), image: typeof p.image === "string" && p.image.length < 300_000 ? p.image : undefined, emoji: p.emoji, gradient: p.gradient, tax_code: p.tax_code, in_stock: (stock.get(p.id) ?? 0) > 0 };
  });
  return { total: found.length, items: page };
}

/* ---------- Guest protection ---------- */

export const GUEST_OPEN_LIMIT = 2;
/** A phone may hold only a couple of unpaid guest orders at once (each holds stock for 30 minutes). */
export function guestOrderBlock(snapshot: Snapshot, phone: string): string | null {
  const p = normalizeTzPhone(phone);
  if (!p) return "Enter a valid phone number, e.g. 0754 123 456";
  const open = rows(snapshot, "orders").filter((o) => o.customer_id === "guest" && o.customer_phone === p && o.payment_status !== "paid" && !o.reversed && !o.is_reversal && o.status !== "completed");
  return open.length >= GUEST_OPEN_LIMIT ? "You already have orders waiting for payment. Pay or wait for them to expire before ordering again." : null;
}

/** What a guest sees about their own order (through the signed tracking link). */
export function guestOrderView(order: Row, store: Row) {
  return {
    id: String(order.id), receipt_no: String(order.receipt_no ?? ""), created_at: Number(order.created_at),
    status: order.status, delivery_type: order.delivery_type, payment_method: order.payment_method, payment_status: order.payment_status,
    reversed: !!order.reversed, cancel_reason: order.cancel_reason ?? null, out_at: order.out_at ?? null, rider_name: order.out_at ? order.rider_name ?? null : null,
    items: (order.items ?? []).map((i: Row) => ({ name: String(i.name), qty: Number(i.qty), price: Number(i.price) })),
    total_amount: Number(order.total_amount), amount_paid: Number(order.amount_paid ?? 0), delivery_fee: Number(order.delivery_fee ?? 0), vat_amount: Number(order.vat_amount ?? 0), vat_mode: order.vat_mode ?? null,
    store_name: String(store.name), lipa: activeLipaNumbers(store.lipa_numbers).map((l) => ({ id: l.id, provider: l.provider, number: l.number, account_name: l.account_name })),
  };
}
export type GuestOrderView = ReturnType<typeof guestOrderView>;
