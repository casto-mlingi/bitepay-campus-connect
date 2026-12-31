import test from "node:test";
import assert from "node:assert/strict";
import { buildDashboard, changePct, customPeriod, dashPeriod, expiryBlock, MAX_CUSTOM_DAYS, parseDay, priorPeriod, type DashData } from "./ops-dashboard";
import { expiringSoon } from "./expiry";

// Wednesday 31 Dec 2026, 14:00 local time.
const NOW = new Date(2026, 11, 31, 14, 0).getTime();
const at = (day: number, h = 10, month = 11) => new Date(2026, month, day, h, 0).getTime();

const order = (id: string, over: Record<string, unknown>) => ({ id, store_id: "s1", cashier_id: "kas", shift_id: "SH1", total_amount: 0, vat_amount: 0, created_at: at(31), items: [], ...over });
const data = (over: Partial<Record<keyof DashData, unknown>> = {}): DashData => ({
  orders: [
    order("o1", { total_amount: 11800, vat_amount: 1800, created_at: at(31, 9), items: [{ product_id: "rice", name: "Rice", qty: 4, price: 2950 }] }),
    order("o2", { total_amount: 5900, vat_amount: 900, created_at: at(31, 9), cashier_id: "kas" }),
    order("o3", { total_amount: 2360, vat_amount: 360, created_at: at(31, 15), cashier_id: "sup" }),
    order("o4", { total_amount: -1180, vat_amount: -180, is_reversal: true, created_at: at(31, 16) }),
    order("y1", { total_amount: 8000, vat_amount: 0, created_at: at(30, 11), shift_id: "SH0" }),
    order("y2", { total_amount: 4000, vat_amount: 0, created_at: at(30, 12), cashier_id: "sup", shift_id: "SH9" }),
    order("old", { total_amount: 999999, created_at: at(1, 10, 9) }),
  ],
  shifts: [
    { id: "SH1", store_id: "s1", cashier_id: "kas", cashier_name: "Amina", opened_at: at(31, 8), opening_float: 0, voids: [{ at: at(31, 11), price: 500, qty: 2 }, { at: at(20, 11), price: 100, qty: 1 }] },
    { id: "SH0", store_id: "s1", cashier_id: "kas", cashier_name: "Amina", opened_at: at(30, 8), closed_at: at(30, 20), cash_variance: -3000, mobile_variance: 500, witness_name: "Boss" },
    { id: "SH9", store_id: "s1", cashier_id: "sup", cashier_name: "Juma", opened_at: at(30, 7), closed_at: at(30, 19), cash_variance: 0, mobile_variance: 0 },
  ],
  expenses: [
    { id: "e1", shift_id: "SH1", amount: 1000, payment_method: "cash", category: "Cleaning", description: "Mop", date: at(31, 12) },
    { id: "e2", shift_id: "SH1", amount: 2000, payment_method: "bank", category: "Transport", date: at(31, 12) },
    { id: "e3", shift_id: "SH9", amount: 700, payment_method: "cash", category: "Tea", date: at(31, 12) },
  ],
  purchases: [
    { id: "p1", shift_id: "SH1", total_cost: 3000, qty: 3, payment_method: "cash", date: at(31, 12), supplier: "Azam" },
    { id: "p2", shift_id: "SH1", total_cost: 9000, qty: 3, payment_method: "cash", date: at(31, 12), on_credit: true },
    { id: "p3", shift_id: "SH1", total_cost: 400, qty: 1, payment_method: "cash", date: at(31, 12), waste_reason: "expired" },
  ],
  vendorPayments: [{ id: "v1", shift_id: "SH1", vendor_id: "ven1", amount: 600, method: "cash", created_at: at(31, 13) }],
  staffDebtPayments: [{ id: "d1", staff_id: "kas", amount: 1000, created_at: at(31, 13), method: "cash" }],
  costEntries: [
    { id: "o1", date: at(31, 9), amount: 6000 }, { id: "o2", date: at(31, 9), amount: 3000 }, { id: "o3", date: at(31, 15), amount: 1000 }, { id: "o4", date: at(31, 16), amount: -500 },
    { id: "y1", date: at(30, 11), amount: 5000 }, { id: "y2", date: at(30, 12), amount: 2000 },
  ],
  wasteEntries: [
    { id: "p3", date: at(31, 12), amount: 400, memo: "Milk expired" },
    { id: "retloss-r1-w", date: at(31, 12), amount: 1500, memo: "Rice returned" },
    { id: "retrec-s1", date: at(31, 13), amount: -500, memo: "Azam credit" },
    { id: "p-old", date: at(1, 12, 9), amount: 9999 },
  ],
  products: [],
  names: { kas: "Amina", sup: "Juma", ven1: "Azam" },
  ...over,
} as unknown as DashData);
const today = dashPeriod("today", NOW);

test("periods: today, yesterday, 7 days, the one before, and bad input", () => {
  assert.equal(new Date(today.from).getHours(), 0);
  assert.equal(today.to - today.from, 86_400_000 - 1);
  const y = dashPeriod("yesterday", NOW);
  assert.equal(y.to, today.from - 1);
  const w = dashPeriod("7d", NOW);
  assert.equal(new Date(w.from).getDate(), 25);
  assert.equal(w.to, today.to);
  const prev = priorPeriod(w);
  assert.equal(prev.to, w.from - 1);
  assert.equal(new Date(prev.from).getDate(), 18);
  assert.equal(priorPeriod(today).label, "Yesterday");
  assert.equal(parseDay("2026-02-30"), null);
  assert.equal(parseDay("nonsense"), null);
  assert.equal(customPeriod("2026-12-20", "2026-12-10", NOW), null, "start after the end");
  assert.equal(customPeriod("", "", NOW), null);
});

test("custom range: capped at 92 days, never in the future", () => {
  const c = customPeriod("2025-01-01", "2026-12-31", NOW)!;
  assert.equal(c.clamped, true);
  assert.equal(Math.round((c.period.to + 1 - c.period.from) / 86_400_000), MAX_CUSTOM_DAYS);
  const f = customPeriod("2026-12-30", "2027-03-01", NOW)!;
  assert.equal(f.period.to, today.to, "the end is held at today");
  const one = customPeriod("2026-12-25", "2026-12-25", NOW)!;
  assert.equal(one.clamped, false);
  assert.equal(one.period.to - one.period.from, 86_400_000 - 1);
});

test("headline: net sales include VAT and take refunds off; profit and basket follow", () => {
  const d = buildDashboard(data(), today, { now: NOW });
  assert.equal(d.head.gross, 11800 + 5900 + 2360);
  assert.equal(d.head.refunds, 1180);
  assert.equal(d.head.net, 11800 + 5900 + 2360 - 1180);
  assert.equal(d.head.receipts, 3);
  assert.equal(d.head.refundCount, 1);
  assert.equal(d.head.avgBasket, Math.round(20060 / 3));
  // revenue ex VAT = 17,860 − 2,880 ... = (11800-1800)+(5900-900)+(2360-360)-(1180-180) = 16,000; cost 6000+3000+1000-500 = 9,500
  assert.equal(d.head.revenue, 16000);
  assert.equal(d.head.cost, 9500);
  assert.equal(d.head.profit, 6500);
  assert.equal(d.head.vat, 1800 + 900 + 360 - 180);
  assert.equal(d.prev.net, 12000, "yesterday");
  assert.equal(changePct(d.head.net, d.prev.net), Math.round(((18880 - 12000) / 12000) * 100));
  assert.equal(changePct(5, 0), null);
});

test("cashier filter: only that person's sales, profit and shifts", () => {
  const d = buildDashboard(data(), today, { cashierId: "sup", now: NOW });
  assert.equal(d.head.net, 2360);
  assert.equal(d.head.profit, 2000 - 1000);
  assert.equal(d.prev.net, 4000);
  assert.equal(d.shifts.rows.length, 0, "Juma has no shift today");
  const y = buildDashboard(data(), dashPeriod("yesterday", NOW), { cashierId: "sup", now: NOW }).shifts;
  assert.deepEqual(y.rows.map((r) => r.cashier_id), ["sup"]);
  assert.equal(y.short, 0);
});

test("chart: hours for one day, days for a week", () => {
  const d = buildDashboard(data(), today, { now: NOW });
  assert.equal(d.chart.kind, "hour");
  assert.ok(d.chart.points.length >= 13, "at least a trading day of hours");
  assert.equal(d.chart.points.find((p) => p.label === "09h")?.sales, (11800 - 1800) + (5900 - 900));
  assert.deepEqual(d.topItems.map((i) => [i.name, i.value]), [["Rice", 11800]]);
  const w = buildDashboard(data(), dashPeriod("7d", NOW), { now: NOW });
  assert.equal(w.chart.kind, "day");
  assert.ok(w.chart.points.length >= 7 && w.chart.points.length <= 8);
});

test("payments out: cash vs mobile, credit and spoilage purchases left out", () => {
  const d = buildDashboard(data(), today, { now: NOW });
  const o = d.payouts;
  // expenses 1000 cash + 2000 bank + 700 cash, purchase 3000 cash, supplier 600 cash
  assert.equal(o.cash, 1000 + 700 + 3000 + 600);
  assert.equal(o.mobile, 2000);
  assert.equal(o.total, 7300);
  assert.deepEqual(o.byKind.map((k) => [k.kind, k.amount]), [["expense", 3700], ["purchase", 3000], ["supplier", 600]]);
  assert.ok(o.rows.some((r) => r.label === "Cleaning: Mop"));
  assert.ok(o.rows.some((r) => r.label === "Supplier payment: Azam"));
  const mine = buildDashboard(data(), today, { cashierId: "kas", now: NOW }).payouts;
  assert.equal(mine.total, 7300 - 700, "the expense of the other cashier's shift is not mine");
});

test("shifts: closed in the period, open flagged, variances split into short and over", () => {
  const d = buildDashboard(data(), dashPeriod("yesterday", NOW), { now: NOW });
  assert.equal(d.shifts.closed, 2);
  assert.deepEqual(d.shifts.rows.map((r) => [r.id, r.sales, r.receipts]), [["SH0", 8000, 1], ["SH9", 4000, 1]]);
  assert.equal(d.shifts.open, 0, "SH1 was opened today, after yesterday ended");
  assert.equal(buildDashboard(data(), dashPeriod("7d", NOW), { now: NOW }).shifts.open, 1, "but it is open inside a week's window");
  assert.equal(d.shifts.short, 3000);
  assert.equal(d.shifts.over, 500);
  const todayShifts = buildDashboard(data(), today, { now: NOW }).shifts;
  const open = todayShifts.rows.find((r) => r.id === "SH1")!;
  assert.equal(open.open, true);
  assert.equal(open.sales, 11800 + 5900 + 2360 - 1180, "all sales rung on that shift");
  assert.equal(open.receipts, 3);
  assert.equal(open.hoursOpen, 6);
  assert.equal(todayShifts.longOpen, 0);
  const long = buildDashboard(data(), today, { now: at(31, 23) + 3 * 3_600_000 }).shifts;
  assert.equal(long.longOpen, 1, "open for more than 14 hours");
});

test("losses: shortages, returned goods and supplier recoveries; one person sees only what was charged to them", () => {
  const d = buildDashboard(data(), today, { now: NOW });
  const by = Object.fromEntries(d.losses.parts.map((p) => [p.key, p.amount]));
  assert.deepEqual(by, { stock: 400, returns: 1500, recovered: -500 });
  assert.equal(d.losses.total, 1400);
  assert.equal(d.losses.recent[0].memo.length > 0, true);
  const withCharges = data({
    shifts: [{ id: "SH0", store_id: "s1", cashier_id: "kas", cashier_name: "Amina", opened_at: at(31, 8), closed_at: at(31, 12), stock_counts: [{ name: "Soda", charges: [{ staff_id: "kas", name: "Amina", amount: 1200 }, { staff_id: "sup", name: "Juma", amount: 300 }] }] }],
  });
  const mine = buildDashboard(withCharges, today, { cashierId: "kas", now: NOW }).losses;
  assert.equal(mine.total, 1200);
  assert.equal(mine.parts[0].key, "charged");
});

test("staff credit: who owes, new charges, repaid", () => {
  const withDebt = data({
    shifts: [
      { id: "SHD", store_id: "s1", cashier_id: "kas", cashier_name: "Amina", opened_at: at(31, 8), closed_at: at(31, 12), cash_variance: -5000, mobile_variance: 0 },
    ],
  });
  const d = buildDashboard(withDebt, today, { now: NOW });
  assert.equal(d.credit.repaid, 1000);
  assert.equal(d.credit.owed, d.credit.top.reduce((n, r) => n + r.balance, 0), "top list adds to the total while there are five people or fewer");
  const mine = buildDashboard(withDebt, today, { cashierId: "sup", now: NOW }).credit;
  assert.equal(mine.owed, 0);
  assert.equal(mine.repaid, 0);
});

test("voids count only the chosen period and person", () => {
  assert.deepEqual(buildDashboard(data(), today, { now: NOW }).voids, { count: 1, value: 1000 });
  assert.deepEqual(buildDashboard(data(), today, { cashierId: "sup", now: NOW }).voids, { count: 0, value: 0 });
});

test("expiring soon: pieces due within 7 days, newest delivery held first", () => {
  const batches = [{ item_id: "p", expiry: "2026-12-30", pieces: 10 }, { item_id: "p", expiry: "2027-01-03", pieces: 10 }, { item_id: "p", expiry: "2027-03-01", pieces: 10 }];
  // 25 on hand: the 10 in March, 10 in January and 5 of the 30 Dec ones are still here (first expired, first out leaves the newest)
  assert.equal(expiringSoon(25, batches, "2026-12-31", 7), 10);
  assert.equal(expiringSoon(5, batches, "2026-12-31", 7), 0, "only the March delivery is left");
  assert.equal(expiringSoon(30, batches, "2026-12-31", 7), 10, "the 30 Dec batch is expired, not soon");
  assert.equal(expiringSoon(25, batches, "2026-12-31", 2), 0);
});

test("expiry block: value at cost, biggest first, items with nothing wrong left out", () => {
  const pos = new Map([
    ["a", { name: "Milk", expired: 4, soon: 2, next: "2026-12-30" }],
    ["b", { name: "Rice", expired: 0, soon: 0, next: "2027-06-01" }],
    ["c", { name: "Yoghurt", expired: 0, soon: 6, next: "2027-01-02" }],
    ["d", { name: "Bread", expired: 10, soon: 0, next: "2026-12-29" }],
  ]);
  const b = expiryBlock(pos, new Map([["a", 2000], ["d", 500]]));
  assert.equal(b.expiredItems, 2);
  assert.equal(b.expiredPieces, 14);
  assert.equal(b.expiredValue, 8000 + 5000);
  assert.equal(b.soonItems, 2);
  assert.equal(b.soonPieces, 8);
  assert.deepEqual(b.rows.map((r) => r.name), ["Milk", "Bread", "Yoghurt"]);
});

test("a shift the cashier closed without counting shows as not counted, not as a correct count; once counted it shows the manager's difference", () => {
  const base = data();
  const shifts = [
    ...(base.shifts as unknown as Record<string, unknown>[]).filter((s) => s.id !== "SH0"),
    { id: "SH0", store_id: "s1", cashier_id: "kas", cashier_name: "Amina", opened_at: at(30, 8), closed_at: at(30, 20), verified_close: true, expected_cash: 50000 },
  ];
  const waiting = buildDashboard(data({ shifts }), dashPeriod("yesterday", NOW), { now: NOW }).shifts.rows.find((r) => r.id === "SH0")!;
  assert.equal(waiting.notCounted, true);
  assert.equal(waiting.cashVariance, undefined);
  assert.equal(waiting.mobileVariance, undefined);
  const counted = buildDashboard(data({ shifts: shifts.map((s) => s.id === "SH0" ? { ...s, counted_at: at(31, 1), counted_by_id: "m", cash_variance: -1500 } : s) }), dashPeriod("yesterday", NOW), { now: NOW });
  const row = counted.shifts.rows.find((r) => r.id === "SH0")!;
  assert.equal(row.notCounted, undefined);
  assert.equal(row.cashVariance, -1500);
  assert.equal(counted.shifts.short, 1500, "the owner sees the shortage");
});
