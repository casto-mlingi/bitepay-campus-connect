/**
 * Everything the Sales dashboard shows, worked out from records already on the device. No server calls.
 *
 * One pass over the orders (only those of the chosen period and the one before it) feeds the headline figures,
 * the chart and the payment split; shifts, payments out, losses and staff credit read their own, much shorter, lists.
 * Profit, the payment split, hourly trading and the trend come from finance-metrics, so this screen cannot disagree
 * with Finance. Net sales here is what the till took (VAT included, refunds taken off), exactly as the shift report says.
 *
 * With a cashier chosen, every sales figure is that person's. Stock-wide figures (expired items, supplier losses)
 * are not tied to a cashier, so for one person the losses card shows only what was charged to them.
 */
import { financeMetrics, type Metrics, type Period, type PeriodKey } from "./finance-metrics";
import { staffDebtBalances, type StaffDebtPayment } from "./staff-debts";
import type { Order, Shift, Expense, Purchase } from "./store";
import type { VendorPayment } from "./payables";

const DAY = 86_400_000;
export const MAX_CUSTOM_DAYS = 92;
/** A shift still open after this long is flagged. */
export const LONG_OPEN_HOURS = 14;

/* ---------- Periods ---------- */

export type DashKey = "today" | "yesterday" | "7d" | "30d" | "custom";
export type DashPeriod = { key: DashKey; label: string; from: number; to: number };
export const DASH_PRESETS: { key: Exclude<DashKey, "custom">; label: string }[] = [
  { key: "today", label: "Today" }, { key: "yesterday", label: "Yesterday" }, { key: "7d", label: "Last 7 days" }, { key: "30d", label: "Last 30 days" },
];

const startOf = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const dayAt = (base: number, offset: number) => { const d = new Date(base); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime(); };
const daysIn = (from: number, to: number) => Math.max(1, Math.round((to + 1 - from) / DAY));

export function dashPeriod(key: Exclude<DashKey, "custom">, now = Date.now()): DashPeriod {
  const t0 = startOf(now), label = DASH_PRESETS.find((p) => p.key === key)!.label;
  switch (key) {
    case "yesterday": return { key, label, from: dayAt(t0, -1), to: t0 - 1 };
    case "7d": return { key, label, from: dayAt(t0, -6), to: dayAt(t0, 1) - 1 };
    case "30d": return { key, label, from: dayAt(t0, -29), to: dayAt(t0, 1) - 1 };
    default: return { key: "today", label, from: t0, to: dayAt(t0, 1) - 1 };
  }
}

/** "2026-12-31" from a date field, as that day's start in the device's time zone. */
export function parseDay(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t.getTime()) || t.getMonth() !== Number(m[2]) - 1 ? null : t.getTime();
}

/** A chosen date range. Never into the future; at most MAX_CUSTOM_DAYS long (the start moves forward, and `clamped` says so). */
export function customPeriod(fromIso: string, toIso: string, now = Date.now()): { period: DashPeriod; clamped: boolean } | null {
  const a = parseDay(fromIso), b0 = parseDay(toIso);
  if (a === null || b0 === null) return null;
  const today = startOf(now);
  const b = Math.min(b0, today);
  if (a > b) return null;
  let from = a, clamped = false;
  if (daysIn(a, dayAt(b, 1) - 1) > MAX_CUSTOM_DAYS) { from = dayAt(b, -(MAX_CUSTOM_DAYS - 1)); clamped = true; }
  const fmt = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  return { period: { key: "custom", label: from === b ? fmt(from) : `${fmt(from)} – ${fmt(b)}`, from, to: dayAt(b, 1) - 1 }, clamped };
}

/** The period of the same length straight before this one. */
export function priorPeriod(p: DashPeriod): DashPeriod {
  const days = daysIn(p.from, p.to);
  const label = p.key === "today" ? "Yesterday" : p.key === "yesterday" ? "Day before" : "Previous period";
  return { key: p.key, label, from: dayAt(p.from, -days), to: p.from - 1 };
}

export const changePct = (now: number, before: number): number | null => (before === 0 ? null : Math.round(((now - before) / Math.abs(before)) * 100));

/* ---------- Inputs ---------- */

type Dated = { id: string; date: number; amount: number; memo?: string };
export type DashData = {
  orders: Order[];
  shifts: Shift[];
  expenses: Expense[];
  purchases: Purchase[];
  vendorPayments: VendorPayment[];
  staffDebtPayments: StaffDebtPayment[];
  /** One entry per order: what the goods cost (store-finance books). */
  costEntries: Dated[];
  /** Stock shortages, returned-goods losses and supplier recoveries (store-finance books). */
  wasteEntries: Dated[];
  products: { id: string; category?: string }[];
  /** Staff and supplier names by id. */
  names: Record<string, string>;
};
export type DashOptions = { cashierId?: string | null; now?: number };

/* ---------- Outputs ---------- */

export type Headline = { net: number; gross: number; refunds: number; receipts: number; refundCount: number; avgBasket: number; revenue: number; cost: number; profit: number; vat: number };
export type PayoutRow = { kind: "expense" | "purchase" | "supplier"; label: string; amount: number; method: "cash" | "bank"; date: number };
export type Payouts = { cash: number; mobile: number; total: number; rows: PayoutRow[]; byKind: { kind: PayoutRow["kind"]; label: string; amount: number }[] };
export type ShiftRow = { id: string; cashier_id: string; cashier_name: string; opened_at: number; closed_at?: number; opened_on?: string; receiver?: string; sales: number; receipts: number; cashVariance?: number; mobileVariance?: number; /** Closed by the cashier and waiting for the manager's count. */ notCounted?: boolean; open: boolean; hoursOpen?: number };
export type ShiftsBlock = { rows: ShiftRow[]; closed: number; open: number; longOpen: number; short: number; over: number };
export type LossPart = { key: "stock" | "returns" | "recovered" | "charged"; label: string; amount: number; count: number };
export type LossesBlock = { total: number; parts: LossPart[]; recent: { memo: string; date: number; amount: number }[] };
export type CreditBlock = { owed: number; people: number; newCharges: number; repaid: number; top: { id: string; name: string; balance: number }[] };
export type ChartPoint = { label: string; sales: number; profit?: number };
export type Dashboard = {
  period: DashPeriod;
  previous: DashPeriod;
  head: Headline;
  prev: Headline;
  paid: Metrics["paid"];
  chart: { kind: "hour" | "day"; points: ChartPoint[] };
  topItems: Metrics["topItems"];
  payouts: Payouts;
  shifts: ShiftsBlock;
  losses: LossesBlock;
  credit: CreditBlock;
  /** For one person: voided items and what they were charged. */
  voids: { count: number; value: number };
};

const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);
const inRange = (t: number, p: { from: number; to: number }) => t >= p.from && t <= p.to;
const byPerson = (o: Order, id: string) => o.cashier_id === id || o.waiter_id === id;

export function headlineOf(orders: Order[], costById: Map<string, number>): Headline {
  let gross = 0, refunds = 0, receipts = 0, refundCount = 0, revenue = 0, cost = 0, vat = 0;
  for (const o of orders) {
    const total = Math.round(o.total_amount), v = Math.round(o.vat_amount ?? 0);
    if (o.is_reversal) { refunds -= total; refundCount++; } else { gross += total; receipts++; }
    revenue += total - v; vat += v; cost += costById.get(o.id) ?? 0;
  }
  return { net: gross - refunds, gross, refunds, receipts, refundCount, avgBasket: receipts ? Math.round(gross / receipts) : 0, revenue, cost, profit: revenue - cost, vat };
}

const metricsPeriod = (p: DashPeriod): Period => ({ key: "30d" as PeriodKey, label: p.label, from: p.from, to: p.to });

/** Sales over the day for a single day, otherwise per day (or per week past two months). Trimmed to the hours that traded. */
function chartOf(period: DashPeriod, m: Metrics): Dashboard["chart"] {
  if (daysIn(period.from, period.to) === 1) {
    const first = m.hourly.findIndex((v) => v !== 0), last = m.hourly.length - 1 - [...m.hourly].reverse().findIndex((v) => v !== 0);
    if (first < 0) return { kind: "hour", points: [] };
    const a = Math.min(first, 7), b = Math.max(last, 19);
    return { kind: "hour", points: m.hourly.slice(a, b + 1).map((v, i) => ({ label: `${String(a + i).padStart(2, "0")}h`, sales: v })) };
  }
  return { kind: "day", points: m.buckets.map((b) => ({ label: b.label, sales: b.revenue, profit: b.grossProfit })) };
}

export function buildDashboard(data: DashData, period: DashPeriod, opts: DashOptions = {}): Dashboard {
  const who = opts.cashierId || null;
  const now = opts.now ?? Date.now();
  const previous = priorPeriod(period);

  // Shifts first: the orders pass also needs to know what each listed shift sold.
  const shiftRows: ShiftRow[] = [];
  let closed = 0, open = 0, longOpen = 0, short = 0, over = 0;
  const picked = data.shifts.filter((s) => (!who || s.cashier_id === who) && (s.closed_at ? inRange(s.closed_at, period) : s.opened_at <= period.to));
  for (const s of picked) {
    const isOpen = !s.closed_at;
    if (isOpen) { open++; if ((now - s.opened_at) / 3_600_000 > LONG_OPEN_HOURS) longOpen++; }
    else {
      closed++;
      for (const v of [s.cash_variance ?? 0, s.mobile_variance ?? 0]) { if (v < 0) short -= v; else over += v; }
    }
  }
  picked.sort((a, b) => (a.closed_at ? 0 : 1) - (b.closed_at ? 0 : 1) || (b.closed_at ?? b.opened_at) - (a.closed_at ?? a.opened_at));
  const listed = picked.slice(0, 40);
  const wanted = new Map(listed.map((s) => [s.id, { sales: 0, receipts: 0 }]));
  const lowest = Math.min(previous.from, ...listed.map((s) => s.opened_at));

  // One pass over the orders: this period, the one before, and what each listed shift sold.
  const cur: Order[] = [], prev: Order[] = [];
  for (const o of data.orders) {
    if (o.created_at < lowest || o.created_at > period.to) continue;
    const slot = o.shift_id ? wanted.get(o.shift_id) : undefined;
    if (slot) { slot.sales += Math.round(o.total_amount); if (!o.is_reversal) slot.receipts++; }
    if (o.created_at < previous.from) continue;
    if (who && !byPerson(o, who)) continue;
    (o.created_at >= period.from ? cur : prev).push(o);
  }
  for (const s of listed) {
    const w = wanted.get(s.id)!;
    shiftRows.push({
      id: s.id, cashier_id: s.cashier_id, cashier_name: s.cashier_name, opened_at: s.opened_at, closed_at: s.closed_at, opened_on: s.opened_on, receiver: s.witness_name,
      sales: w.sales, receipts: w.receipts, cashVariance: s.closed_at ? (s.verified_close ? (s.counted_at ? s.cash_variance ?? 0 : undefined) : s.cash_variance ?? 0) : undefined, mobileVariance: s.closed_at && !s.verified_close ? s.mobile_variance ?? 0 : undefined,
      notCounted: s.closed_at && s.verified_close && !s.counted_at ? true : undefined,
      open: !s.closed_at, hoursOpen: s.closed_at ? undefined : Math.round(((now - s.opened_at) / 3_600_000) * 10) / 10,
    });
  }

  const costById = new Map<string, number>();
  const costFrom = previous.from, costTo = period.to;
  for (const c of data.costEntries) if (c.date >= costFrom && c.date <= costTo) costById.set(c.id, c.amount);
  const head = headlineOf(cur, costById), prevHead = headlineOf(prev, costById);

  const m = financeMetrics({
    orders: cur, costEntries: cur.map((o) => ({ id: o.id, date: o.created_at, amount: costById.get(o.id) ?? 0 })),
    wasteEntries: [], expenses: [], purchases: [], products: data.products, ledger: [],
  } as never, metricsPeriod(period), undefined, period.from);

  return {
    period, previous, head, prev: prevHead, paid: m.paid, chart: chartOf(period, m), topItems: m.topItems.slice(0, 8),
    payouts: payoutsOf(data, period, who), shifts: { rows: shiftRows, closed, open, longOpen, short, over },
    losses: lossesOf(data, period, who, data.names), credit: creditOf(data, period, who), voids: voidsOf(data.shifts, period, who),
  };
}

/** Money that left the drawer or the mobile/bank account: expenses, purchases paid now, supplier payments. */
export function payoutsOf(data: DashData, period: DashPeriod, who: string | null): Payouts {
  const shiftIds = who ? new Set(data.shifts.filter((s) => s.cashier_id === who).map((s) => s.id)) : null;
  const mine = (shift?: string) => !shiftIds || (!!shift && shiftIds.has(shift));
  const rows: PayoutRow[] = [];
  for (const e of data.expenses) if (inRange(e.date, period) && mine(e.shift_id) && e.amount > 0) rows.push({ kind: "expense", label: [e.category, e.description].filter(Boolean).join(": ") || "Expense", amount: Math.round(e.amount), method: e.payment_method, date: e.date });
  for (const p of data.purchases) if (inRange(p.date, period) && mine(p.shift_id) && !p.on_credit && !p.waste_reason && p.qty > 0 && p.total_cost > 0) rows.push({ kind: "purchase", label: p.supplier || p.raw_name || "Purchase", amount: Math.round(p.total_cost), method: p.payment_method, date: p.date });
  for (const v of data.vendorPayments) if (inRange(v.created_at, period) && mine(v.shift_id) && v.amount > 0) rows.push({ kind: "supplier", label: `Supplier payment${data.names[v.vendor_id] ? `: ${data.names[v.vendor_id]}` : ""}`, amount: Math.round(v.amount), method: v.method, date: v.created_at });
  rows.sort((a, b) => b.date - a.date);
  const total = sum(rows.map((r) => r.amount));
  const cash = sum(rows.filter((r) => r.method !== "bank").map((r) => r.amount));
  const kinds: [PayoutRow["kind"], string][] = [["expense", "Expenses"], ["purchase", "Purchases paid now"], ["supplier", "Supplier payments"]];
  return { cash, mobile: total - cash, total, rows: rows.slice(0, 50), byKind: kinds.map(([kind, label]) => ({ kind, label, amount: sum(rows.filter((r) => r.kind === kind).map((r) => r.amount)) })).filter((k) => k.amount !== 0) };
}

/** Stock shortages and spoilage, returned goods lost or sent back, and what suppliers gave back. For one person: what was charged to them. */
export function lossesOf(data: DashData, period: DashPeriod, who: string | null, names: Record<string, string> = {}): LossesBlock {
  if (who) {
    let amount = 0, count = 0;
    const recent: LossesBlock["recent"] = [];
    for (const s of data.shifts) if (s.closed_at && inRange(s.closed_at, period)) for (const l of s.stock_counts ?? []) for (const c of l.charges ?? []) if (c.staff_id === who) {
      amount += c.amount; count++; recent.push({ memo: `${l.name}${names[who] ? ` · ${names[who]}` : ""}`, date: s.closed_at, amount: c.amount });
    }
    recent.sort((a, b) => b.date - a.date);
    return { total: amount, parts: [{ key: "charged", label: "Charged to this cashier", amount, count }], recent: recent.slice(0, 6) };
  }
  const parts: Record<string, LossPart> = {
    stock: { key: "stock", label: "Stock shortages & wastage", amount: 0, count: 0 },
    returns: { key: "returns", label: "Returned goods lost or sent back", amount: 0, count: 0 },
    recovered: { key: "recovered", label: "Recovered from suppliers", amount: 0, count: 0 },
  };
  const recent: LossesBlock["recent"] = [];
  for (const w of data.wasteEntries) {
    if (!inRange(w.date, period)) continue;
    const p = w.id.startsWith("retrec-") ? parts.recovered : w.id.startsWith("retloss-") ? parts.returns : parts.stock;
    p.amount += Math.round(w.amount); p.count++;
    recent.push({ memo: w.memo || (p === parts.stock ? "Stock shortage or wastage" : p.label), date: w.date, amount: Math.round(w.amount) });
  }
  recent.sort((a, b) => b.date - a.date);
  const list = Object.values(parts).filter((p) => p.count > 0);
  return { total: sum(list.map((p) => p.amount)), parts: list, recent: recent.slice(0, 6) };
}

/** What staff owe the store (cash short, stock charged, goods taken on staff credit) minus what they paid back. */
export function creditOf(data: DashData, period: DashPeriod, who: string | null): CreditBlock {
  const balances = staffDebtBalances(data.shifts, data.staffDebtPayments, data.orders.filter((o) => o.staff_debtor_id));
  let owed = 0, people = 0, newCharges = 0;
  const top: CreditBlock["top"] = [];
  for (const [id, r] of balances) {
    if (who && id !== who) continue;
    if (r.balance > 0) { owed += r.balance; people++; top.push({ id, name: data.names[id] ?? id, balance: r.balance }); }
    for (const i of r.incidents) if (inRange(i.date, period)) newCharges += i.amount;
  }
  const seen = new Set<string>();
  let repaid = 0;
  for (const p of data.staffDebtPayments) { if (seen.has(p.id)) continue; seen.add(p.id); if ((!who || p.staff_id === who) && inRange(p.created_at, period)) repaid += p.amount; }
  top.sort((a, b) => b.balance - a.balance);
  return { owed, people, newCharges, repaid, top: top.slice(0, 5) };
}

export function voidsOf(shifts: Shift[], period: DashPeriod, who: string | null): { count: number; value: number } {
  let count = 0, value = 0;
  for (const s of shifts) if ((!who || s.cashier_id === who)) for (const v of s.voids ?? []) if (inRange(v.at, period)) { count++; value += v.price * v.qty; }
  return { count, value: Math.round(value) };
}

/* ---------- Expiry ---------- */

export type ExpiryPosition = { name: string; expired: number; soon: number; next: string };
export type ExpiryBlock = { expiredItems: number; expiredPieces: number; expiredValue: number; soonItems: number; soonPieces: number; rows: { id: string; name: string; expired: number; soon: number; next: string; value: number }[] };

/** Items past their date and items going off soon, valued at cost. Only items received with a date on the delivery are known. */
export function expiryBlock(positions: Map<string, ExpiryPosition>, unitCost: Map<string, number>): ExpiryBlock {
  const rows: ExpiryBlock["rows"] = [];
  let expiredItems = 0, expiredPieces = 0, expiredValue = 0, soonItems = 0, soonPieces = 0;
  for (const [id, p] of positions) {
    if (p.expired <= 0 && p.soon <= 0) continue;
    const value = Math.round(p.expired * (unitCost.get(id) ?? 0));
    if (p.expired > 0) { expiredItems++; expiredPieces += p.expired; expiredValue += value; }
    if (p.soon > 0) { soonItems++; soonPieces += p.soon; }
    rows.push({ id, name: p.name, expired: p.expired, soon: p.soon, next: p.next, value });
  }
  rows.sort((a, b) => b.value - a.value || b.expired - a.expired || b.soon - a.soon);
  return { expiredItems, expiredPieces, expiredValue, soonItems, soonPieces, rows: rows.slice(0, 8) };
}
