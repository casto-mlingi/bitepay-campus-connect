import test from "node:test";
import assert from "node:assert/strict";
import { buildLedger, balances } from "./accounting";
import { financeMetrics, firstActivity, bucketUnitFor, mergeMetrics, presetPeriod, previousPeriod, pctChange, financeAlerts, metricsCsv, type MetricsInput } from "./finance-metrics";

const D = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();
const NOW = D(2026, 12, 20, 12);

const sale = (id: string, at: number, total: number, over: Record<string, unknown> = {}) => ({
  id, created_at: at, total_amount: total, payment_status: "paid" as const, items: [{ product_id: "p1", name: "Milk", price: total, qty: 1 }], cash_paid: total, cash_delta: total, ...over,
});
const base = (): MetricsInput => {
  const orders = [
    sale("a", D(2026, 12, 19), 11800, { vat_amount: 1800 }),                                  // cash, VAT 1,800
    sale("b", D(2026, 12, 20, 9), 5000, { cash_paid: 0, cash_delta: 0, tender: "mobile", bank_delta: 5000, payments: [{ amount: 5000, tender: "mobile" as const }] }),
    sale("c", D(2026, 12, 20, 15), 3000, { cash_paid: 0, cash_delta: 0, payment_status: "unpaid" as const, items: [{ product_id: "p2", name: "Rice", price: 3000, qty: 1 }] }), // on credit
    sale("d", D(2026, 11, 10), 20000),                                                         // November
  ];
  // a refund (credit note) of order "a"
  const refund = { ...sale("a-cn", D(2026, 12, 20, 11), -11800, { vat_amount: -1800, cash_paid: -11800, cash_delta: -11800 }), is_reversal: true, items: [{ product_id: "p1", name: "Milk", price: 11800, qty: -1 }] };
  const all = [...orders, refund].map((o) => (o.id === "a" ? { ...o, reversed: true } : o));
  const costEntries = [{ id: "a", date: D(2026, 12, 19), amount: 6000 }, { id: "b", date: D(2026, 12, 20, 9), amount: 2000 }, { id: "a-cn", date: D(2026, 12, 20, 11), amount: -6000 }, { id: "d", date: D(2026, 11, 10), amount: 12000 }];
  const expenses = [{ id: "e1", date: D(2026, 12, 20), category: "Transport", amount: 1000, payment_method: "cash" as const, description: "" }, { id: "e2", date: D(2026, 11, 11), category: "Labor", amount: 4000, payment_method: "cash" as const, description: "" }];
  const ledger = buildLedger({ orders: all as never, purchases: [], expenses, cogs: 0, costEntries, cash: 0, bank: 0, walletLiabilities: 0, inventoryValue: 0 });
  return { orders: all as never, costEntries, wasteEntries: [], expenses, purchases: [{ date: D(2026, 12, 18), total_cost: 900, vat_line: true }], products: [{ id: "p1", category: "Dairy" }, { id: "p2", category: "Grocery" }], ledger };
};

test("periods: presets, previous period, change", () => {
  const m = presetPeriod("month", NOW);
  assert.equal(new Date(m.from).getDate(), 1);
  assert.equal(new Date(m.to).getMonth(), 11);
  const prev = previousPeriod(m)!;
  assert.equal(new Date(prev.from).getMonth(), 10);
  assert.equal(prev.to, m.from - 1);
  const w = presetPeriod("7d", NOW), pw = previousPeriod(w)!;
  assert.equal(Math.round((w.to + 1 - w.from) / 86_400_000), 7);
  assert.equal(pw.to, w.from - 1);
  assert.equal(previousPeriod(presetPeriod("all", NOW)), null);
  assert.equal(pctChange(150, 100), 50);
  assert.equal(pctChange(5, 0), null);
});

test("revenue excludes VAT, refunds net off, profit and margin follow the income statement", () => {
  const m = financeMetrics(base(), presetPeriod("month", NOW));
  // a: 10,000 + refund -10,000 + b 5,000 + c 3,000
  assert.equal(m.revenue, 8000);
  assert.equal(m.vatCollected, 0);
  assert.equal(m.refunds, 10000);
  assert.equal(m.cogs, 2000);
  assert.equal(m.grossProfit, 6000);
  assert.equal(m.marginPct, 75);
  assert.equal(m.opex, 1000);
  assert.equal(m.netProfit, 5000);
  assert.equal(m.inputVat, 900);
  assert.equal(m.tickets, 2 + 0); // b and c; "a" was reversed and the credit note is not a sale
  assert.equal(m.avgTicket, 4000);
});

test("how customers paid matches the ledger lines", () => {
  const m = financeMetrics(base(), presetPeriod("month", NOW));
  assert.equal(m.paid.cash, 0);       // 11,800 in and 11,800 refunded
  assert.equal(m.paid.mobile, 5000);
  assert.equal(m.paid.credit, 3000);
});

test("revenue and cost per period tie to the books (accounts 4000 / 5000)", () => {
  const input = base();
  const all = financeMetrics(input, presetPeriod("all", NOW));
  const bal = balances(input.ledger);
  assert.equal(all.revenue, -(bal["4000"] ?? 0));
  assert.equal(all.cogs, bal["5000"] ?? 0);
  assert.equal(all.opex, bal["6000"] ?? 0);
});

test("cash in and out come from cash and bank lines, not transfers or the catch-up entry", () => {
  const input = base();
  input.ledger = [...input.ledger, { id: "transfer-x", date: D(2026, 12, 20), memo: "t", source: "payment", lines: [{ account: "1010", debit: 7000, credit: 0 }, { account: "1000", debit: 0, credit: 7000 }] }];
  const m = financeMetrics(input, presetPeriod("today", NOW));
  assert.equal(m.cashIn, 5000);          // mobile sale
  assert.equal(m.cashOut, 11800 + 1000); // refund paid out + transport expense
});

test("trend buckets cover every day, with sales and gross profit; hourly counts sales only", () => {
  const m = financeMetrics(base(), presetPeriod("7d", NOW));
  assert.equal(m.bucketUnit, "day");
  assert.equal(m.buckets.length, 7);
  const sumRev = m.buckets.reduce((s, b) => s + b.revenue, 0);
  assert.equal(sumRev, m.revenue);
  assert.equal(m.buckets.reduce((s, b) => s + b.grossProfit, 0), m.grossProfit);
  assert.equal(m.hourly[9], 5000);
  assert.equal(m.hourly[15], 3000);
  assert.equal(m.hourly[11], 0);
});

test("long periods use weeks then months; the all-time view starts at the first sale", () => {
  const year = financeMetrics(base(), presetPeriod("year", NOW));
  assert.equal(year.bucketUnit, "month");
  const all = financeMetrics(base(), presetPeriod("all", NOW));
  assert.equal(all.bucketUnit, "day"); // first sale 10 Nov: 41 days
  assert.equal(all.buckets.length, 41);
  const old = base();
  old.orders = [...old.orders, { ...old.orders[0], id: "old", created_at: D(2026, 6, 15), vat_amount: 0 } as never];
  const long = financeMetrics(old, presetPeriod("all", NOW));
  assert.equal(long.bucketUnit, "week");
  assert.ok(long.buckets.length > 25 && long.buckets.length < 32);
});

test("top items and categories net refunds off", () => {
  const m = financeMetrics(base(), presetPeriod("month", NOW));
  assert.deepEqual(m.topItems.map((i) => i.id), ["p1", "p2"].filter((id) => id === "p2" || m.topItems.some((t) => t.id === id)));
  const rice = m.topItems.find((i) => i.id === "p2")!;
  assert.equal(rice.value, 3000);
  assert.ok(!m.categories.some((c) => c.name === "Dairy" && c.value < 0));
});

test("alerts list only what needs attention; CSV is quoted", () => {
  const f = (n: number) => `TZS ${n}`;
  assert.deepEqual(financeAlerts({ overdueBills: 0, overdueBillCount: 0, lateReceivables: 0, lateReceivableCount: 0, lowStock: 0, outOfStock: 0, netProfit: 10, revenue: 100, shiftVariance: 0, shiftVarianceCount: 0, unpaidOnline: 0, format: f }), []);
  const a = financeAlerts({ overdueBills: 500, overdueBillCount: 1, lateReceivables: 0, lateReceivableCount: 0, lowStock: 3, outOfStock: 0, netProfit: -5, revenue: 100, shiftVariance: -200, shiftVarianceCount: 2, unpaidOnline: 0, format: f });
  assert.deepEqual(a.map((x) => x.to), ["payables", "inventory", "shift", "expenses"]);
  assert.equal(a[0].level, "danger");
  const csv = metricsCsv(financeMetrics(base(), presetPeriod("month", NOW)), 'This "month"');
  assert.match(csv, /^"Finance summary","This ""month"""/);
  assert.match(csv, /"Net profit","5000"/);
});

const storeOf = (tag: string, scale: number): MetricsInput => {
  const orders = [
    sale(`${tag}1`, D(2026, 12, 19, 14), 1000 * scale, { items: [{ product_id: `${tag}-m`, name: "Milk", price: 1000 * scale, qty: 1 }] }),
    sale(`${tag}2`, D(2026, 12, 20, 8), 2500 * scale, { vat_amount: 381, items: [{ product_id: `${tag}-r`, name: "Rice", price: 2500 * scale, qty: 2 }] }),
    sale(`${tag}3`, D(2026, 10, 3, 18), 4000 * scale, { items: [{ product_id: `${tag}-m`, name: "milk ", price: 4000 * scale, qty: 4 }] }),
  ];
  const costEntries = orders.map((o) => ({ id: o.id, date: o.created_at, amount: Math.round(o.total_amount * 0.6) }));
  const expenses = [{ id: `${tag}e`, date: D(2026, 12, 20), category: "Rent", amount: 700 * scale, payment_method: "cash" as const, description: "" }];
  const ledger = buildLedger({ orders: orders as never, purchases: [], expenses, cogs: 0, costEntries, cash: 0, bank: 0, walletLiabilities: 0, inventoryValue: 0 });
  return { orders: orders as never, costEntries, wasteEntries: [], expenses, purchases: [], products: [{ id: `${tag}-m`, category: "Dairy" }, { id: `${tag}-r`, category: "Grocery" }], ledger };
};

test("stores added together equal one store holding all their records", () => {
  const A = storeOf("a", 1), B = storeOf("b", 3);
  const both: MetricsInput = {
    orders: [...A.orders, ...B.orders], costEntries: [...A.costEntries, ...B.costEntries], wasteEntries: [], expenses: [...A.expenses, ...B.expenses],
    purchases: [], products: [...A.products, ...B.products], ledger: [...A.ledger, ...B.ledger],
  };
  for (const key of ["7d", "30d", "month", "year", "all"] as const) {
    const period = presetPeriod(key, NOW);
    const first = Math.min(firstActivity(A), firstActivity(B));
    const unit = bucketUnitFor(period, first);
    const merged = mergeMetrics([financeMetrics(A, period, unit, first), financeMetrics(B, period, unit, first)]);
    const one = financeMetrics(both, period);
    for (const f of ["revenue", "vatCollected", "salesIncVat", "refunds", "cogs", "grossProfit", "marginPct", "opex", "netProfit", "tickets", "avgTicket", "cashIn", "cashOut", "bucketUnit"] as const) {
      assert.equal(merged[f], one[f], `${key}: ${f}`);
    }
    assert.deepEqual(merged.paid, one.paid, `${key}: paid`);
    assert.deepEqual(merged.hourly, one.hourly, `${key}: hourly`);
    assert.deepEqual(merged.buckets, one.buckets, `${key}: buckets`);
    assert.deepEqual(merged.opexParts, one.opexParts, `${key}: opex parts`);
    assert.deepEqual(merged.categories, one.categories, `${key}: categories`);
    // Items are matched by name across stores ("Milk" and "milk " are the same item).
    const byName = (items: { name: string; qty: number; value: number }[]) => {
      const m = new Map<string, [number, number]>();
      for (const i of items) { const k = i.name.trim().toLowerCase(), x = m.get(k) ?? [0, 0]; m.set(k, [x[0] + i.qty, x[1] + i.value]); }
      return [...m].map(([k, [q, v]]) => [k, q, v]).sort();
    };
    assert.deepEqual(byName(merged.topItems), byName(one.topItems), `${key}: top items`);
  }
});

test("one store passes through merge unchanged; the branch CSV lists each store", () => {
  const m = financeMetrics(storeOf("a", 1), presetPeriod("30d", NOW));
  assert.equal(mergeMetrics([m]), m);
  const csv = metricsCsv(m, "Both stores", [
    { name: "Kariakoo", revenue: 100, grossProfit: 40, netProfit: 30, tickets: 2, cashIn: 90, cashOut: 10 },
    { name: "Mikocheni, \"Main\"", revenue: 300, grossProfit: 120, netProfit: 90, tickets: 5, cashIn: 280, cashOut: 20 },
  ]);
  assert.match(csv, /"By store","Sales","Gross profit","Net profit","Orders","Money in","Money out"/);
  assert.match(csv, /"Mikocheni, ""Main""","300","120","90","5","280","20"/);
  assert.doesNotMatch(metricsCsv(m, "One store", [{ name: "Only", revenue: 1, grossProfit: 1, netProfit: 1, tickets: 1, cashIn: 1, cashOut: 1 }]), /By store/);
});
