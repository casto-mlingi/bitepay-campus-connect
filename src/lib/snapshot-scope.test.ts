import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { clientView } from "./snapshot-scope";
import { sha256Hex, hashSecret, secretMatches, redactProfileSecrets, mergeIncomingSecrets, isHashedSecret } from "./secret-hash";
import { scopedSnapshotUpdate } from "./snapshot-safety";

const snap = () => ({
  stores: [
    { id: "a1", owner_user_id: "ownA", name: "A main" },
    { id: "a2", owner_user_id: "ownA", name: "A branch" },
    { id: "b1", owner_user_id: "ownB", name: "B shop" },
  ],
  profiles: [
    { id: "ownA", role: "staff", staff_role: "owner", store_id: "a1", memberships: [{ store_id: "a1", staff_role: "owner" }, { store_id: "a2", staff_role: "owner" }], password: "secretA", staff_pin: "1234" },
    { id: "cashA2", role: "staff", staff_role: "cashier", store_id: "a2", password: "pw", staff_pin: "9999" },
    { id: "ownB", role: "staff", staff_role: "owner", store_id: "b1", password: "secretB", staff_pin: "4321" },
    { id: "custA", role: "customer", store_id: "a1", wallets: { ownA: 500 }, password: "c1", wallet_pin: "0000" },
    { id: "custB", role: "customer", store_id: "b1", wallets: { ownB: 100 }, password: "c2" },
  ],
  products: [{ id: "pa", store_id: "a1" }, { id: "pa2", store_id: "a2" }, { id: "pb", store_id: "b1" }],
  orders: [{ id: "o1", store_id: "a1", customer_id: "custA" }, { id: "o2", store_id: "a1", customer_id: "other" }, { id: "o3", store_id: "b1", customer_id: "custB" }],
  transactions: [{ id: "t1", store_id: "a2", customer_id: "custA" }, { id: "t2", store_id: "b1", customer_id: "custB" }],
  expenses: [{ id: "e1", store_id: "a1" }, { id: "e2", store_id: "b1" }],
  treasuries: { a1: { cash: 1 }, b1: { cash: 2 } },
  adminAuditLog: [{ id: "l1" }],
  commercialConfig: [{ id: "cfg" }],
  activeShiftId: null,
});
const ids = (rows: unknown) => (rows as { id: string }[]).map((r) => r.id).sort();
const leaksPlainSecret = (s: unknown) => /"(password|staff_pin|wallet_pin|default_password)":"(?!h1:)/.test(JSON.stringify(s));

test("sha256 matches node crypto, including unicode and long input", () => {
  for (const t of ["", "abc", "Habari ya asubuhi — ✓", "x".repeat(1000)]) assert.equal(sha256Hex(t), createHash("sha256").update(t).digest("hex"));
});

test("hashed and legacy plain secrets both verify; wrong values never do", () => {
  const h = hashSecret("u1", "staff_pin", "1234");
  assert.ok(secretMatches(h, "1234", "u1", "staff_pin"));
  assert.ok(!secretMatches(h, "1235", "u1", "staff_pin"));
  assert.ok(!secretMatches(h, "1234", "u2", "staff_pin"), "salt is bound to the profile");
  assert.ok(!secretMatches(h, "1234", "u1", "wallet_pin"), "salt is bound to the field");
  assert.ok(secretMatches("1234", "1234", "u1", "staff_pin"));
  assert.ok(!secretMatches(undefined, "", "u1", "staff_pin"));
  assert.ok(!secretMatches("", "", "u1", "staff_pin"));
});

test("staff download only their owner group, with no plain passwords or PINs", () => {
  const v = clientView(snap(), { role: "staff", uid: "cashA2", storeIds: new Set(["a2"]) });
  assert.deepEqual(ids(v.stores), ["a1", "a2"]);
  assert.deepEqual(ids(v.products), ["pa", "pa2"]);
  assert.deepEqual(ids(v.orders), ["o1", "o2"]);
  assert.deepEqual(ids(v.transactions), ["t1"], "group wallets keep sibling-branch transactions");
  assert.deepEqual(ids(v.profiles), ["cashA2", "custA", "ownA"]);
  assert.deepEqual(Object.keys(v.treasuries as object), ["a1"]);
  assert.equal(v.adminAuditLog, undefined);
  assert.deepEqual(v.commercialConfig, [{ id: "cfg" }]);
  assert.ok(!leaksPlainSecret(v));
  const owner = (v.profiles as Record<string, string>[]).find((p) => p.id === "ownA")!;
  assert.ok(isHashedSecret(owner.staff_pin) && secretMatches(owner.staff_pin, "1234", "ownA", "staff_pin"), "approver PIN still verifies offline");
});

test("customers see only their own records and no staff-only business data", () => {
  const v = clientView(snap(), { role: "customer", uid: "custA", storeIds: new Set(["a1"]) });
  assert.deepEqual(ids(v.profiles), ["custA"]);
  assert.deepEqual(ids(v.orders), ["o1"]);
  assert.deepEqual(ids(v.transactions), ["t1"]);
  assert.deepEqual(ids(v.products), ["pa", "pa2"]);
  assert.equal(v.expenses, undefined);
  assert.equal(v.treasuries, undefined);
  assert.ok(!leaksPlainSecret(v));
});

test("signed-out devices get only the store directory and price catalog", () => {
  const v = clientView(snap(), null);
  assert.deepEqual(Object.keys(v).sort(), ["commercialConfig", "stores"]);
  assert.ok(!JSON.stringify(v).includes("secret"));
});

test("platform admin sees all stores but still no plain secrets", () => {
  const v = clientView(snap(), { role: "super_admin", uid: "admin" });
  assert.equal((v.profiles as unknown[]).length, 5);
  assert.ok(!leaksPlainSecret(v));
});

test("view never mutates the stored snapshot", () => {
  const s = snap();
  const before = JSON.stringify(s);
  clientView(s, { role: "staff", uid: "ownA", storeIds: new Set(["a1", "a2"]) });
  assert.equal(JSON.stringify(s), before);
});

test("uploads keep stored secrets when the device only has hash markers", () => {
  const existing = { id: "u1", password: "pw", staff_pin: "1234" };
  const fromDevice = redactProfileSecrets({ ...existing, full_name: "New name" });
  assert.deepEqual(mergeIncomingSecrets(existing, fromDevice), { ...existing, full_name: "New name" });
  assert.deepEqual(mergeIncomingSecrets(existing, { id: "u1", full_name: "x" }), { id: "u1", full_name: "x", password: "pw", staff_pin: "1234" });
  const changed = mergeIncomingSecrets(existing, { id: "u1", staff_pin: "5555" });
  assert.ok(secretMatches(changed.staff_pin, "5555", "u1", "staff_pin"), "a new PIN is stored hashed");
  assert.equal(changed.password, "pw");
});

test("a staff upload of a redacted view loses no secrets or other stores' records", () => {
  const prev = snap();
  const view = clientView(prev, { role: "staff", uid: "ownA", storeIds: new Set(["a1", "a2"]) }) as Record<string, unknown>;
  (view.products as unknown[]).push({ id: "pa3", store_id: "a1" });
  const saved = scopedSnapshotUpdate(prev, view, "ownA", new Set(["a1", "a2"]), "staff");
  assert.deepEqual(ids(saved.products), ["pa", "pa2", "pa3", "pb"]);
  const profiles = saved.profiles as Record<string, string>[];
  assert.equal(profiles.find((p) => p.id === "ownB")!.password, "secretB", "other businesses untouched");
  assert.ok(secretMatches(profiles.find((p) => p.id === "ownA")!.staff_pin, "1234", "ownA", "staff_pin"));
  assert.ok(secretMatches(profiles.find((p) => p.id === "custA")!.wallet_pin, "0000", "custA", "wallet_pin"));
});

import { overlayDelta, changedRows } from "./snapshot-scope";

test("change-only uploads find exactly the added and replaced rows", () => {
  const base = snap() as Record<string, unknown>;
  const products = base.products as Record<string, unknown>[];
  const edited = { ...products[0], price: 99 };
  const current = { ...base, products: [edited, products[1], products[2], { id: "new", store_id: "a1" }] };
  const { delta, count } = changedRows(current, base);
  assert.equal(count, 2);
  assert.deepEqual(Object.keys(delta), ["products"]);
  assert.deepEqual(ids(delta.products), ["new", "pa"]);
  assert.deepEqual(changedRows(base, base).count, 0);
});

test("a change-only upload saves the same result as a full upload", () => {
  const prev = snap() as Record<string, unknown>;
  const scope = new Set(["a1", "a2"]);
  const full = clientView(prev, { role: "staff", uid: "ownA", storeIds: scope }) as Record<string, unknown>;
  const edited = { ...(full.products as Record<string, unknown>[])[0], price: 5 };
  const fullUpload = { ...full, products: [edited, ...(full.products as unknown[]).slice(1)] };
  const viaFull = scopedSnapshotUpdate(prev, fullUpload, "ownA", scope, "staff");
  const viaDelta = scopedSnapshotUpdate(prev, overlayDelta(prev, { products: [edited] }), "ownA", scope, "staff");
  assert.deepEqual(viaDelta.products, viaFull.products);
  assert.deepEqual(ids(viaDelta.profiles), ids(prev.profiles));
  assert.equal((viaDelta.profiles as Record<string, string>[]).find((p) => p.id === "ownB")!.password, "secretB");
});

test("change-only uploads cannot touch another business", () => {
  const prev = snap() as Record<string, unknown>;
  const saved = scopedSnapshotUpdate(prev, overlayDelta(prev, { products: [{ id: "pb", store_id: "b1", price: 0 }], treasuries: { b1: { cash: 999 } } }), "ownA", new Set(["a1", "a2"]), "staff");
  assert.deepEqual((saved.products as Record<string, unknown>[]).find((p) => p.id === "pb"), { id: "pb", store_id: "b1" });
  assert.deepEqual((saved.treasuries as Record<string, unknown>).b1, { cash: 2 });
});

import { chunkDelta, limitToView } from "./snapshot-scope";

test("large change sets split into ordered pieces that rebuild the same set", () => {
  const delta = {
    orders: Array.from({ length: 300 }, (_, i) => ({ id: "o" + i, store_id: "a1", note: "x".repeat(100) })),
    products: Array.from({ length: 200 }, (_, i) => ({ id: "p" + i, store_id: "a1", name: "y".repeat(100) })),
    stores: [{ id: "a1" }],
    treasuries: { a1: { cash: 5 } },
  };
  const chunks = chunkDelta(delta, 5_000);
  assert.ok(chunks.length > 5);
  for (const c of chunks) assert.ok(JSON.stringify(c).length <= 5_200, "each piece stays near the limit");
  assert.deepEqual(Object.keys(chunks[0])[0], "stores", "stores go first");
  const firstOrders = chunks.findIndex((c) => c.orders);
  const lastProducts = chunks.map((c) => !!c.products).lastIndexOf(true);
  assert.ok(lastProducts <= firstOrders, "items are sent before the sales that use them");
  assert.deepEqual(chunks.at(-1)!.treasuries, { a1: { cash: 5 } });
  const rebuilt = (f: string) => chunks.flatMap((c) => (c[f] as unknown[] | undefined) ?? []);
  assert.deepEqual(rebuilt("orders"), delta.orders);
  assert.deepEqual(rebuilt("products"), delta.products);
  assert.deepEqual(chunkDelta({}), []);
});

test("old other-business leftovers on a device are never re-sent; new own branches are", () => {
  const view = { stores: [{ id: "a1", owner_user_id: "ownA" }] };
  const delta = {
    stores: [{ id: "a3", owner_user_id: "ownA" }, { id: "b1", owner_user_id: "ownB" }],
    products: [{ id: "p1", store_id: "a1" }, { id: "p2", store_id: "a3" }, { id: "p3", store_id: "b1" }],
    profiles: [{ id: "u1", store_id: "b1" }, { id: "u2", store_id: "a1" }],
    commercialConfig: [{ id: "cfg" }],
    treasuries: { a1: { cash: 1 }, b1: { cash: 2 } },
  };
  const out = limitToView(delta, view);
  assert.deepEqual(ids(out.stores), ["a3"]);
  assert.deepEqual(ids(out.products), ["p1", "p2"]);
  assert.deepEqual(ids(out.profiles), ["u2"]);
  assert.deepEqual(out.commercialConfig, [{ id: "cfg" }]);
  assert.deepEqual(Object.keys(out.treasuries as object), ["a1"]);
});

const deepFreeze = <T,>(o: T): T => { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o as object)) deepFreeze(v); } return o; };
import { adminSnapshotUpdate } from "./snapshot-safety";

test("server update rules never modify the stored copy in place (safe to keep it in memory)", () => {
  const prev = deepFreeze(snap() as Record<string, unknown>);
  const scope = new Set(["a1", "a2"]);
  const view = clientView(prev, { role: "staff", uid: "ownA", storeIds: scope }) as Record<string, unknown>;
  const edited = { ...view, products: [...(view.products as unknown[]), { id: "new", store_id: "a1" }], profiles: (view.profiles as Record<string, unknown>[]).map((p) => p.id === "ownA" ? { ...p, staff_pin: "7777", full_name: "X" } : p) };
  assert.doesNotThrow(() => scopedSnapshotUpdate(prev, edited, "ownA", scope, "staff"));
  assert.doesNotThrow(() => scopedSnapshotUpdate(prev, overlayDelta(prev, { orders: [{ id: "o9", store_id: "a1" }] }), "ownA", scope, "staff"));
  assert.doesNotThrow(() => adminSnapshotUpdate(prev, { ...prev, stores: [...(prev.stores as unknown[])] }));
});
