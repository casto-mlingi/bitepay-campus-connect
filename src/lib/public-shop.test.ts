import { test } from "node:test";
import assert from "node:assert/strict";
import { shopCode, shopPath, codeFromSlug, findShopStore, publicProducts, publicStoreInfo, guestOrderBlock, guestOrderView } from "./public-shop";

const sub = { plan: "pro", status: "active", expires_at: Date.now() + 1e9 };
function snap() {
  return {
    stores: [
      { id: "store-7f3a9c", name: "Asante Supermarket", business_type: "supermarket", subscription: sub, modules: { delivery: true }, lipa_numbers: [{ id: "l", provider: "mpesa", number: "123", account_name: "ASANTE", active: true }], loyalty_percentage: 2 },
      { id: "store-off111", name: "Closed Shop", business_type: "supermarket", subscription: sub },
    ],
    products: [
      { id: "milk", store_id: "store-7f3a9c", name: "Milk 1L", price: 3000, category: "DAIRY", opening_stock: 5, cost_price: 2000, barcode: "6201" },
      { id: "bread", store_id: "store-7f3a9c", name: "Bread", price: 2500, category: "BAKERY", opening_stock: 0 },
      { id: "old", store_id: "store-7f3a9c", name: "Old item", price: 100, archived_at: 1 },
    ],
    purchases: [], orders: [] as Record<string, unknown>[],
  } as Record<string, unknown>;
}

test("link: readable name, store found by the code at the end even after a rename", () => {
  assert.equal(shopCode("store-7f3a9c"), "7f3a9c");
  assert.equal(shopPath({ id: "store-7f3a9c", name: "Asante Supermarket" }), "/s/asante-supermarket-7f3a9c");
  assert.equal(codeFromSlug("old-name-7f3a9c"), "7f3a9c");
  assert.equal(findShopStore(snap(), "renamed-shop-7f3a9c")?.id, "store-7f3a9c");
  assert.equal(findShopStore(snap(), "closed-shop-off111"), null, "online orders off = link inactive");
  assert.equal(findShopStore(snap(), "nothing"), null);
});

test("products: search, in-stock first, no costs or quantities exposed", () => {
  const s = snap();
  const store = findShopStore(s, "x-7f3a9c")!;
  const all = publicProducts(s, store, "", "All", 0, 40);
  assert.deepEqual(all.items.map((p) => [p.id, p.in_stock]), [["milk", true], ["bread", false]]);
  assert.equal(all.total, 2, "archived items hidden");
  assert.equal("cost_price" in all.items[0], false);
  assert.equal("opening_stock" in all.items[0], false);
  assert.deepEqual(publicProducts(s, store, "6201", "All", 0, 40).items.map((p) => p.id), ["milk"], "barcode search");
  assert.deepEqual(publicProducts(s, store, "", "BAKERY", 0, 40).items.map((p) => p.id), ["bread"]);
  const info = publicStoreInfo(store, s);
  assert.deepEqual(info.categories.map((c) => c.name).sort(), ["BAKERY", "DAIRY"]);
  assert.equal(JSON.stringify(info).includes("cost"), false);
});

test("a phone may hold only two unpaid guest orders", () => {
  const s = snap();
  assert.equal(guestOrderBlock(s, "0754 000 111"), null);
  assert.match(String(guestOrderBlock(s, "123")), /valid phone/);
  const open = { customer_id: "guest", customer_phone: "255754000111", payment_status: "unpaid", status: "new" };
  (s.orders as Record<string, unknown>[]).push({ ...open, id: "a" }, { ...open, id: "b" });
  assert.match(String(guestOrderBlock(s, "0754000111")), /waiting for payment/);
  assert.equal(guestOrderBlock(s, "0711000222"), null, "other phones unaffected");
});

test("tracking view shows only the guest's own order details", () => {
  const s = snap();
  const store = (s.stores as Record<string, unknown>[])[0];
  const v = guestOrderView({ id: "o", receipt_no: "W-1", status: "new", items: [{ name: "Milk", qty: 1, price: 3000, product_id: "milk" }], total_amount: 3000, customer_phone: "255754000111", cost_amount: 2000, payment_status: "unpaid", payment_method: "lipa" }, store);
  assert.equal("customer_phone" in v, false);
  assert.equal("cost_amount" in v, false);
  assert.equal(v.lipa[0].number, "123");
});
