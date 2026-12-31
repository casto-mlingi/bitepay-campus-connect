import { test } from "node:test";
import assert from "node:assert/strict";
import { placeOnlineOrder, settleLipaPayment } from "./online-order";

const near = { lat: -6.8 + 5 * 0.008993, lng: 39.28 }; // 5 km away
function snap(over: Record<string, unknown> = {}) {
  return {
    stores: [{ id: "s1", name: "Asante", business_type: "supermarket", subscription: { plan: "pro" }, modules: { delivery: true }, store_lat: -6.8, store_lng: 39.28, delivery_free_km: 3, delivery_per_km: 1000, pod_limit: 50000, loyalty_percentage: 2, lipa_numbers: [{ id: "l", provider: "mpesa", number: "123456", account_name: "ASANTE", active: true }], ...(over.store as object) }],
    products: [
      { id: "milk", store_id: "s1", name: "Milk 1L", price: 3000, opening_stock: 10, cost_price: 2000 },
      { id: "bread", store_id: "s1", name: "Bread", price: 2500, opening_stock: 0 },
    ],
    purchases: [{ id: "b1", store_id: "s1", product_id: "bread", qty: 2, total_cost: 3000 }],
    orders: [],
    transactions: [{ id: "top", store_id: "s1", customer_id: "c1", type: "topup", amount: 20000, description: "", created_at: 1 }],
    profiles: [
      { id: "c1", role: "customer", full_name: "Neema", phone: "0754000111", store_id: "s1", wallets: {}, wallet_anchors: { s1: { balance: 0, transaction_ids: [] } } },
      { id: "k1", role: "staff", staff_role: "cashier", store_id: "s1", full_name: "Cashier" },
    ],
    notifications: [],
    treasuries: { s1: { cash: 0, bank: 100 } },
  } as Record<string, unknown>;
}
const base = { store_id: "s1", delivery_type: "delivery" as const, point: near, address: "Mbezi, near the church", payment: "wallet" as const };

test("server prices the basket from store records and charges distance", () => {
  const r = placeOnlineOrder(snap(), { ...base, items: [{ product_id: "milk", qty: 2 }, { product_id: "milk", qty: 1 }] }, "c1");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.order.items, [{ product_id: "milk", name: "Milk 1L", price: 3000, qty: 3 }]);
  assert.equal(r.order.delivery_fee, 2000, "5 km with 3 free = 2 km × 1000");
  assert.equal(r.order.total_amount, 11000);
  assert.equal(r.order.payment_status, "paid");
  assert.equal(r.order.loyalty_earned, 180, "2% of goods (9,000), not of the delivery fee");
  const tx = (r.snapshot.transactions as { id: string; amount: number; type: string }[]).filter((t) => t.id.endsWith(r.order.id));
  assert.deepEqual(tx.map((t) => [t.type, t.amount]), [["deduction", 11000], ["topup", 180]]);
  const me = (r.snapshot.profiles as { id: string; wallets: Record<string, number> }[]).find((p) => p.id === "c1")!;
  assert.equal(me.wallets.s1, 20000 - 11000 + 180);
  assert.equal((r.snapshot.notifications as unknown[]).length, 1, "the cashier is told");
  assert.equal(r.order.cost_amount, 6000);
});

test("refuses short stock, low wallet, guests on wallet/POD and over-limit POD", () => {
  const short = placeOnlineOrder(snap(), { ...base, items: [{ product_id: "bread", qty: 3 }] }, "c1");
  assert.equal(short.ok, false);
  assert.match((short as { reason: string }).reason, /Bread \(only 2 left\)/);
  const poor = placeOnlineOrder(snap(), { ...base, items: [{ product_id: "milk", qty: 7 }] }, "c1");
  assert.match((poor as { reason: string }).reason, /Top up/);
  const guestWallet = placeOnlineOrder(snap(), { ...base, phone: "0712345678", items: [{ product_id: "milk", qty: 1 }] }, null, { name: "Guest" });
  assert.equal(guestWallet.ok, false);
  const guestPod = placeOnlineOrder(snap(), { ...base, phone: "0712345678", payment: "pod", items: [{ product_id: "milk", qty: 1 }] }, null, { name: "Guest" });
  assert.match((guestPod as { reason: string }).reason, /account to pay on delivery/);
  const big = placeOnlineOrder(snap({ store: { pod_limit: 5000 } }), { ...base, payment: "pod", items: [{ product_id: "milk", qty: 2 }] }, "c1");
  assert.match((big as { reason: string }).reason, /up to 5,000/);
  const pod = placeOnlineOrder(snap(), { ...base, payment: "pod", items: [{ product_id: "milk", qty: 2 }] }, "c1");
  assert.ok(pod.ok && pod.order.payment_status === "unpaid" && pod.order.total_amount === 8000);
});

test("store switch and distance limits are enforced on the server", () => {
  const off = placeOnlineOrder(snap({ store: { modules: {} } }), { ...base, items: [{ product_id: "milk", qty: 1 }] }, "c1");
  assert.match((off as { reason: string }).reason, /not taking online orders/);
  const far = placeOnlineOrder(snap({ store: { delivery_max_km: 4 } }), { ...base, items: [{ product_id: "milk", qty: 1 }] }, "c1");
  assert.match((far as { reason: string }).reason, /up to 4 km/);
  const nopin = placeOnlineOrder(snap(), { ...base, point: null, items: [{ product_id: "milk", qty: 1 }] }, "c1");
  assert.match((nopin as { reason: string }).reason, /location/);
});

test("guest Lipa order waits for payment; a confirmed SMS settles it once and reaches the bank", () => {
  const r = placeOnlineOrder(snap(), { ...base, payment: "lipa", phone: "0712345678", items: [{ product_id: "milk", qty: 1 }] }, null, { name: "Juma" });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.order.customer_id, "guest");
  assert.equal(r.order.customer_phone, "255712345678");
  assert.equal(r.order.payment_status, "unpaid");
  const once = settleLipaPayment(r.snapshot, r.order.id, { amount: 5000, reference: "QK12AB" });
  assert.ok(once.changed);
  const paid = (once.snapshot.orders as { id: string; payment_status: string }[]).find((o) => o.id === r.order.id)!;
  assert.equal(paid.payment_status, "paid");
  const t = (once.snapshot.treasuries as Record<string, { bank: number; mobile?: Record<string, number> }>).s1;
  assert.equal(t.mobile?.mobile_other, 5000, "Lipa Namba money lands in Other mobile money");
  assert.equal(t.bank, 100, "the bank account is left alone");
  const twice = settleLipaPayment(once.snapshot, r.order.id, { amount: 5000, reference: "QK12AB" });
  assert.equal(twice.changed, false, "never credited twice");
});

test("input rows are never modified (server memory cache)", () => {
  const s = snap();
  const frozen = JSON.stringify(s);
  placeOnlineOrder(s, { ...base, items: [{ product_id: "milk", qty: 1 }] }, "c1");
  assert.equal(JSON.stringify(s), frozen);
});

test("unpaid Lipa orders expire after 30 minutes and give the stock back", async () => {
  const { expireUnpaidLipa } = await import("./online-order");
  const { stockFor } = await import("./online-order");
  const r = placeOnlineOrder(snap(), { ...base, payment: "lipa", items: [{ product_id: "bread", qty: 2 }] }, "c1", undefined, 1_000);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(stockFor(r.snapshot, "s1", new Set(["bread"])).get("bread"), 0, "held while waiting for payment");
  assert.deepEqual(expireUnpaidLipa(r.snapshot, 1_000 + 29 * 60_000).expired, []);
  const x = expireUnpaidLipa(r.snapshot, 1_000 + 31 * 60_000);
  assert.deepEqual(x.expired, [r.order.id]);
  assert.equal(stockFor(x.snapshot, "s1", new Set(["bread"])).get("bread"), 2);
  assert.deepEqual(expireUnpaidLipa(x.snapshot, 1_000 + 60 * 60_000).expired, [], "only once");
});

test("VAT added at the till applies online too; loyalty is on the goods before VAT", () => {
  const s = snap({ store: { vrn_number: "40-1", tax: { mode: "exclusive" } } });
  const r = placeOnlineOrder(s, { ...base, items: [{ product_id: "milk", qty: 1 }] }, "c1");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.order.vat_mode, "exclusive");
  assert.equal(r.order.vat_amount, 540, "18% of 3,000");
  assert.equal(r.order.total_amount, 3000 + 540 + 2000);
  assert.equal(r.order.items[0].tax_code, "A");
  assert.equal(r.order.loyalty_earned, 60, "2% of 3,000");
});
