import test from "node:test";
import assert from "node:assert/strict";
import { balances } from "./accounting";
import { createMemo, storeBooks, storeLedger, storeReceivableItems, type BranchData } from "./store-finance";

const D = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();

const order = (id: string, at: number, total: number, over: Record<string, unknown> = {}) => ({
  id, store_id: "s1", created_at: at, total_amount: total, payment_status: "paid", items: [{ product_id: "p1", name: "Milk", price: total, qty: 1 }],
  cash_paid: total, cash_delta: total, cost_amount: Math.round(total * 0.6), ...over,
});
const customer = (id: string, wallet: number) => ({ id, role: "customer", full_name: id, phone: "0700", wallet_balance: wallet });

const branch = (over: Partial<BranchData> = {}): BranchData => ({
  store: { id: "s1", business_type: "supermarket", credit_terms_days: 7 } as never, orgId: "o1",
  orders: [order("a", D(2026, 12, 19), 11800, { vat_amount: 1800 }), order("b", D(2026, 12, 20), 5000)] as never,
  purchases: [], expenses: [{ id: "e1", store_id: "s1", date: D(2026, 12, 20), category: "Transport", amount: 1000, payment_method: "cash", description: "" }] as never,
  products: [], rawMaterials: [], batches: [], cookedCommodityBatches: [], cookedCommodityUsages: [], vendorPayments: [], fundTransfers: [], transactions: [], shifts: [],
  cash: 12_000, bank: 3_000, customers: [customer("c1", 5000), customer("c2", -2000)] as never, receivableOrders: [], openBills: [], payLater: [], ...over,
});

test("a store's books: revenue without VAT, cost of sales, costs, wallets, and a ledger that ties to them", () => {
  const d = branch(), b = storeBooks(d);
  assert.equal(b.retail, true);
  assert.equal(b.grossRevenue, 11800 - 1800 + 5000);
  assert.equal(b.cogs, Math.round(11800 * 0.6) + Math.round(5000 * 0.6));
  assert.equal(b.opex, 1000);
  assert.equal(b.netProfit, b.grossRevenue - b.cogs - 1000);
  assert.equal(b.walletLiabilities, 5000);
  assert.equal(b.walletReceivables, 2000);
  const bal = balances(storeLedger(d, b));
  assert.equal(-(bal["4000"] ?? 0), b.grossRevenue);
  assert.equal(bal["5000"], b.cogs);
  assert.equal(bal["6000"], b.opex);
  assert.equal(bal["1000"], 12_000);
  assert.equal(bal["1010"], 3_000);
  assert.equal(-(bal["2000"] ?? 0), 5000);
});

test("customer wallet debt is counted for the first store of a group only", () => {
  const d = branch({ payLater: [{ id: "r", customer_id: "c2", store_id: "s1", status: "approved", amount: 5000, due_at: D(2026, 12, 1) }] as never });
  const first = storeReceivableItems(d, true), second = storeReceivableItems(d, false);
  assert.equal(first.reduce((s, i) => s + i.amount, 0), 2000);
  assert.ok(first.some((i) => i.daysLate > 0), "past its due date");
  assert.equal(second.length, 0);
});

test("createMemo hands back the same result until an input changes", () => {
  const memo = createMemo();
  let runs = 0;
  const a = [1], b = [1];
  const x1 = memo("k", [a], () => { runs++; return { v: 1 }; });
  const x2 = memo("k", [a], () => { runs++; return { v: 2 }; });
  assert.equal(x1, x2); assert.equal(runs, 1);
  const x3 = memo("k", [b], () => { runs++; return { v: 3 }; });
  assert.notEqual(x3, x1); assert.equal(runs, 2);
  assert.equal(memo("other", [a], () => ({ v: 9 })).v, 9);
});
