/**
 * Online orders are written by the server, never by the customer's device:
 * prices, stock, delivery fee, wallet balance and payment rules are all taken
 * from the shared records at the moment the order is placed. These functions
 * are pure (snapshot in, new snapshot out) so the rules are tested without a
 * database; online-order.functions runs them inside a row lock.
 */
import { deliveryQuote, podReason, validPoint, normalizeTzPhone, type GeoPoint, type OnlinePayment } from "./delivery";
import { storeFeatures } from "./store-modules";
import { accountForReceipt, applyDelta, type Treasury } from "./accounts";
import { isRetail, newOrderId, type BusinessType } from "./business-rules";
import { activeLipaNumbers } from "./lipa-numbers";
import { restockedMap, type ReturnRecord } from "./return-cases";
import { canonicalWallet, liveWallet, loyaltyReward } from "./wallet-balances";
import { saleTax, orderTaxFields, validTaxCode } from "./vat";

type Row = Record<string, any>;
type Snapshot = Record<string, unknown>;
const rows = (s: Snapshot, f: string): Row[] => (Array.isArray(s[f]) ? (s[f] as Row[]) : []);
const orgOf = (store: Row) => String(store.owner_user_id ?? store.id);

export type OnlineOrderInput = {
  store_id: string;
  items: { product_id: string; qty: number }[];
  delivery_type: "pickup" | "delivery";
  point?: GeoPoint | null;
  address?: string;
  note?: string;
  payment: OnlinePayment;
  /** Contact phone (required for delivery). */
  phone?: string;
};

export type Placed = { ok: true; snapshot: Snapshot; order: Row } | { ok: false; reason: string };

/** Stock of the given products only (opening + received − sold), same rule as retail-stock. */
export function stockFor(snapshot: Snapshot, storeId: string, ids: Set<string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of rows(snapshot, "products")) if (ids.has(p.id) && p.store_id === storeId) out.set(p.id, Number(p.opening_stock ?? 0));
  for (const r of rows(snapshot, "purchases")) if (r.store_id === storeId && ids.has(r.product_id)) out.set(r.product_id, (out.get(r.product_id) ?? 0) + Number(r.qty ?? 0));
  for (const o of rows(snapshot, "orders")) {
    if (o.store_id !== storeId) continue;
    // Same rule as retail-stock: returned goods that are damaged, or held for inspection, do not come back into stock.
    for (const i of o.items ?? []) if (ids.has(i.product_id) && !i.damaged && !i.held) out.set(i.product_id, (out.get(i.product_id) ?? 0) - Number(i.qty ?? 0));
  }
  // Goods the GRN manager put back on the shelf after inspecting a return.
  for (const [id, qty] of restockedMap(rows(snapshot, "returnRecords").filter((r) => r.store_id === storeId) as unknown as ReturnRecord[])) if (ids.has(id)) out.set(id, (out.get(id) ?? 0) + qty);
  return out;
}

function unitCosts(snapshot: Snapshot, storeId: string, ids: Set<string>): Map<string, number> {
  const qty = new Map<string, number>(), value = new Map<string, number>();
  for (const p of rows(snapshot, "products")) if (ids.has(p.id) && p.store_id === storeId) { qty.set(p.id, Number(p.opening_stock ?? 0)); value.set(p.id, Number(p.opening_stock ?? 0) * Number(p.cost_price ?? 0)); }
  for (const r of rows(snapshot, "purchases")) if (r.store_id === storeId && ids.has(r.product_id)) { qty.set(r.product_id, (qty.get(r.product_id) ?? 0) + Number(r.qty ?? 0)); value.set(r.product_id, (value.get(r.product_id) ?? 0) + Number(r.total_cost ?? 0)); }
  const out = new Map<string, number>();
  for (const id of ids) { const q = qty.get(id) ?? 0; const p = rows(snapshot, "products").find((x) => x.id === id); out.set(id, q > 0 ? (value.get(id) ?? 0) / q : Number(p?.cost_price ?? 0)); }
  return out;
}

const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`; };

/** Builds the order and every row it needs. customerId null = guest (prepay only). */
export function placeOnlineOrder(snapshot: Snapshot, input: OnlineOrderInput, customerId: string | null, guest?: { name: string }, now = Date.now()): Placed {
  const store = rows(snapshot, "stores").find((s) => s.id === input.store_id);
  if (!store) return { ok: false, reason: "Store not found" };
  const features = storeFeatures(store as never);
  if (!isRetail(store.business_type as BusinessType)) return { ok: false, reason: "Online orders for this business type use the menu checkout" };
  if (!features.onlineOrders) return { ok: false, reason: "This store is not taking online orders right now" };
  const customer = customerId ? rows(snapshot, "profiles").find((p) => p.id === customerId && p.role === "customer" && !p.disabled) : null;
  if (customerId && !customer) return { ok: false, reason: "Sign in again to order" };
  if (!customer && !guest?.name?.trim()) return { ok: false, reason: "Enter your name" };

  // Items: merge duplicates, prices and names from the store's records only.
  const wanted = new Map<string, number>();
  for (const i of input.items) {
    if (!Number.isSafeInteger(i.qty) || i.qty <= 0 || i.qty > 999) return { ok: false, reason: "Check the quantities in your basket" };
    wanted.set(i.product_id, (wanted.get(i.product_id) ?? 0) + i.qty);
  }
  if (!wanted.size) return { ok: false, reason: "Your basket is empty" };
  const ids = new Set(wanted.keys());
  const products = new Map(rows(snapshot, "products").filter((p) => ids.has(p.id) && p.store_id === store.id && !p.archived_at).map((p) => [p.id, p]));
  const missing = [...ids].filter((id) => !products.has(id));
  if (missing.length) return { ok: false, reason: "Some items are no longer sold. Remove them and try again." };
  const stock = stockFor(snapshot, store.id, ids);
  const short = [...wanted].filter(([id, q]) => q > Math.max(0, stock.get(id) ?? 0)).map(([id]) => {
    const left = Math.max(0, stock.get(id) ?? 0);
    return `${products.get(id)!.name} (${left ? `only ${left} left` : "out of stock"})`;
  });
  if (short.length) return { ok: false, reason: `Not enough stock: ${short.join(", ")}` };
  const items = [...wanted].map(([id, qty]) => { const p = products.get(id)!; return { product_id: id, name: String(p.name), price: Math.round(Number(p.price)), qty }; });
  if (items.some((i) => !Number.isSafeInteger(i.price) || i.price <= 0)) return { ok: false, reason: "An item has no price yet. Ask the store." };
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const min = Math.max(0, Math.round(Number(store.delivery_min_order) || 0));
  if (subtotal < min) return { ok: false, reason: `The smallest online order is ${min.toLocaleString()} TZS` };

  // Delivery: fee from the store's policy and the customer's pin.
  const delivery = input.delivery_type === "delivery";
  let fee = 0, km: number | undefined;
  const phone = input.phone ? normalizeTzPhone(input.phone) : null;
  if (input.phone && !phone) return { ok: false, reason: "Enter a valid phone number, e.g. 0754 123 456" };
  if (!customer && !phone) return { ok: false, reason: "Enter your phone number" };
  if (delivery) {
    if (!phone && !customer?.phone) return { ok: false, reason: "Add a phone number for the rider" };
    if (!input.address?.trim()) return { ok: false, reason: "Add where we should deliver" };
    const q = deliveryQuote(store, input.point);
    if (!q.ok) return { ok: false, reason: q.reason };
    fee = q.fee; km = q.km ?? undefined;
  }
  // VAT policy of the store (vat.ts): exclusive adds VAT to the goods; delivery is charged as quoted.
  const tax = saleTax(items, store, (id) => (validTaxCode(products.get(id)?.tax_code) ? products.get(id)!.tax_code : undefined));
  const total = tax.total + fee;

  const id = newOrderId();
  const receipt_no = `W-${day(now)}-${id.slice(-6).toUpperCase()}`;
  const costs = unitCosts(snapshot, store.id, ids);
  const order: Row = {
    id, store_id: store.id, receipt_no, channel: "online", payment_method: input.payment,
    customer_id: customer?.id ?? "guest", customer_name: customer?.full_name ?? guest!.name.trim().slice(0, 60),
    customer_phone: phone ?? customer?.phone ?? undefined,
    items: tax.lines, total_amount: total, ...orderTaxFields(tax), status: "new", delivery_type: input.delivery_type, payment_status: "unpaid",
    created_at: now, updated_at: now, amount_paid: 0, cash_paid: 0, wallet_paid: 0,
    cost_amount: Math.round(items.reduce((s, i) => s + (costs.get(i.product_id) ?? 0) * i.qty, 0)),
    ...(delivery ? { delivery_address: input.address!.trim().slice(0, 300), delivery_note: input.note?.trim().slice(0, 300) || undefined, delivery_fee: fee, delivery_km: km, ...(validPoint(input.point) ? { delivery_lat: input.point.lat, delivery_lng: input.point.lng } : {}) } : {}),
  };
  const newTx: Row[] = [];
  let profiles = rows(snapshot, "profiles");

  if (input.payment === "wallet") {
    if (!customer) return { ok: false, reason: "Create an account to pay from a wallet" };
    if (!features.prepaidWallet) return { ok: false, reason: "Wallets are off for this store" };
    const org = orgOf(store);
    const siblings = rows(snapshot, "stores").filter((s) => orgOf(s) === org).map((s) => String(s.id));
    const txs = rows(snapshot, "transactions") as never[];
    const anchor = customer.wallet_anchors?.[org] ?? { balance: canonicalWallet(customer as never, org, siblings), transaction_ids: (txs as Row[]).filter((t) => t.customer_id === customer.id && (t.store_id === org || siblings.includes(t.store_id))).map((t) => t.id) };
    const anchored = { ...customer, wallet_anchors: { ...(customer.wallet_anchors ?? {}), [org]: anchor } };
    const balance = liveWallet(anchored as never, org, siblings, txs);
    if (balance < total) return { ok: false, reason: `Wallet balance is ${balance.toLocaleString()} TZS. Top up ${(total - balance).toLocaleString()} TZS or choose another payment.` };
    const after = balance - total;
    const loyalty = loyaltyReward(subtotal, Number(store.loyalty_percentage ?? 1), after);
    Object.assign(order, { payment_status: "paid", amount_paid: total, wallet_paid: total, wallet_charge: total, loyalty_earned: loyalty, wallet_balance_after: after + loyalty });
    newTx.push({ id: `t-${id}`, store_id: store.id, customer_id: customer.id, order_id: id, type: "deduction", balance_before: balance, amount: total, description: `Online order ${receipt_no}`, created_at: now });
    if (loyalty > 0) newTx.push({ id: `tl-${id}`, store_id: store.id, customer_id: customer.id, order_id: id, type: "topup", balance_before: after, amount: loyalty, description: `Loyalty reward (${receipt_no})`, created_at: now + 1 });
    const inOrg = siblings.includes(String(customer.store_id ?? "")) || customer.store_id === org;
    const wallets = { ...(customer.wallets ?? {}) };
    for (const sid of siblings) if (sid !== org) delete wallets[sid];
    wallets[org] = after + loyalty;
    profiles = profiles.map((p) => p.id === customer.id ? { ...anchored, wallets, wallet_balance: inOrg ? after + loyalty : p.wallet_balance, updated_at: now } : p);
  } else if (input.payment === "lipa") {
    if (!activeLipaNumbers(store.lipa_numbers).length) return { ok: false, reason: "The store has no Lipa Namba yet. Choose another payment." };
    order.lipa_checkout_id = id;
  } else if (input.payment === "pod") {
    const why = podReason(store, !!customer, total, delivery);
    if (why) return { ok: false, reason: why };
  } else return { ok: false, reason: "Choose how to pay" };

  // Tell the counter staff (cashiers, supervisors, owners of this store).
  const managers = profiles.filter((p) => p.role === "staff" && !p.disabled && ["cashier", "supervisor", "owner"].includes(String((p.memberships as Row[] | undefined)?.find((m) => m.store_id === store.id)?.staff_role ?? (p.store_id === store.id ? p.staff_role : ""))));
  const notes = managers.map((p) => ({ id: `n-${id}-${p.id}`, store_id: store.id, user_id: p.id, kind: "order", title: "New online order 🛒", body: `${order.customer_name} · ${items.length} item${items.length === 1 ? "" : "s"} · ${total.toLocaleString()} TZS · ${delivery ? "Delivery" : "Pickup"} · ${input.payment === "pod" ? "Pay on delivery" : input.payment === "lipa" ? "Lipa Namba" : "Wallet (paid)"}`, created_at: now, read: false }));

  return {
    ok: true,
    order,
    snapshot: {
      ...snapshot,
      orders: [order, ...rows(snapshot, "orders")],
      transactions: [...newTx, ...rows(snapshot, "transactions")],
      notifications: [...notes, ...rows(snapshot, "notifications")],
      profiles,
    },
  };
}

/**
 * A verified Lipa Namba payment (SMS matched by the gateway) settles the order.
 * Idempotent: the payment id is fixed by the order, so a second call changes nothing.
 */
export function settleLipaPayment(snapshot: Snapshot, orderId: string, paid: { amount: number; reference: string }, now = Date.now()): { snapshot: Snapshot; changed: boolean } {
  const order = rows(snapshot, "orders").find((o) => o.id === orderId);
  const payId = `lipa-${orderId}`;
  if (!order || order.reversed || (order.payments ?? []).some((p: Row) => p.id === payId)) return { snapshot, changed: false };
  const amount = Math.round(paid.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) return { snapshot, changed: false };
  const paidTotal = Number(order.amount_paid ?? 0) + amount;
  const next = {
    ...order,
    payments: [...(order.payments ?? []), { id: payId, amount, tender: "mobile", reference: paid.reference, receipt_no: order.receipt_no, created_at: now, by_name: "Lipa Namba (confirmed by SMS)" }],
    amount_paid: paidTotal, cash_paid: paidTotal, tender: "mobile", reference: paid.reference,
    payment_status: paidTotal >= Number(order.total_amount) ? "paid" : "unpaid",
    lipa_paid_at: now, updated_at: now,
  };
  // Lipa Namba money arrives on a mobile network the SMS does not name here, so it goes to "Other mobile money".
  const treasuries = { ...((snapshot.treasuries as Record<string, Treasury>) ?? {}) };
  treasuries[order.store_id] = applyDelta(treasuries[order.store_id], "mobile_other", amount);
  const notes = order.customer_id !== "guest" ? [{ id: `n-paid-${orderId}`, store_id: order.store_id, user_id: order.customer_id, kind: "order", title: "Payment received ✅", body: `${order.receipt_no}: ${amount.toLocaleString()} TZS received. We are preparing your order.`, created_at: now, read: false }] : [];
  return {
    changed: true,
    snapshot: { ...snapshot, orders: rows(snapshot, "orders").map((o) => (o.id === orderId ? next : o)), treasuries, notifications: [...notes, ...rows(snapshot, "notifications")] },
  };
}

/** Unpaid Lipa Namba orders hold stock; after this long they are cancelled and the stock returns. */
export const LIPA_WINDOW_MIN = 30;

/** Cancels Lipa orders still unpaid after the window: a credit note with negative quantities returns the stock. */
export function expireUnpaidLipa(snapshot: Snapshot, now = Date.now(), minutes = LIPA_WINDOW_MIN): { snapshot: Snapshot; expired: string[] } {
  const cutoff = now - minutes * 60_000;
  const stale = rows(snapshot, "orders").filter((o) => o.channel === "online" && o.payment_method === "lipa" && o.payment_status !== "paid" && !o.reversed && !o.is_reversal && o.status === "new" && Number(o.amount_paid ?? 0) === 0 && Number(o.created_at) < cutoff);
  if (!stale.length) return { snapshot, expired: [] };
  const ids = new Set(stale.map((o) => o.id));
  const credits = stale.map((o) => ({
    ...o, id: `cn-${o.id}`, receipt_no: `CN-${o.receipt_no ?? o.id}`, items: (o.items ?? []).map((i: Row) => ({ ...i, qty: -i.qty })),
    total_amount: -o.total_amount, cost_amount: o.cost_amount == null ? undefined : -o.cost_amount, delivery_fee: o.delivery_fee == null ? undefined : -o.delivery_fee,
    vat_amount: o.vat_amount == null ? undefined : -o.vat_amount,
    status: "completed", is_reversal: true, reversal_of: o.id, created_at: now, updated_at: now, cancel_reason: "Lipa Namba payment not received in time",
  }));
  const notes = stale.filter((o) => o.customer_id !== "guest").map((o) => ({ id: `n-exp-${o.id}`, store_id: o.store_id, user_id: o.customer_id, kind: "order", title: "Order cancelled", body: `${o.receipt_no}: no payment arrived within ${minutes} minutes, so the order was cancelled. You have not been charged.`, created_at: now, read: false }));
  return {
    expired: [...ids],
    snapshot: {
      ...snapshot,
      orders: [...credits, ...rows(snapshot, "orders").map((o) => (ids.has(o.id) ? { ...o, reversed: true, cancel_reason: "Lipa Namba payment not received in time", updated_at: now } : o))],
      notifications: [...notes, ...rows(snapshot, "notifications")],
    },
  };
}

/* ---------- Server-side wallet actions for customers (no phone writes wallet rows) ---------- */

/** Customer wallet in the store's owner group: balance now, plus the anchored profile to save with any change. */
export function walletOf(snapshot: Snapshot, customer: Row, store: Row) {
  const org = orgOf(store);
  const siblings = rows(snapshot, "stores").filter((s) => orgOf(s) === org).map((s) => String(s.id));
  const txs = rows(snapshot, "transactions") as never[];
  const anchor = customer.wallet_anchors?.[org] ?? { balance: canonicalWallet(customer as never, org, siblings), transaction_ids: (txs as Row[]).filter((t) => t.customer_id === customer.id && (t.store_id === org || siblings.includes(t.store_id))).map((t) => t.id) };
  const anchored = { ...customer, wallet_anchors: { ...(customer.wallet_anchors ?? {}), [org]: anchor } };
  return { org, siblings, anchored, balance: liveWallet(anchored as never, org, siblings, txs) };
}

/** Profile rows with the customer's display balance set after a wallet change. */
function withWalletDisplay(snapshot: Snapshot, w: ReturnType<typeof walletOf>, customer: Row, balance: number, now: number) {
  const wallets = { ...(customer.wallets ?? {}) };
  for (const sid of w.siblings) if (sid !== w.org) delete wallets[sid];
  wallets[w.org] = balance;
  const inOrg = w.siblings.includes(String(customer.store_id ?? "")) || customer.store_id === w.org;
  return rows(snapshot, "profiles").map((p) => (p.id === customer.id ? { ...w.anchored, wallets, wallet_balance: inOrg ? balance : p.wallet_balance, updated_at: now } : p));
}

/** Approved pay-later credit for this customer in the store's group (staff approve requests). */
function creditLimit(snapshot: Snapshot, customerId: string, store: Row) {
  const org = orgOf(store);
  const orgOfStore = (sid: string) => { const s = rows(snapshot, "stores").find((x) => x.id === sid); return s ? orgOf(s) : sid; };
  return rows(snapshot, "payLaterRequests").filter((r) => r.customer_id === customerId && r.status === "approved" && orgOfStore(String(r.store_id)) === org).reduce((s, r) => s + Number(r.amount ?? 0), 0);
}

export type MenuOrderInput = { store_id: string; items: { product_id: string; qty: number }[]; delivery_type: "pickup" | "delivery"; address?: string; note?: string };

/** Food-menu checkout (restaurants, canteens): server prices, extra charge, delivery fee, VAT and the wallet charge. */
export function placeMenuOrder(snapshot: Snapshot, input: MenuOrderInput, customerId: string, now = Date.now()): Placed {
  const store = rows(snapshot, "stores").find((s) => s.id === input.store_id);
  if (!store) return { ok: false, reason: "Store not found" };
  if (isRetail(store.business_type as BusinessType)) return { ok: false, reason: "Shops use the online shop checkout" };
  const customer = rows(snapshot, "profiles").find((p) => p.id === customerId && p.role === "customer" && !p.disabled);
  if (!customer) return { ok: false, reason: "Sign in again to order" };
  const wanted = new Map<string, number>();
  for (const i of input.items) {
    if (!Number.isSafeInteger(i.qty) || i.qty <= 0 || i.qty > 999) return { ok: false, reason: "Check the quantities in your basket" };
    wanted.set(i.product_id, (wanted.get(i.product_id) ?? 0) + i.qty);
  }
  if (!wanted.size) return { ok: false, reason: "Your basket is empty" };
  const products = new Map(rows(snapshot, "products").filter((p) => wanted.has(p.id) && p.store_id === store.id && !p.archived_at).map((p) => [p.id, p]));
  if (products.size !== wanted.size) return { ok: false, reason: "Some dishes are no longer on the menu. Remove them and try again." };
  const items = [...wanted].map(([id, qty]) => { const p = products.get(id)!; return { product_id: id, name: String(p.name), price: Math.round(Number(p.price)), qty }; });
  if (items.some((i) => !Number.isSafeInteger(i.price) || i.price <= 0)) return { ok: false, reason: "A dish has no price yet. Ask the counter." };
  const delivery = input.delivery_type === "delivery";
  const address = input.address?.trim();
  if (delivery && !address) return { ok: false, reason: "Add where we should deliver" };
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const rate = Number.isFinite(Number(store.service_rate)) ? Number(store.service_rate) : 5;
  const extra = Math.max(0, Math.round(subtotal * (rate / 100)));
  const fee = delivery ? Math.max(0, Math.round(Number(store.delivery_fee) || 0)) : 0;
  const tax = saleTax(items, store, (id) => (validTaxCode(products.get(id)?.tax_code) ? products.get(id)!.tax_code : undefined));
  const total = tax.total + extra + fee;
  const w = walletOf(snapshot, customer, store);
  const limit = creditLimit(snapshot, customer.id, store);
  if (total <= 0 || w.balance + limit < total) return { ok: false, reason: `Wallet balance is ${w.balance.toLocaleString()} TZS. Top up ${(total - w.balance - limit).toLocaleString()} TZS first.` };
  const id = newOrderId();
  const order: Row = {
    id, store_id: store.id, customer_id: customer.id, customer_name: customer.full_name, items: tax.lines,
    total_amount: total, ...orderTaxFields(tax), status: "new", delivery_type: input.delivery_type, payment_status: "paid",
    wallet_paid: total, wallet_charge: total, wallet_balance_after: w.balance - total, created_at: now, updated_at: now,
    ...(delivery ? { delivery_address: address!.slice(0, 300), delivery_note: input.note?.trim().slice(0, 300) || undefined, delivery_fee: fee } : {}),
  };
  const tx = { id: `t-${id}`, store_id: store.id, customer_id: customer.id, order_id: id, type: "deduction", balance_before: w.balance, amount: total, description: `Order ${id}`, created_at: now };
  const staff = rows(snapshot, "profiles").filter((p) => p.role === "staff" && !p.disabled && (p.store_id === store.id || (p.memberships ?? []).some((m: Row) => m.store_id === store.id)));
  const notes = staff.map((p) => ({ id: `n-${id}-${p.id}`, store_id: store.id, user_id: p.id, kind: "order", title: "New order", body: `${customer.full_name} · ${items.length} item${items.length === 1 ? "" : "s"} · ${total.toLocaleString()} TZS · ${delivery ? "Delivery" : "Pickup"}`, created_at: now, read: false }));
  return {
    ok: true, order,
    snapshot: { ...snapshot, orders: [order, ...rows(snapshot, "orders")], transactions: [tx, ...rows(snapshot, "transactions")], notifications: [...notes, ...rows(snapshot, "notifications")], profiles: withWalletDisplay(snapshot, w, customer, w.balance - total, now) },
  };
}

/** Customer accepts a custom-dish quote: the quoted price leaves the wallet once (transaction id fixed by the request). */
export function confirmCustomQuote(snapshot: Snapshot, requestId: string, customerId: string, now = Date.now()): { ok: true; snapshot: Snapshot } | { ok: false; reason: string } {
  const req = rows(snapshot, "customDishRequests").find((r) => r.id === requestId && r.customer_id === customerId);
  if (!req) return { ok: false, reason: "Request not found" };
  if (req.status !== "accepted") return { ok: false, reason: "This quote is no longer open" };
  const price = Math.round(Number(req.staff_price ?? req.suggested_price ?? 0));
  if (!(price > 0)) return { ok: false, reason: "No price was quoted" };
  const store = rows(snapshot, "stores").find((s) => s.id === req.store_id);
  const customer = rows(snapshot, "profiles").find((p) => p.id === customerId && p.role === "customer");
  if (!store || !customer) return { ok: false, reason: "Request not found" };
  const w = walletOf(snapshot, customer, store);
  if (w.balance < price) return { ok: false, reason: `Insufficient balance — top up TZS ${(price - w.balance).toLocaleString()} first` };
  const tx = { id: `tc-${requestId}`, store_id: req.store_id, customer_id: customerId, type: "deduction", balance_before: w.balance, amount: price, description: `Custom dish: ${req.dish_name}`, created_at: now };
  const staff = rows(snapshot, "profiles").filter((p) => p.role === "staff" && p.store_id === req.store_id);
  const notes = [
    { id: `n-cq-${requestId}`, store_id: req.store_id, user_id: customerId, kind: "order", title: "Budget confirmed ✅", body: `TZS ${price.toLocaleString()} held for "${req.dish_name}". The kitchen will start once stock is assigned.`, created_at: now, read: false },
    ...staff.map((p) => ({ id: `n-cq-${requestId}-${p.id}`, store_id: req.store_id, user_id: p.id, kind: "order", title: "Menu request paid", body: `${req.customer_name} confirmed TZS ${price.toLocaleString()} for "${req.dish_name}". Assign raw materials in Inventory → Menu Requests.`, created_at: now, read: false })),
  ];
  return {
    ok: true,
    snapshot: {
      ...snapshot,
      customDishRequests: rows(snapshot, "customDishRequests").map((r) => (r.id === requestId ? { ...r, status: "confirmed", paid_amount: price, confirmed_at: now, updated_at: now } : r)),
      transactions: [tx, ...rows(snapshot, "transactions")],
      notifications: [...notes, ...rows(snapshot, "notifications")],
      profiles: withWalletDisplay(snapshot, w, customer, w.balance - price, now),
    },
  };
}

/** A verified mobile-money (AzamPay/Selcom) top-up reaches the wallet once (id sel-<payment>), and the store's bank. */
export function creditMobileTopup(snapshot: Snapshot, p: { order_id: string; store_id: string; customer_id: string; amount: number; network: string }, now = Date.now()): { snapshot: Snapshot; credited: boolean } {
  const id = `sel-${p.order_id}`;
  if (rows(snapshot, "transactions").some((t) => t.id === id || t.reference === p.order_id)) return { snapshot, credited: false };
  const amount = Math.round(p.amount);
  const store = rows(snapshot, "stores").find((s) => s.id === p.store_id);
  const customer = rows(snapshot, "profiles").find((x) => x.id === p.customer_id && x.role === "customer");
  if (!store || !customer || !Number.isSafeInteger(amount) || amount <= 0) return { snapshot, credited: false };
  const w = walletOf(snapshot, customer, store);
  const tx = { id, store_id: p.store_id, customer_id: p.customer_id, type: "topup", amount, balance_before: w.balance, description: `Mobile money top-up (${p.network})`, tender: "mobile", reference: p.order_id, created_at: now };
  const treasuries = { ...((snapshot.treasuries as Record<string, Treasury>) ?? {}) };
  treasuries[p.store_id] = applyDelta(treasuries[p.store_id], accountForReceipt("mobile", p.network), amount);
  return {
    credited: true,
    snapshot: {
      ...snapshot, treasuries,
      transactions: [tx, ...rows(snapshot, "transactions")],
      notifications: [{ id: `n-${id}`, store_id: p.store_id, user_id: p.customer_id, kind: "topup", title: "Wallet topped up", body: `TZS ${amount.toLocaleString()} added from ${p.network}.`, created_at: now, read: false }, ...rows(snapshot, "notifications")],
      profiles: withWalletDisplay(snapshot, w, customer, w.balance + amount, now),
    },
  };
}
