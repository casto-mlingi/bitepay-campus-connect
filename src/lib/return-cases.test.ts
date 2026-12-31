import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  routeReturn, returnCases, openCases, heldStock, restockedMap, buildDecision, buildSettlement, returnLossEntries, recoveryMoves,
  returnsReport, recentReturns, decisionByCase, RECOVERY_PREFIX, type ReturnRecord, type ReturnDecision,
} from "./return-cases";
import { buildLedger, balances } from "./accounting";
import { retailStock, retailStockMap } from "./retail-stock";

const DAY = 86_400_000;
const T0 = new Date("2026-12-20T10:00:00").getTime();
const by = { id: "u1", name: "Grace" };

const credit = (id: string, items: object[], at = T0, extra: object = {}) =>
  ({ id, store_id: "st", receipt_no: `CN-${id}`, is_reversal: true, reversal_of: "sale1", cancel_reason: "Expired", created_at: at, cashier_name: "Asha", total_amount: -1, items, ...extra }) as never;

const orders = [
  credit("c1", [
    { product_id: "milk", name: "Milk 1L", price: 2000, qty: -3, held: true, unit_cost: 1500, return_reason: "Expired" },
    { product_id: "rice", name: "Rice 1kg", price: 3000, qty: -2, unit_cost: 2000, return_reason: "Customer changed mind" },
    { product_id: "oil", name: "Oil 1L", price: 6000, qty: -1, held: true, unit_cost: 4500, return_reason: "Damaged or faulty" },
  ]),
  { id: "sale1", store_id: "st", created_at: T0 - DAY, items: [{ product_id: "milk", name: "Milk 1L", price: 2000, qty: 5 }] } as never,
];

describe("routing", () => {
  it("sends normal reasons to the shelf and the rest to inspection", () => {
    assert.equal(routeReturn("Customer changed mind", false), "shelf");
    assert.equal(routeReturn("Wrong item", false), "shelf");
    assert.equal(routeReturn("Overcharged", false), "shelf");
    assert.equal(routeReturn("Damaged or faulty", false), "inspect");
    assert.equal(routeReturn("Expired", false), "inspect");
    assert.equal(routeReturn("Something odd", false), "inspect");
  });
  it("lets the cashier send a normal return to inspection when in doubt", () => {
    assert.equal(routeReturn("Customer changed mind", true), "inspect");
  });
});

describe("cases", () => {
  it("makes one case per held credit-note line and ignores shelf lines and sales", () => {
    const cases = returnCases(orders);
    assert.deepEqual(cases.map((c) => [c.id, c.product_id, c.qty, c.unit_cost, c.reason]), [["c1:0", "milk", 3, 1500, "Expired"], ["c1:2", "oil", 1, 4500, "Damaged or faulty"]]);
  });
  it("tracks what is still waiting and its value", () => {
    const cases = returnCases(orders);
    assert.equal(heldStock(cases, []).value, 3 * 1500 + 4500);
    assert.deepEqual([...heldStock(cases, []).qty], [["milk", 3], ["oil", 1]]);
    const d = buildDecision(cases[0], { restock_qty: 3, supplier_qty: 0, writeoff_qty: 0 }, by, T0 + 1000);
    assert.ok(d.ok);
    const records: ReturnRecord[] = [d.record];
    assert.deepEqual(openCases(cases, records).map((c) => c.id), ["c1:2"]);
    assert.equal(heldStock(cases, records).value, 4500);
  });
});

describe("decisions", () => {
  const [milk] = returnCases(orders);
  it("must share the whole quantity", () => {
    const r = buildDecision(milk, { restock_qty: 1, supplier_qty: 0, writeoff_qty: 1 }, by, T0);
    assert.deepEqual(r, { ok: false, reason: "Share all 3 between shelf, supplier and loss" });
  });
  it("needs a supplier for supplier goods and a reason for losses", () => {
    assert.equal(buildDecision(milk, { restock_qty: 0, supplier_qty: 3, writeoff_qty: 0 }, by, T0).ok, false);
    assert.equal(buildDecision(milk, { restock_qty: 0, supplier_qty: 0, writeoff_qty: 3 }, by, T0).ok, false);
    assert.equal(buildDecision(milk, { restock_qty: 0, supplier_qty: 0, writeoff_qty: 3, loss_reason: "Expired" }, by, T0).ok, true);
  });
  it("refuses negative quantities and future or too early shelf dates", () => {
    assert.equal(buildDecision(milk, { restock_qty: 4, supplier_qty: -1, writeoff_qty: 0 }, by, T0).ok, false);
    assert.equal(buildDecision(milk, { restock_qty: 3, supplier_qty: 0, writeoff_qty: 0, restock_date: T0 + 2 * DAY }, by, T0).ok, false);
    assert.equal(buildDecision(milk, { restock_qty: 3, supplier_qty: 0, writeoff_qty: 0, restock_date: T0 - 3 * DAY }, by, T0).ok, false);
  });
  it("accepts a split of kilos and keeps the shelf date only for shelf goods", () => {
    const kg = { ...milk, qty: 2.5 };
    const r = buildDecision(kg, { restock_qty: 1.5, supplier_qty: 0, writeoff_qty: 1, loss_reason: "Opened or used" }, by, T0 + 5000);
    assert.ok(r.ok);
    assert.equal(r.record.id, "rd:c1:0");
    const lost = buildDecision(kg, { restock_qty: 0, supplier_qty: 0, writeoff_qty: 2.5, loss_reason: "Expired" }, by, T0 + 5000);
    assert.ok(lost.ok);
    assert.equal(lost.record.restock_date, new Date(new Date(T0).toDateString()).getTime());
  });
  it("the first decision for a case wins when two devices both decide", () => {
    const a = buildDecision(milk, { restock_qty: 3, supplier_qty: 0, writeoff_qty: 0 }, by, T0 + 10);
    const b = buildDecision(milk, { restock_qty: 0, supplier_qty: 0, writeoff_qty: 3, loss_reason: "Expired" }, { id: "u2", name: "Joel" }, T0 + 20);
    assert.ok(a.ok && b.ok);
    const first = decisionByCase([b.record, a.record]).get("c1:0")!;
    assert.equal(first.by_name, "Grace");
    assert.deepEqual([...restockedMap([b.record, a.record])], [["milk", 3]]);
    assert.equal(returnLossEntries([b.record, a.record]).length, 0);
  });
});

describe("stock", () => {
  const products = [{ id: "milk", opening_stock: 10 }, { id: "oil", opening_stock: 4 }];
  const purchases = [{ product_id: "milk", qty: 5, total_cost: 7500 }];
  const sales = [{ items: [{ product_id: "milk", qty: 8 }] }, ...(orders[0] ? [orders[0] as unknown as { items: { product_id: string; qty: number; held?: boolean }[] }] : [])];
  it("held lines do not add stock; restocked goods do", () => {
    // 10 + 5 - 8 = 7; milk -3 held and oil -1 held are not added back
    assert.equal(retailStock(products[0], purchases, sales), 7);
    assert.equal(retailStock(products[1], [], sales), 4);
    const [milk] = returnCases(orders);
    const d = buildDecision(milk, { restock_qty: 2, supplier_qty: 0, writeoff_qty: 1, loss_reason: "Opened or used" }, by, T0);
    assert.ok(d.ok);
    const back = restockedMap([d.record]);
    assert.equal(retailStock(products[0], purchases, sales, back), 9);
    assert.deepEqual([...retailStockMap(products, purchases, sales, back)], [["milk", 9], ["oil", 4]]);
    assert.deepEqual([...retailStockMap(products, purchases, sales)], [["milk", 7], ["oil", 4]]);
  });
});

describe("losses and books", () => {
  const cases = returnCases(orders);
  const write = (i: number, input: Parameters<typeof buildDecision>[1], at: number) => {
    const r = buildDecision(cases[i], input, by, at);
    assert.ok(r.ok);
    return r.record as ReturnDecision;
  };

  it("books write-offs and supplier goods at cost, and supplier money as a recovery", () => {
    const milk = write(0, { restock_qty: 1, supplier_qty: 1, writeoff_qty: 1, supplier: "Azam Dairy", expected_credit: 1500, loss_reason: "Expired" }, T0 + 1000);
    const oil = write(1, { restock_qty: 0, supplier_qty: 0, writeoff_qty: 1, loss_reason: "Damaged or spoiled" }, T0 + 2000);
    const s = buildSettlement(milk, { outcome: "credited", amount: 1200, method: "bank" }, by, T0 + 3000);
    assert.ok(s.ok);
    const records: ReturnRecord[] = [milk, oil, s.record];
    const entries = returnLossEntries(records);
    assert.deepEqual(entries.map((e) => [e.amount, e.id.startsWith(RECOVERY_PREFIX)]), [[1500, false], [1500, false], [4500, false], [-1200, true]]);
    const report = returnsReport(orders, records, T0 - DAY, T0 + DAY);
    assert.equal(report.netLoss, 1500 + 1500 + 4500 - 1200);
    assert.equal(report.netLoss, entries.reduce((n, e) => n + e.amount, 0));
    assert.deepEqual(report.supplier, { sent: 1500, credited: 1200, refused: 0, awaiting: 0 });
    assert.deepEqual(report.writtenOff, { qty: 2, value: 6000 });
    assert.deepEqual(report.restocked, { qty: 1, value: 1500 });
    assert.deepEqual(report.waiting, { lines: 0, value: 0 });
  });

  it("supplier money can come back into any account: M-Pesa counts as bank for the books but keeps its own name", () => {
    const milk = write(0, { restock_qty: 0, supplier_qty: 3, writeoff_qty: 0, supplier: "Azam Dairy", expected_credit: 4500 }, T0 + 1000);
    const m = buildSettlement(milk, { outcome: "credited", amount: 3000, method: "bank", account: "mpesa" }, by, T0 + 2000);
    assert.ok(m.ok);
    assert.equal(m.record.method, "bank");
    assert.equal(m.record.account, "mpesa");
    const c = buildSettlement(milk, { outcome: "credited", amount: 3000, method: "cash" }, by, T0 + 2000);
    assert.ok(c.ok);
    assert.equal(c.record.method, "cash");
    assert.equal(c.record.account, "cash");
    const none = buildSettlement(milk, { outcome: "refused", amount: 0, method: "bank", account: "airtel" }, by, T0 + 2000);
    assert.ok(none.ok);
    assert.equal(none.record.account, undefined, "no money, no account");
  });

  it("the ledger stays balanced and Expenses carry exactly the net loss", () => {
    const milk = write(0, { restock_qty: 0, supplier_qty: 3, writeoff_qty: 0, supplier: "Azam Dairy" }, T0 + 1000);
    const s = buildSettlement(milk, { outcome: "credited", amount: 3000, method: "cash" }, by, T0 + 2000);
    assert.ok(s.ok);
    const records: ReturnRecord[] = [milk, s.record];
    const entries = returnLossEntries(records);
    const ledger = buildLedger({
      orders: [], purchases: [], expenses: [], cogs: 0, cash: 3000, bank: 0, walletLiabilities: 0, inventoryValue: 0,
      wasteEntries: entries.filter((e) => !e.id.startsWith(RECOVERY_PREFIX)),
      debtMoves: recoveryMoves(records),
    });
    const bal = balances(ledger);
    const total = ledger.reduce((n, e) => n + e.lines.reduce((m, l) => m + l.debit - l.credit, 0), 0);
    assert.equal(total, 0);
    assert.equal(bal["6000"], 4500 - 3000);
    assert.deepEqual(recoveryMoves(records).map((m) => [m.debit, m.credit, m.amount]), [["1000", "6000", 3000]]);
  });

  it("supplier claims wait until the supplier answers; a refusal is a real loss", () => {
    const milk = write(0, { restock_qty: 0, supplier_qty: 3, writeoff_qty: 0, supplier: "Azam Dairy" }, T0 + 1000);
    let report = returnsReport(orders, [milk], 0, T0 + DAY);
    assert.equal(report.supplier.awaiting, 4500);
    assert.equal(report.rows[0].status, "claim-open");
    const refused = buildSettlement(milk, { outcome: "refused", amount: 999, method: "cash" }, by, T0 + 2000);
    assert.ok(refused.ok);
    assert.equal(refused.record.amount, 0);
    report = returnsReport(orders, [milk, refused.record], 0, T0 + DAY);
    assert.deepEqual(report.supplier, { sent: 4500, credited: 0, refused: 4500, awaiting: 0 });
    assert.equal(report.rows[0].status, "refused");
    assert.equal(report.netLoss, 4500);
  });

  it("does not settle goods that never went to a supplier, and needs an amount for credit", () => {
    const lost = write(1, { restock_qty: 0, supplier_qty: 0, writeoff_qty: 1, loss_reason: "Expired" }, T0);
    assert.equal(buildSettlement(lost, { outcome: "credited", amount: 100, method: "cash" }, by, T0).ok, false);
    const sent = write(0, { restock_qty: 0, supplier_qty: 3, writeoff_qty: 0, supplier: "Azam Dairy" }, T0);
    assert.equal(buildSettlement(sent, { outcome: "credited", amount: 0, method: "cash" }, by, T0).ok, false);
  });
});

describe("report", () => {
  it("counts shelf returns, waiting goods and groups by reason and product", () => {
    const report = returnsReport(orders, [], 0, T0 + DAY);
    assert.deepEqual(report.shelf, { lines: 1, qty: 2, refund: 6000 });
    assert.deepEqual(report.held, { lines: 2, qty: 4, refund: 3 * 2000 + 6000 });
    assert.deepEqual(report.waiting, { lines: 2, value: 3 * 1500 + 4500 });
    assert.equal(report.netLoss, 0);
    assert.deepEqual(report.byReason.map((r) => r.reason).sort(), ["Damaged or faulty", "Expired"]);
    assert.deepEqual(report.byProduct.map((p) => p.product_id).sort(), ["milk", "oil"]);
  });
  it("leaves out returns outside the period", () => {
    const report = returnsReport(orders, [], T0 + DAY, T0 + 2 * DAY);
    assert.equal(report.rows.length, 0);
    assert.equal(report.shelf.lines, 0);
  });
});

describe("recent returns", () => {
  it("lists shelf and held lines newest first with where each stands", () => {
    const [milk] = returnCases(orders);
    const d = buildDecision(milk, { restock_qty: 0, supplier_qty: 3, writeoff_qty: 0, supplier: "Azam Dairy" }, by, T0 + 1000);
    assert.ok(d.ok);
    const rows = recentReturns(orders, [d.record]);
    assert.deepEqual(rows.map((r) => [r.name, r.qty, r.status, r.loss]), [["Milk 1L", 3, "claim-open", 4500], ["Rice 1kg", 2, "shelf", 0], ["Oil 1L", 1, "waiting", 0]]);
    assert.equal(recentReturns(orders, [], 2).length, 2);
  });
  it("leaves out old credit notes that have no reason and are not held", () => {
    const old = credit("old", [{ product_id: "x", name: "X", price: 1, qty: -1 }], T0 + 5);
    assert.equal(recentReturns([old], []).length, 0);
  });
});

it("finds who we bought a product from and what we paid, newest supplier first", async () => {
  const { purchaseSources } = await import("./return-cases");
  const rows = [
    { product_id: "a", supplier: "Azam Wholesale", vendor_id: "v1", qty: 10, total_cost: 6000, date: 100, invoice_no: "INV-1" },
    { product_id: "a", supplier: "Azam Wholesale", vendor_id: "v1", qty: 10, total_cost: 6500, date: 300 },
    { product_id: "a", supplier: "Kariakoo Traders", qty: 4, total_cost: 2000, date: 200 },
    { product_id: "a", supplier: "Spoiled stock", qty: 1, total_cost: 1, date: 400, waste_reason: "Expired" },
    { product_id: "b", supplier: "Other product", qty: 1, total_cost: 5, date: 500 },
    { product_id: "a", supplier: "", qty: 5, total_cost: 5, date: 600 },
  ];
  const s = purchaseSources("a", rows);
  assert.deepEqual(s.map((x) => [x.supplier, x.unit_cost, x.date]), [["Azam Wholesale", 650, 300], ["Kariakoo Traders", 500, 200]]);
  assert.deepEqual(purchaseSources("zzz", rows), []);
});
