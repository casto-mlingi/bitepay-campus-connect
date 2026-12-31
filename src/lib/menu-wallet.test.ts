import test from "node:test";
import assert from "node:assert/strict";
import { placeMenuOrder, confirmCustomQuote, creditMobileTopup } from "./online-order";

const base = () => ({
  stores: [{ id: "cafe", name: "Cafe", business_type: "canteen", service_rate: 10, delivery_fee: 1000 }],
  products: [{ id: "p1", store_id: "cafe", name: "Chips", price: 2000 }],
  profiles: [
    { id: "c", role: "customer", full_name: "Asha", store_id: "cafe", wallets: { cafe: 5000 }, wallet_balance: 5000 },
    { id: "s", role: "staff", store_id: "cafe" },
  ],
  transactions: [] as Record<string, unknown>[],
  orders: [] as Record<string, unknown>[],
  notifications: [] as Record<string, unknown>[],
  payLaterRequests: [] as Record<string, unknown>[],
  customDishRequests: [{ id: "cd1", store_id: "cafe", customer_id: "c", customer_name: "Asha", dish_name: "Pilau", status: "accepted", staff_price: 3000 }],
  treasuries: {},
});

test("menu checkout: refuses more than wallet plus approved credit, accepts with credit", () => {
  const snap = base();
  const r = placeMenuOrder(snap as never, { store_id: "cafe", items: [{ product_id: "p1", qty: 2 }], delivery_type: "delivery", address: "Block A" }, "c", 1000);
  assert.equal(r.ok, false);
  snap.payLaterRequests.push({ id: "pl", store_id: "cafe", customer_id: "c", amount: 1000, status: "approved" });
  const ok = placeMenuOrder(snap as never, { store_id: "cafe", items: [{ product_id: "p1", qty: 2 }], delivery_type: "delivery", address: "Block A" }, "c", 1000);
  assert.ok(ok.ok);
  if (!ok.ok) return;
  assert.equal(ok.order.total_amount, 5400);
  const tx = (ok.snapshot.transactions as Record<string, unknown>[])[0];
  assert.equal(tx.type, "deduction");
  assert.equal(tx.amount, 5400);
  const me = (ok.snapshot.profiles as Record<string, unknown>[]).find((p) => p.id === "c") as { wallets: Record<string, number> };
  assert.equal(me.wallets.cafe, -400);
});

test("menu checkout ignores phone prices and unknown dishes", () => {
  const r = placeMenuOrder(base() as never, { store_id: "cafe", items: [{ product_id: "nope", qty: 1 }], delivery_type: "pickup" }, "c");
  assert.equal(r.ok, false);
  const p = placeMenuOrder(base() as never, { store_id: "cafe", items: [{ product_id: "p1", qty: 1 }], delivery_type: "pickup" }, "c");
  assert.ok(p.ok);
  if (p.ok) assert.equal(p.order.total_amount, 2200);
});

test("custom dish quote is charged once, by the server", () => {
  const r = confirmCustomQuote(base() as never, "cd1", "c", 5);
  assert.ok(r.ok);
  if (!r.ok) return;
  const again = confirmCustomQuote(r.snapshot, "cd1", "c", 6);
  assert.equal(again.ok, false);
  const me = (r.snapshot.profiles as Record<string, unknown>[]).find((p) => p.id === "c") as { wallets: Record<string, number> };
  assert.equal(me.wallets.cafe, 2000);
  assert.equal(confirmCustomQuote(base() as never, "cd1", "someone-else").ok, false);
});

test("mobile money top-up is credited once to the network it came from", () => {
  const r = creditMobileTopup(base() as never, { order_id: "AZ1", store_id: "cafe", customer_id: "c", amount: 3000, network: "Airtel" }, 9);
  assert.equal(r.credited, true);
  const again = creditMobileTopup(r.snapshot, { order_id: "AZ1", store_id: "cafe", customer_id: "c", amount: 3000, network: "Airtel" }, 10);
  assert.equal(again.credited, false);
  const t = (r.snapshot.treasuries as Record<string, { bank?: number; mobile?: Record<string, number> }>).cafe;
  assert.equal(t.mobile?.airtel, 3000);
  assert.equal(t.bank ?? 0, 0);
  const me = (r.snapshot.profiles as Record<string, unknown>[]).find((p) => p.id === "c") as { wallets: Record<string, number> };
  assert.equal(me.wallets.cafe, 8000);
});
