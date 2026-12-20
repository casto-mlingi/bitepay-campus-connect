/**
 * Online orders and delivery — pure rules shared by the customer screen, the
 * server (which re-checks everything) and the staff/rider screens.
 *
 * Money is whole TZS. Distance is the straight line from the store pin to the
 * customer's pin (haversine); every started kilometre past the free radius is
 * charged at the store's per-km rate.
 */

export type GeoPoint = { lat: number; lng: number };
export type OnlinePayment = "wallet" | "lipa" | "pod";

/** Store fields used for delivery (all optional; unset = sensible defaults). */
export type DeliveryStore = {
  business_type?: string;
  store_lat?: number;
  store_lng?: number;
  /** Kilometres from the store that are delivered free. Default 3. */
  delivery_free_km?: number;
  /** TZS for every started km beyond the free radius. 0 = delivery always free. */
  delivery_per_km?: number;
  /** Furthest delivery in km. 0 / unset = no limit. */
  delivery_max_km?: number;
  /** Largest order a customer with an account may pay on delivery. 0 / unset = pay on delivery off. */
  pod_limit?: number;
  /** Smallest basket (goods only) accepted online. 0 / unset = none. */
  delivery_min_order?: number;
  /** Legacy flat fee (restaurants), used only when the store has no pin. */
  delivery_fee?: number;
};

export const DEFAULT_FREE_KM = 3;

export function validPoint(p: unknown): p is GeoPoint {
  const q = p as GeoPoint | null;
  return !!q && Number.isFinite(q.lat) && Number.isFinite(q.lng) && Math.abs(q.lat) <= 90 && Math.abs(q.lng) <= 180 && !(q.lat === 0 && q.lng === 0);
}

export function storePoint(store: DeliveryStore | null | undefined): GeoPoint | null {
  const p = { lat: Number(store?.store_lat), lng: Number(store?.store_lng) };
  return validPoint(p) ? p : null;
}

/** Great-circle distance in km, rounded to 0.1 km. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

const money = (n: unknown) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n)) : 0);

export type DeliveryQuote =
  | { ok: true; km: number | null; fee: number; free_km: number; per_km: number }
  | { ok: false; reason: string; km?: number };

/** Delivery fee for a customer pin. Without a store pin the legacy flat fee applies. */
export function deliveryQuote(store: DeliveryStore | null | undefined, to: GeoPoint | null | undefined): DeliveryQuote {
  const from = storePoint(store);
  const free_km = Math.max(0, Number.isFinite(Number(store?.delivery_free_km)) && store?.delivery_free_km != null ? Number(store.delivery_free_km) : DEFAULT_FREE_KM);
  const per_km = money(store?.delivery_per_km);
  if (!from) return { ok: true, km: null, fee: money(store?.delivery_fee), free_km, per_km };
  if (!validPoint(to)) return { ok: false, reason: "Share your location so we can work out the delivery cost" };
  const km = distanceKm(from, to);
  const max = Number(store?.delivery_max_km) || 0;
  if (max > 0 && km > max) return { ok: false, reason: `Sorry, we deliver up to ${max} km. You are ${km} km away.`, km };
  const extra = Math.max(0, km - free_km);
  // Every started km past the free radius is charged (3.2 km over = 4 km).
  const fee = extra > 0 ? Math.ceil(Math.round(extra * 10) / 10) * per_km : 0;
  return { ok: true, km, fee, free_km, per_km };
}

/** Which payment methods a checkout may offer. Guests always prepay (Lipa Namba). */
export function paymentOptions(store: DeliveryStore | null | undefined, opts: { signedIn: boolean; walletOn: boolean; lipaOn: boolean; total: number; delivery: boolean }): { method: OnlinePayment; allowed: boolean; reason?: string }[] {
  const limit = money(store?.pod_limit);
  const pod = !opts.signedIn ? "Create an account to pay on delivery"
    : !opts.delivery ? "Pay on delivery is for home delivery"
    : limit <= 0 ? "This store does not take payment on delivery"
    : opts.total > limit ? `Pay on delivery is up to ${limit.toLocaleString()} TZS`
    : undefined;
  return [
    { method: "wallet", allowed: opts.signedIn && opts.walletOn, reason: !opts.signedIn ? "Create an account to use a wallet" : !opts.walletOn ? "Wallets are off for this store" : undefined },
    { method: "lipa", allowed: opts.lipaOn, reason: opts.lipaOn ? undefined : "The store has no Lipa Namba yet" },
    { method: "pod", allowed: !pod, reason: pod },
  ];
}

export function podReason(store: DeliveryStore | null | undefined, signedIn: boolean, total: number, delivery: boolean): string | null {
  return paymentOptions(store, { signedIn, walletOn: true, lipaOn: true, total, delivery }).find((o) => o.method === "pod")?.reason ?? null;
}

/* ---------- Order life cycle ---------- */

export type DeliveryOrderLike = {
  id: string;
  store_id: string;
  status: "new" | "in-progress" | "ready" | "completed";
  delivery_type: "pickup" | "delivery";
  channel?: "online";
  payment_method?: OnlinePayment;
  payment_status: "paid" | "unpaid";
  total_amount: number;
  amount_paid?: number;
  reversed?: boolean;
  is_reversal?: boolean;
  rider_id?: string;
  rider_name?: string;
  assigned_at?: number;
  out_at?: number;
  delivered_at?: number;
  delivery_attempts?: DeliveryAttempt[];
  payments?: { id: string; amount: number; tender: "cash" | "mobile"; held_by?: string }[];
};

export type DeliveryStage = "awaiting_payment" | "new" | "packing" | "packed" | "on_the_way" | "done" | "cancelled";

/** One label for the board, the rider and the customer's tracking page. */
export function deliveryStage(o: DeliveryOrderLike): DeliveryStage {
  if (o.reversed || o.is_reversal) return "cancelled";
  if (o.status === "completed") return "done";
  if (o.payment_method === "lipa" && o.payment_status !== "paid") return "awaiting_payment";
  if (o.status === "new") return "new";
  if (o.status === "in-progress") return "packing";
  return o.out_at ? "on_the_way" : "packed";
}

export const STAGE_LABEL: Record<DeliveryStage, string> = {
  awaiting_payment: "Waiting for payment",
  new: "New order",
  packing: "Packing",
  packed: "Packed",
  on_the_way: "On the way",
  done: "Delivered",
  cancelled: "Cancelled",
};

export const outstanding = (o: Pick<DeliveryOrderLike, "total_amount" | "amount_paid" | "payment_status">) =>
  o.payment_status === "paid" ? 0 : Math.max(0, Math.round(o.total_amount - (o.amount_paid ?? 0)));

/* ---------- Dispatch rules: who may take the money, who may be assigned, failed deliveries ---------- */

/**
 * An online order is paid on the delivery board: the rider takes the money at the door (or the counter at pickup).
 * The Sales desk must not take cash for it while it is still in the pipeline: the drawer would count money the rider is carrying.
 * Returns the reason to show, or null when the Sales desk may handle the order.
 */
export function onlineCollectionBlock(o: Pick<DeliveryOrderLike, "channel" | "status" | "reversed" | "is_reversal">): string | null {
  if (o.channel !== "online") return null;
  if (o.reversed || o.is_reversal) return "This order was cancelled";
  if (o.status !== "completed") return "Online orders are paid on the Online orders board: the rider takes the money when handing over the order";
  return null;
}

/** Unpaid orders the Sales desk can collect on: never online orders (the delivery board owns them) and never cancelled ones. */
export function isOpenReceivable(o: Pick<DeliveryOrderLike, "channel" | "payment_status" | "reversed" | "is_reversal"> & { closed_out?: boolean }): boolean {
  return o.payment_status === "unpaid" && !o.closed_out && !o.is_reversal && !o.reversed && o.channel !== "online";
}

/** Online orders still to be collected on delivery, for the notice on the Sales desk. */
export function onlineToCollect(orders: DeliveryOrderLike[]) {
  const list = orders.filter((o) => o.channel === "online" && !o.reversed && !o.is_reversal && o.status !== "completed" && o.payment_method !== "lipa" && outstanding(o) > 0);
  return { count: list.length, total: list.reduce((s, o) => s + outstanding(o), 0) };
}

/** A rider can be chosen once the counter accepted the order, until the rider leaves with it. */
export function canAssignRider(o: DeliveryOrderLike): boolean {
  if (o.channel !== "online" || o.delivery_type !== "delivery") return false;
  const stage = deliveryStage(o);
  return (stage === "packing" || stage === "packed") && !o.out_at;
}

export const FAIL_REASONS = ["Customer not reachable", "Customer refused the order", "Could not find the address", "Customer could not pay", "Other"] as const;
export type DeliveryAttempt = { at: number; rider_id?: string; rider_name?: string; by_name: string; reason: string; note?: string };
type AttemptFields = { out_at?: number; rider_id?: string; rider_name?: string; assigned_at?: number; delivery_attempts?: DeliveryAttempt[] };

/**
 * The rider could not hand the order over. It comes back to the counter as "Packed" with no rider, the attempt is kept in its history,
 * and the counter either sends it again with a rider or cancels it (the stock returns and a paid order is refunded).
 * Nothing was collected, so there is no cash to fix.
 */
export function failAttempt<T extends AttemptFields>(o: T, input: { now: number; by_name: string; reason: string; note?: string }): T {
  const attempt: DeliveryAttempt = { at: input.now, rider_id: o.rider_id, rider_name: o.rider_name, by_name: input.by_name, reason: input.reason, ...(input.note?.trim() ? { note: input.note.trim() } : {}) };
  return { ...o, out_at: undefined, rider_id: undefined, rider_name: undefined, assigned_at: undefined, delivery_attempts: [...(o.delivery_attempts ?? []), attempt] };
}

/** Minutes after which an order still "on the way" is flagged to the counter. */
export const LONG_ON_ROAD_MIN = 60;

/** The counter's one-line view of what is out right now, in total and per rider. */
export function onTheRoad(orders: DeliveryOrderLike[], now: number) {
  const out = orders.filter((o) => deliveryStage(o) === "on_the_way");
  const mins = (o: DeliveryOrderLike) => Math.max(0, Math.round((now - (o.out_at ?? now)) / 60000));
  const riders = new Map<string, { rider_id: string; name: string; count: number; toCollect: number }>();
  for (const o of out) {
    const k = o.rider_id ?? "none";
    const r = riders.get(k) ?? { rider_id: k, name: o.rider_name ?? "Rider", count: 0, toCollect: 0 };
    r.count += 1; r.toCollect += outstanding(o);
    riders.set(k, r);
  }
  return {
    count: out.length,
    toCollect: out.reduce((s, o) => s + outstanding(o), 0),
    longest: out.reduce((m, o) => Math.max(m, mins(o)), 0),
    long: out.filter((o) => mins(o) >= LONG_ON_ROAD_MIN).length,
    riders: [...riders.values()].sort((a, b) => b.count - a.count),
  };
}

/* ---------- Rider cash ---------- */

export type RiderHandover = {
  id: string;
  store_id: string;
  rider_id: string;
  rider_name: string;
  amount: number;
  /** Cash payments (OrderPayment ids) this handover settles. */
  payment_ids: string[];
  received_by_id: string;
  received_by_name: string;
  received_by_role?: string;
  shift_id?: string;
  created_at: number;
};

/** Cash a rider collected on delivery and has not yet handed over. Mobile money goes straight to the store. */
export function riderCash(orders: DeliveryOrderLike[], handovers: Pick<RiderHandover, "rider_id" | "payment_ids">[], riderId: string) {
  const settled = new Set(handovers.filter((h) => h.rider_id === riderId).flatMap((h) => h.payment_ids));
  const open: { order_id: string; payment_id: string; amount: number }[] = [];
  for (const o of orders) for (const p of o.payments ?? []) {
    if (p.held_by === riderId && p.tender === "cash" && !settled.has(p.id)) open.push({ order_id: o.id, payment_id: p.id, amount: Math.round(p.amount) });
  }
  return { total: open.reduce((s, p) => s + p.amount, 0), open };
}

/** Every rider holding cash, for the handover panel. */
export function ridersHoldingCash(orders: DeliveryOrderLike[], handovers: Pick<RiderHandover, "rider_id" | "payment_ids">[]) {
  const ids = new Set<string>();
  for (const o of orders) for (const p of o.payments ?? []) if (p.held_by && p.tender === "cash") ids.add(p.held_by);
  return [...ids].map((id) => ({ rider_id: id, ...riderCash(orders, handovers, id) })).filter((r) => r.total > 0);
}

/* ---------- Location helpers ---------- */

/** Reads a pin from a Google/Apple/OSM maps link or a plain "lat, lng" text. */
export function parseLocation(text: string): GeoPoint | null {
  const s = decodeURIComponent(String(text ?? "")).trim();
  const patterns = [/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /[?&](?:q|query|ll|daddr|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/, /mlat=(-?\d{1,2}\.\d+)&mlon=(-?\d{1,3}\.\d+)/];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) { const p = { lat: Number(m[1]), lng: Number(m[2]) }; if (validPoint(p)) return p; }
  }
  return null;
}

export const mapsLink = (p: GeoPoint) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;

/** Tanzanian phone numbers in one form (2557XXXXXXXX) for matching and SMS. */
export function normalizeTzPhone(raw: string): string | null {
  const d = String(raw ?? "").replace(/[^\d]/g, "");
  const local = d.startsWith("255") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
  return /^[67]\d{8}$/.test(local) ? `255${local}` : null;
}

/* ---------- Messaging the customer from the board (opens WhatsApp / SMS on the staff phone; nothing is sent by BitePay) ---------- */

/** Tanzanian numbers to international digits: 0712… / +255712… / 712… → 255712…; others kept as digits. */
export function intlPhone(phone?: string | null): string | null {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("255") && d.length === 12) return d;
  if (d.startsWith("0") && d.length === 10) return `255${d.slice(1)}`;
  if (d.length === 9 && /^[67]/.test(d)) return `255${d}`;
  return d.length >= 9 ? d : null;
}

/** A short ready message for the order's current stage, in the customer's likely language (Swahili + English). */
export function customerMessage(o: DeliveryOrderLike & { receipt_no?: string; id: string; customer_name?: string; total_amount?: number; amount_paid?: number }, storeName: string, stage = deliveryStage(o)): string {
  const ref = o.receipt_no ?? o.id;
  const name = (o.customer_name ?? "").split(" ")[0] || "Mteja";
  const owing = Math.max(0, Number(o.total_amount ?? 0) - Number(o.amount_paid ?? 0));
  const money = (n: number) => `TZS ${Math.round(n).toLocaleString("en-US")}`;
  const body: Record<DeliveryStage, string> = {
    awaiting_payment: `oda yako ${ref} inasubiri malipo ya ${money(owing)} kwa Lipa Namba. / Your order ${ref} is waiting for payment of ${money(owing)}.`,
    new: `tumepokea oda yako ${ref}. / We received your order ${ref}.`,
    packing: `tunafungasha oda yako ${ref}. / We are packing your order ${ref}.`,
    packed: o.delivery_type === "delivery" ? `oda yako ${ref} iko tayari na itatumwa muda mfupi. / Your order ${ref} is ready and leaves soon.` : `oda yako ${ref} iko tayari, karibu uichukue. / Your order ${ref} is ready for pickup.`,
    on_the_way: `oda yako ${ref} iko njiani.${owing ? ` Andaa ${money(owing)}.` : ""} / Your order ${ref} is on the way.${owing ? ` Please have ${money(owing)} ready.` : ""}`,
    done: `asante kwa kununua! Oda ${ref} imekamilika. / Thank you! Order ${ref} is complete.`,
    cancelled: `oda yako ${ref} imesitishwa. Wasiliana nasi kwa maswali. / Your order ${ref} was cancelled. Contact us with any questions.`,
  };
  return `Habari ${name}, ${body[stage]} — ${storeName}`;
}

export const whatsappLink = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
export const smsLink = (phone: string, text: string) => `sms:+${phone}?body=${encodeURIComponent(text)}`;
