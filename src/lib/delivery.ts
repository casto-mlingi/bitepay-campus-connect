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
  /** Most cash one rider may hold before the desk flags it. 0 / unset = no limit. */
  rider_cash_limit?: number;
  /** Hours a rider may keep cash before the desk flags it. Unset = 12. */
  rider_cash_hours?: number;
  /** Minutes an order may stay "on the way" before the counter is warned. Unset = 60. */
  road_alert_min?: number;
  /** "fixed" = the same minutes for every order (road_alert_min); "distance" = base minutes + minutes per km of that order. Unset = fixed. */
  road_alert_mode?: "fixed" | "distance";
  /** Distance mode: minutes allowed whatever the distance (leaving the store, parking, handing over). Default 15. */
  road_alert_base_min?: number;
  /** Distance mode: extra minutes allowed for every km of the order's delivery distance. Default 4. */
  road_alert_per_km?: number;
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
  delivery_km?: number;
  rider_id?: string;
  rider_name?: string;
  assigned_at?: number;
  out_at?: number;
  delivered_at?: number;
  delivery_attempts?: DeliveryAttempt[];
  payments?: { id: string; amount: number; tender: "cash" | "mobile"; held_by?: string; created_at?: number }[];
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

/** Minutes after which an order still "on the way" is flagged to the counter, when the owner has not chosen. */
export const LONG_ON_ROAD_MIN = 60;
export const ROAD_ALERT_RANGE = { min: 5, max: 1440 } as const;

/** The store's "too long on the road" limit in minutes: its own setting when valid, otherwise 60. */
export function roadAlertMin(store: { road_alert_min?: number } | null | undefined): number {
  const n = Math.round(Number(store?.road_alert_min));
  return Number.isFinite(n) && n >= ROAD_ALERT_RANGE.min && n <= ROAD_ALERT_RANGE.max ? n : LONG_ON_ROAD_MIN;
}

export const DEFAULT_ROAD_BASE_MIN = 15;
export const DEFAULT_ROAD_PER_KM = 4;
export const ROAD_BASE_RANGE = { min: 0, max: 240 } as const;
export const ROAD_PER_KM_RANGE = { min: 0, max: 30 } as const;

/** How long an order may be on the road: the same for all orders, or growing with its distance. */
export type RoadRule = { mode: "fixed" | "distance"; fixed: number; base: number; perKm: number };

const inRange = (n: number, r: { min: number; max: number }) => Number.isFinite(n) && n >= r.min && n <= r.max;

export function roadRule(store: Pick<DeliveryStore, "road_alert_min" | "road_alert_mode" | "road_alert_base_min" | "road_alert_per_km"> | null | undefined): RoadRule {
  const base = Math.round(Number(store?.road_alert_base_min));
  const perKm = Number(store?.road_alert_per_km);
  return {
    mode: store?.road_alert_mode === "distance" ? "distance" : "fixed",
    fixed: roadAlertMin(store),
    base: inRange(base, ROAD_BASE_RANGE) ? base : DEFAULT_ROAD_BASE_MIN,
    perKm: inRange(perKm, ROAD_PER_KM_RANGE) ? Math.round(perKm * 10) / 10 : DEFAULT_ROAD_PER_KM,
  };
}

/** Minutes this order may stay on the road before the counter is warned. An order with no known distance uses the fixed minutes. */
export function roadLimitMin(o: { delivery_km?: number }, rule: RoadRule): number {
  const km = o.delivery_km;
  if (rule.mode !== "distance" || km == null || !(km >= 0)) return rule.fixed;
  const m = Math.round(rule.base + rule.perKm * km);
  return Math.min(ROAD_ALERT_RANGE.max, Math.max(ROAD_ALERT_RANGE.min, m));
}

/** The counter's one-line view of what is out right now, in total and per rider. */
export function onTheRoad(orders: DeliveryOrderLike[], now: number, limit: number | ((o: DeliveryOrderLike) => number) = LONG_ON_ROAD_MIN) {
  const limitOf = typeof limit === "function" ? limit : () => limit;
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
    long: out.filter((o) => mins(o) >= limitOf(o)).length,
    riders: [...riders.values()].sort((a, b) => b.count - a.count),
  };
}

/* ---------- Rider cash ---------- */

/**
 * One row per thing that happened to a rider's cash, kept append-only so offline copies merge without losing any:
 *  - a handover: the cashier counted `amount` (it went into the drawer). `expected` is what the rider held;
 *    `short` is the part that did NOT arrive (it becomes the rider's debt); `paid_debt` is earlier debt paid back.
 *  - a write-off (`written_off` > 0, amount 0): a supervisor or the owner cleared part of the debt as a loss.
 * Rows from before this feature have none of the extra fields and mean "everything held was handed over".
 */
export type RiderHandover = {
  id: string;
  store_id: string;
  rider_id: string;
  rider_name: string;
  /** Cash counted and put into the drawer. */
  amount: number;
  /** Cash payments (OrderPayment ids) this handover settles. */
  payment_ids: string[];
  received_by_id: string;
  received_by_name: string;
  received_by_role?: string;
  shift_id?: string;
  created_at: number;
  /** Cash the rider was holding for payment_ids. Missing on old rows = amount. */
  expected?: number;
  /** Shortage added to the rider's debt: expected − counted. */
  short?: number;
  /** Earlier debt the rider paid back in this handover. */
  paid_debt?: number;
  /** Debt cleared as a loss by a supervisor or the owner. */
  written_off?: number;
  /** Why it was short, or why the debt was written off. */
  reason?: string;
};

type HandoverKey = Pick<RiderHandover, "rider_id" | "payment_ids">;
type HandoverMoney = Pick<RiderHandover, "rider_id" | "short" | "paid_debt" | "written_off">;

/** Cash a rider collected on delivery and has not yet handed over. Mobile money goes straight to the store. */
export function riderCash(orders: DeliveryOrderLike[], handovers: HandoverKey[], riderId: string) {
  const settled = new Set(handovers.filter((h) => h.rider_id === riderId).flatMap((h) => h.payment_ids));
  const open: { order_id: string; payment_id: string; amount: number; at: number }[] = [];
  for (const o of orders) for (const p of o.payments ?? []) {
    if (p.held_by === riderId && p.tender === "cash" && !settled.has(p.id)) open.push({ order_id: o.id, payment_id: p.id, amount: Math.round(p.amount), at: p.created_at ?? o.delivered_at ?? 0 });
  }
  return { total: open.reduce((s, p) => s + p.amount, 0), open };
}

/** Every rider holding cash. */
export function ridersHoldingCash(orders: DeliveryOrderLike[], handovers: HandoverKey[]) {
  const ids = new Set<string>();
  for (const o of orders) for (const p of o.payments ?? []) if (p.held_by && p.tender === "cash") ids.add(p.held_by);
  return [...ids].map((id) => ({ rider_id: id, ...riderCash(orders, handovers, id) })).filter((r) => r.total > 0);
}

/** What a rider still owes from earlier shortages: shortages − paid back − written off. Never below zero. */
export function riderDebt(handovers: HandoverMoney[], riderId: string): number {
  let d = 0;
  for (const h of handovers) if (h.rider_id === riderId) d += (h.short ?? 0) - (h.paid_debt ?? 0) - (h.written_off ?? 0);
  return Math.max(0, Math.round(d));
}

/** Hours a rider may keep cash before the desk flags it, when the owner has not chosen. */
export const DEFAULT_RIDER_CASH_HOURS = 12;

export type HandoverPlan =
  | { ok: false; reason: string }
  | { ok: true; counted: number; expected: number; debt: number; short: number; paid_debt: number; kind: "exact" | "short" | "payback"; message: string };

/**
 * What a count means. `expected` is the cash the rider holds for deliveries, `debt` what he still owes from before.
 * Counting less than expected leaves the difference as his debt; counting more pays his debt down (never above it).
 */
export function planHandover(input: { expected: number; debt: number; counted: number }): HandoverPlan {
  const expected = Math.max(0, Math.round(input.expected));
  const debt = Math.max(0, Math.round(input.debt));
  const counted = Math.round(input.counted);
  if (!Number.isFinite(counted) || counted < 0) return { ok: false, reason: "Type the cash you counted" };
  if (expected + debt <= 0) return { ok: false, reason: "This rider holds no cash and owes nothing" };
  if (counted > expected + debt) return { ok: false, reason: `That is more than the rider holds and owes (${fmt(expected + debt)})` };
  if (counted < expected) {
    const short = expected - counted;
    return { ok: true, counted, expected, debt, short, paid_debt: 0, kind: "short", message: `Short by ${fmt(short)}. It stays as a debt on the rider until the owner clears it.` };
  }
  const paid = counted - expected;
  if (paid > 0) return { ok: true, counted, expected, debt, short: 0, paid_debt: paid, kind: "payback", message: expected > 0 ? `All received, plus ${fmt(paid)} toward his earlier debt.` : `${fmt(paid)} paid toward his earlier debt.` };
  return { ok: true, counted, expected, debt, short: 0, paid_debt: 0, kind: "exact", message: "All received." };
}

const fmt = (n: number) => `TZS ${Math.round(n).toLocaleString("en-US")}`;

export type RiderAccount = {
  rider_id: string;
  /** Cash he holds for deliveries. */
  held: number;
  /** Deliveries behind that cash. */
  open: { order_id: string; payment_id: string; amount: number; at: number }[];
  /** Earlier shortages he still owes. */
  debt: number;
  /** Time the oldest cash he holds was collected (0 when unknown). */
  oldest_at: number;
  /** Holding cash for longer than the allowed hours. */
  overdue: boolean;
  /** Holding more than the cash limit. */
  over_limit: boolean;
};

/** The rider cash desk: every rider holding cash or owing money, the ones needing attention first. */
export function riderDesk(orders: DeliveryOrderLike[], handovers: (HandoverKey & HandoverMoney)[], opts: { now: number; limit?: number; hours?: number }) {
  const hours = opts.hours && opts.hours > 0 ? opts.hours : DEFAULT_RIDER_CASH_HOURS;
  const limit = opts.limit && opts.limit > 0 ? opts.limit : 0;
  const ids = new Set<string>();
  for (const o of orders) for (const p of o.payments ?? []) if (p.held_by && p.tender === "cash") ids.add(p.held_by);
  for (const h of handovers) ids.add(h.rider_id);
  const riders: RiderAccount[] = [];
  for (const id of ids) {
    const c = riderCash(orders, handovers, id);
    const debt = riderDebt(handovers, id);
    if (c.total <= 0 && debt <= 0) continue;
    const times = c.open.map((p) => p.at).filter((t) => t > 0);
    const oldest_at = times.length ? Math.min(...times) : 0;
    riders.push({
      rider_id: id, held: c.total, open: c.open, debt, oldest_at,
      overdue: c.total > 0 && oldest_at > 0 && opts.now - oldest_at > hours * 3_600_000,
      over_limit: limit > 0 && c.total > limit,
    });
  }
  riders.sort((a, b) => Number(b.overdue || b.over_limit) - Number(a.overdue || a.over_limit) || (b.held + b.debt) - (a.held + a.debt));
  return {
    riders,
    held: riders.reduce((s, r) => s + r.held, 0),
    debt: riders.reduce((s, r) => s + r.debt, 0),
    needAttention: riders.filter((r) => r.overdue || r.over_limit).length,
  };
}

/** Cash riders hold plus shortages they owe, across all riders: the "due from riders" line of the books. */
export function riderBooks(orders: DeliveryOrderLike[], handovers: (HandoverKey & HandoverMoney)[]) {
  const d = riderDesk(orders, handovers, { now: 0 });
  return { held: d.held, debt: d.debt };
}

/** Plain lines for a printed or shared handover slip. */
export function handoverSlip(h: RiderHandover, input: { storeName: string; lines: { receipt: string; customer: string; amount: number }[]; debtAfter: number }): string[] {
  const out = [`RIDER CASH HANDOVER`, input.storeName, new Date(h.created_at).toLocaleString(), ""];
  out.push(`Rider:        ${h.rider_name}`, `Received by:  ${h.received_by_name}${h.received_by_role ? ` (${h.received_by_role})` : ""}`, "");
  for (const l of input.lines) out.push(`${l.receipt}  ${l.customer}`.slice(0, 30).padEnd(30) + ` ${Math.round(l.amount).toLocaleString("en-US")}`);
  if (input.lines.length) out.push("");
  const expected = h.expected ?? h.amount;
  out.push(`Expected:     ${fmt(expected)}`, `Counted:      ${fmt(h.amount)}`);
  if ((h.short ?? 0) > 0) out.push(`SHORT:        ${fmt(h.short ?? 0)}${h.reason ? ` (${h.reason})` : ""}`);
  if ((h.paid_debt ?? 0) > 0) out.push(`Debt paid:    ${fmt(h.paid_debt ?? 0)}`);
  out.push(`Rider still owes: ${fmt(input.debtAfter)}`, "", "Rider: ____________    Cashier: ____________");
  return out;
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

/** Turn-by-turn directions to the customer, from wherever the rider is, in the maps app on his phone. A pin is exact; an address is searched. */
export function directionsLink(to: { pin?: GeoPoint | null; address?: string }): string | null {
  if (to.pin && validPoint(to.pin)) return `https://www.google.com/maps/dir/?api=1&destination=${to.pin.lat},${to.pin.lng}`;
  const a = (to.address ?? "").trim();
  return a ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a)}` : null;
}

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
