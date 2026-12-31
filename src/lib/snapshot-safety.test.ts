import { defaultCommercial, buildQuote, makeBilling } from "./commercial";
import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { adminSnapshotUpdate, assertPreservesRecords, isLocalSyncHost, scopedSnapshotUpdate } from "./snapshot-safety";

describe("customer data preservation", () => {
  it("owners cannot change price catalogs or billing records through sync, the admin can", () => {
    const cfg = defaultCommercial(); cfg.updated_at = 1;
    const q = buildQuote(cfg, { region: "international", country: "KE", lines: [{ item_id: "growth", qty: 1 }] }); assert.ok(q.ok);
    const made = makeBilling(cfg, { id: "b1", number: "INV-1", org_id: "p", customer_name: "Hotel", reference: "PAY1", method: "bank", now: 1, quote: q.quote }); assert.ok(made.ok);
    const base = { stores: [{ id: "a", owner_user_id: "p" }], profiles: [{ id: "p", role: "staff", staff_role: "owner", store_id: "a" }], commercialConfig: [cfg], billingRecords: [made.record] };
    const hacked = { commercialConfig: [{ ...cfg, updated_at: 9, rates: { TZS: 1 } }], billingRecords: [{ ...made.record, total: 0 }, { ...made.record, id: "b2", reference: "PAY2" }] };
    const next = scopedSnapshotUpdate(base, hacked, "p", new Set(["a"]));
    assert.deepEqual(next.commercialConfig, base.commercialConfig); assert.deepEqual(next.billingRecords, base.billingRecords);
    const admin = adminSnapshotUpdate(base, hacked);
    assert.equal((admin.commercialConfig as typeof hacked.commercialConfig)[0]?.updated_at, 9); assert.equal((admin.billingRecords as unknown[]).length, 2);
    assert.equal((admin.billingRecords as typeof base.billingRecords)[0]?.total, 39);
  });
  it("owner cannot self-upgrade a subscription through sync", () => {
    const base = { stores: [{ id: "a", owner_user_id: "p", subscription: { plan: "starter", expires_at: 9999999999999, status: "active" } }], profiles: [{ id: "p", role: "staff", staff_role: "owner", store_id: "a" }] };
    const next = scopedSnapshotUpdate(base, { stores: [{ ...base.stores[0], subscription: { ...base.stores[0].subscription, plan: "enterprise" } }] }, "p", new Set(["a"]));
    assert.deepEqual((next.stores as typeof base.stores)[0].subscription, base.stores[0].subscription);
  });
  it("server enforces Starter one-store cap even when new branch requests Enterprise", () => {
    const base = { stores: [{ id: "a", created_at: 1, owner_user_id: "p", subscription: { plan: "starter", expires_at: 9999999999999, status: "active" } }], profiles: [{ id: "p", role: "staff", staff_role: "owner", store_id: "a" }] };
    assert.throws(() => scopedSnapshotUpdate(base, { stores: [{ id: "b", created_at: 2, owner_user_id: "p", subscription: { plan: "enterprise" } }] }, "p", new Set(["a"])), /1 store/);
  });
  it("Growth branch inherits verified billing and membership without touching old balances", () => {
    const base = { stores: [{ id: "a", created_at: 1, owner_user_id: "p", subscription: { plan: "growth", expires_at: 9999999999999, status: "active" } }], profiles: [{ id: "p", role: "staff", staff_role: "owner", store_id: "a", memberships: [{ store_id: "a", staff_role: "owner" }] }], treasuries: { a: { cash: 5000 } } };
    const next = scopedSnapshotUpdate(base, { stores: [{ id: "b", created_at: 2, owner_user_id: "p", subscription: { plan: "enterprise" } }], profiles: [{ ...base.profiles[0], store_id: "b" }], treasuries: { b: { cash: 2000 } } }, "p", new Set(["a"]));
    assert.deepEqual((next.stores as typeof base.stores)[1].subscription, base.stores[0].subscription);
    assert.equal((next.profiles as typeof base.profiles)[0].memberships.length, 2);
    assert.deepEqual((next.treasuries as typeof base.treasuries).a, { cash: 5000 });
  });
  it("opening stock cannot be inflated by later sync", () => {
    const base = { products: [{ id: "p", store_id: "a", opening_stock: 5 }] };
    const next = scopedSnapshotUpdate(base, { products: [{ ...base.products[0], opening_stock: 100 }] }, "owner", new Set(["a"]));
    assert.equal((next.products as typeof base.products)[0].opening_stock, 5);
  });
  it("cashier cannot change loyalty, manager can set zero", () => {
    const base = { stores: [{ id: "a", loyalty_percentage: 1 }], profiles: [{ id: "p", staff_role: "cashier", store_id: "a" }] };
    assert.throws(() => scopedSnapshotUpdate(base, { stores: [{ id: "a", loyalty_percentage: 0 }] }, "p", new Set(["a"])));
    const manager = { ...base, profiles: [{ ...base.profiles[0], staff_role: "supervisor" }] };
    assert.equal((scopedSnapshotUpdate(manager, { stores: [{ id: "a", loyalty_percentage: 0 }] }, "p", new Set(["a"])).stores as typeof base.stores)[0].loyalty_percentage, 0);
  });
  it("witnessed handover count cannot be overwritten by sync", () => {
    const before = { shifts: [{ id: "s", store_id: "a", closed_at: 100, witness_id: "w", counted_cash: 50000 }] };
    assert.deepEqual(scopedSnapshotUpdate(before, { shifts: [{ ...before.shifts[0], counted_cash: 60000 }] }, "p", new Set(["a"])), before);
  });
  it("a shift closed by the server (no witness) is frozen too, and a client cannot invent that close", () => {
    const before = { shifts: [{ id: "s", store_id: "a", closed_at: 100, verified_close: true, expected_cash: 50000 }, { id: "open", store_id: "a", opened_at: 1 }] };
    assert.deepEqual(scopedSnapshotUpdate(before, { shifts: [{ ...before.shifts[0], expected_cash: 1, counted_cash: 1 }] }, "p", new Set(["a"])), before);
    assert.throws(() => scopedSnapshotUpdate(before, { shifts: [{ id: "open", store_id: "a", opened_at: 1, closed_at: 5, verified_close: true }] }, "p", new Set(["a"])));
  });
  it("only the owner or manager can upload a customer debt limit", () => {
    const base = { stores: [{ id: "a", customer_debt_limit: 0 }], profiles: [{ id: "p", role: "staff", staff_role: "cashier", store_id: "a" }] };
    const incoming = { stores: [{ id: "a", customer_debt_limit: 20000 }] };
    assert.throws(() => scopedSnapshotUpdate(base, incoming, "p", new Set(["a"])));
    const manager = { ...base, profiles: [{ ...base.profiles[0], staff_role: "supervisor" }] };
    assert.equal((scopedSnapshotUpdate(manager, incoming, "p", new Set(["a"])).stores as typeof incoming.stores)[0]?.customer_debt_limit, 20000);
  });
  it("blocks localhost test hosts", () => {
    assert.equal(isLocalSyncHost("localhost:8080"), true);
    assert.equal(isLocalSyncHost("127.0.0.1:8080"), true);
    assert.equal(isLocalSyncHost("bitepay.kgsons.co.tz"), false);
  });
  it("rejects replacement that deletes existing customer records", () => {
    assert.throws(() => assertPreservesRecords({ profiles: [{ id: "real-customer" }] }, { profiles: [{ id: "test-customer" }] }));
  });
  it("retains another store's data and missing rows", () => {
    const before = { orders: [{ id: "sale-a", store_id: "a", total: 500 }, { id: "sale-b", store_id: "b", total: 1000 }] };
    const after = scopedSnapshotUpdate(before, { orders: [{ id: "sale-b", store_id: "b", total: 0 }, { id: "sale-new", store_id: "a", total: 200 }] }, "owner-a", new Set(["a"]));
    assert.deepEqual(after.orders, [...before.orders, { id: "sale-new", store_id: "a", total: 200 }]);
  });
  it("preserves treasury balances when an incoming snapshot omits them", () => {
    assert.throws(() => assertPreservesRecords({ treasuries: { a: { cash: 12000 } } }, { treasuries: {} }));
  });
  it("customers cannot replace another wallet or treasury", () => {
    const previous = { profiles: [{ id: "other", store_id: "a", wallet_balance: 12000 }], treasuries: { a: { cash: 25000 } } };
    const updated = scopedSnapshotUpdate(previous, { profiles: [{ id: "other", store_id: "a", wallet_balance: 0 }], treasuries: { a: { cash: 0 } } }, "customer", new Set(["a"]), "customer");
    assert.deepEqual(updated, previous);
  });
  it("a snapshot cannot promote its own staff identity", () => {
    const previous = { profiles: [{ id: "cashier", role: "staff", staff_role: "cashier", store_id: "a" }] };
    const updated = scopedSnapshotUpdate(previous, { profiles: [{ id: "cashier", role: "staff", staff_role: "owner", store_id: "b" }] }, "cashier", new Set(["a"]));
    assert.equal((updated.profiles as typeof previous.profiles)[0]?.staff_role, "cashier");
    assert.equal((updated.profiles as typeof previous.profiles)[0]?.store_id, "a");
  });
});
import { it as t2 } from "node:test";
import assertMod from "node:assert/strict";
t2("admin plan and days changes are saved, but store sales and cash are not touched", () => {
  const prev = { stores: [{ id: "s1", name: "A", subscription: { plan: "trial", expires_at: 1 } }], orders: [{ id: "o1", store_id: "s1" }], treasuries: { s1: { cash: 500, bank: 0 } }, adminAuditLog: [] };
  const next = adminSnapshotUpdate(prev, { stores: [{ id: "s1", name: "Hacked", subscription: { plan: "starter", expires_at: 99 } }], orders: [], treasuries: { s1: { cash: 0, bank: 0 } }, adminAuditLog: [{ id: "a1" }] }) as any;
  assertMod.equal(next.stores[0].subscription.plan, "starter");
  assertMod.equal(next.stores[0].subscription.expires_at, 99);
  assertMod.equal(next.stores[0].name, "A");
  assertMod.equal(next.orders.length, 1);
  assertMod.equal(next.treasuries.s1.cash, 500);
  assertMod.equal(next.adminAuditLog.length, 1);
});

t2("a customer phone cannot write or edit shop orders (the server writes online orders)", () => {
  const previous = { stores: [{ id: "shop", business_type: "supermarket" }, { id: "cafe", business_type: "canteen" }], profiles: [{ id: "c", role: "customer", store_id: "shop" }], orders: [{ id: "o1", store_id: "shop", customer_id: "c", channel: "online", payment_status: "unpaid", total_amount: 5000 }] };
  const incoming = { orders: [
    { id: "o1", store_id: "shop", customer_id: "c", channel: "online", payment_status: "paid", total_amount: 5000 },
    { id: "fake", store_id: "shop", customer_id: "c", payment_status: "paid", total_amount: 1 },
    { id: "meal", store_id: "cafe", customer_id: "c", payment_status: "paid", total_amount: 3000 },
  ] };
  const next = scopedSnapshotUpdate(previous, incoming, "c", new Set(["shop"]), "customer") as { orders: { id: string; payment_status: string }[] };
  assertMod.equal(next.orders.find((o) => o.id === "o1")?.payment_status, "unpaid");
  assertMod.equal(next.orders.some((o) => o.id === "fake"), false);
  assertMod.equal(next.orders.some((o) => o.id === "meal"), false, "menu orders are placed and charged by the server");
});

t2("a customer phone cannot set its own wallet or approve its own requests", () => {
  const previous = {
    stores: [{ id: "cafe", business_type: "canteen" }],
    profiles: [{ id: "c", role: "customer", store_id: "cafe", wallet_balance: 100, wallets: { cafe: 100 } }],
    payLaterRequests: [{ id: "pl1", store_id: "cafe", customer_id: "c", amount: 5000, status: "pending" }],
    customDishRequests: [{ id: "cd1", store_id: "cafe", customer_id: "c", status: "accepted", staff_price: 8000 }],
    topUpRequests: [{ id: "tr1", store_id: "cafe", customer_id: "c", amount: 2000, status: "rejected" }],
  };
  const incoming = {
    profiles: [{ id: "c", role: "customer", store_id: "cafe", full_name: "New name", wallet_balance: 999999, wallets: { cafe: 999999 } }],
    payLaterRequests: [{ id: "pl1", store_id: "cafe", customer_id: "c", amount: 5000, status: "approved" }, { id: "pl2", store_id: "cafe", customer_id: "c", amount: 1000, status: "approved" }, { id: "pl3", store_id: "cafe", customer_id: "c", amount: 1000, status: "pending" }],
    customDishRequests: [{ id: "cd1", store_id: "cafe", customer_id: "c", status: "cancelled", staff_price: 8000 }, { id: "cd2", store_id: "cafe", customer_id: "c", status: "pending", dish_name: "Pilau" }],
    topUpRequests: [{ id: "tr1", store_id: "cafe", customer_id: "c", amount: 2000, status: "pending", assist_requested_at: 5 }],
  };
  const next = scopedSnapshotUpdate(previous, incoming, "c", new Set(["cafe"]), "customer") as Record<string, { id: string; status?: string; wallet_balance?: number; full_name?: string; wallets?: Record<string, number> }[]>;
  const me = next.profiles.find((p) => p.id === "c")!;
  assertMod.equal(me.full_name, "New name");
  assertMod.equal(me.wallet_balance, 100);
  assertMod.equal(me.wallets?.cafe, 100);
  assertMod.equal(next.payLaterRequests.find((r) => r.id === "pl1")?.status, "pending");
  assertMod.equal(next.payLaterRequests.some((r) => r.id === "pl2"), false);
  assertMod.equal(next.payLaterRequests.find((r) => r.id === "pl3")?.status, "pending");
  assertMod.equal(next.customDishRequests.find((r) => r.id === "cd1")?.status, "cancelled");
  assertMod.equal(next.customDishRequests.find((r) => r.id === "cd2")?.status, "pending");
  assertMod.equal(next.topUpRequests.find((r) => r.id === "tr1")?.status, "pending");
});
