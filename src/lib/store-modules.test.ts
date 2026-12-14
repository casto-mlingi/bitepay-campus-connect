import { test } from "node:test";
import assert from "node:assert/strict";
import { storeFeatures, moduleAvailable, rolesFor } from "./store-modules";

const sub = (plan: "starter" | "growth" | "pro") => ({ plan } as never);

test("supermarket: no kitchen by default and it cannot be switched on yet; restaurant keeps its kitchen", () => {
  const asante = { business_type: "supermarket" as const, subscription: sub("pro") };
  assert.equal(storeFeatures(asante).kitchen, false);
  assert.equal(storeFeatures({ ...asante, modules: { kitchen: true } }).kitchen, false, "owner switch cannot exceed what the setup allows");
  assert.equal(moduleAvailable("kitchen", asante).available, false);
  const resto = { business_type: "restaurant" as const, subscription: sub("starter") };
  assert.equal(storeFeatures(resto).kitchen, true);
  assert.equal(storeFeatures({ ...resto, modules: { kitchen: false } }).kitchen, false, "a bar without a kitchen can switch it off");
  assert.equal(storeFeatures({ ...resto, modules: { kitchen: false } }).recipes, false);
});

test("prepaid wallets: owner can switch off; cannot switch on beyond the package", () => {
  const pro = { business_type: "supermarket" as const, subscription: sub("pro") };
  assert.equal(storeFeatures(pro).prepaidWallet, true);
  assert.equal(storeFeatures({ ...pro, modules: { prepaidWallet: false } }).prepaidWallet, false);
  const starter = { business_type: "supermarket" as const, subscription: sub("starter"), modules: { prepaidWallet: true } };
  assert.equal(storeFeatures(starter).prepaidWallet, false);
  assert.equal(moduleAvailable("prepaidWallet", starter).available, false);
});

test("Team only offers roles the store uses", () => {
  assert.deepEqual(rolesFor({ business_type: "supermarket", subscription: sub("pro") }), ["cashier", "grn_manager", "supervisor", "owner"]);
  assert.deepEqual(rolesFor({ business_type: "restaurant", subscription: sub("pro") }), ["cashier", "waiter", "kitchen", "grn_manager", "delivery", "supervisor", "owner"]);
  assert.deepEqual(rolesFor({ business_type: "bar", subscription: sub("pro"), modules: { kitchen: false } }), ["cashier", "waiter", "grn_manager", "delivery", "supervisor", "owner"]);
});

test("online orders: shops opt in, food businesses keep them unless switched off; riders follow", () => {
  const shop = { business_type: "supermarket" as const, subscription: sub("pro") };
  assert.equal(storeFeatures(shop).onlineOrders, false);
  assert.equal(storeFeatures({ ...shop, modules: { delivery: true } }).onlineOrders, true);
  assert.deepEqual(rolesFor({ ...shop, modules: { delivery: true } }), ["cashier", "grn_manager", "delivery", "supervisor", "owner"]);
  assert.equal(storeFeatures({ business_type: "restaurant", subscription: sub("pro"), modules: { delivery: false } }).onlineOrders, false);
});
