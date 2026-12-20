/**
 * Finance dashboard numbers for one store and one period, plus the same numbers for the period before it.
 *
 * Pure and read-only. Definitions match Finance → Income Statement and the books exactly:
 *   revenue      = sale totals minus the VAT charged (VAT is owed to TRA, not income); refunds and credit notes are
 *                  negative orders, so they net off automatically
 *   cogs         = the cost entries the page already works out (retail unit costs / hospitality batches)
 *   operating    = recorded expenses + wastage + loyalty cashback
 *   cash in/out  = money into and out of the cash drawer and bank/mobile money, read from the ledger lines
 *                  (internal cash↔bank transfers and the "opening balances" catch-up entry are left out)
 * All amounts are whole shillings.
 */
import { saleEntry, type LedgerEntry } from "./accounting";

const DAY = 86_400_000;

export type PeriodKey = "today" | "7d" | "30d" | "month" | "lastmonth" | "year" | "all";
export type Period = { key: PeriodKey; from: number; to: number; label: string };

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "lastmonth", label: "Last month" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
];

const at = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

export function presetPeriod(key: PeriodKey, now = Date.now()): Period {
  const t = new Date(now);
  const y = t.getFullYear(), m = t.getMonth(), d = t.getDate();
  const label = PERIODS.find((p) => p.key === key)!.label;
  const endToday = at(y, m, d + 1) - 1;
  switch (key) {
    case "today": return { key, label, from: at(y, m, d), to: endToday };
    case "7d": return { key, label, from: at(y, m, d - 6), to: endToday };
    case "30d": return { key, label, from: at(y, m, d - 29), to: endToday };
    case "month": return { key, label, from: at(y, m, 1), to: at(y, m + 1, 1) - 1 };
    case "lastmonth": return { key, label, from: at(y, m - 1, 1), to: at(y, m, 1) - 1 };
    case "year": return { key, label, from: at(y, 0, 1), to: at(y + 1, 0, 1) - 1 };
    default: return { key: "all", label, from: 0, to: endToday };
  }
}

/** The period of the same length straight before this one (whole months and years step back by a month / year). */
export function previousPeriod(p: Period): Period | null {
  if (p.key === "all") return null;
  const f = new Date(p.from);
  const y = f.getFullYear(), m = f.getMonth(), d = f.getDate();
  if (p.key === "month" || p.key === "lastmonth") return { key: p.key, label: "Previous month", from: at(y, m - 1, 1), to: p.from - 1 };
  if (p.key === "year") return { key: p.key, label: "Previous year", from: at(y - 1, 0, 1), to: p.from - 1 };
  const days = Math.max(1, Math.round((p.to + 1 - p.from) / DAY));
  return { key: p.key, label: p.key === "today" ? "Yesterday" : `Previous ${days} days`, from: at(y, m, d - days), to: p.from - 1 };
}

export const pctChange = (now: number, before: number): number | null =>
  before === 0 ? null : Math.round(((now - before) / Math.abs(before)) * 100);

/* ---------- Inputs ---------- */

type OrderLike = {
  id: string; created_at: number; total_amount: number; vat_amount?: number; loyalty_earned?: number;
  is_reversal?: boolean; reversed?: boolean; delivery_fee?: number; wallet_paid?: number;
  items: { product_id: string; name: string; price: number; qty: number }[];
  // everything saleEntry reads
  payment_status: "paid" | "unpaid"; cash_paid?: number; cash_delta?: number; bank_delta?: number; change_saved?: number; change_debt_settled?: number;
  tender?: "cash" | "mobile"; payments?: { amount: number; tender: "cash" | "mobile" }[]; amount_paid?: number; receipt_no?: string; customer_name?: string;
};
type Dated = { id: string; date: number; amount: number };
export type MetricsInput = {
  orders: OrderLike[];
  costEntries: Dated[];
  wasteEntries: Dated[];
  expenses: { id: string; date: number; category: string; amount: number }[];
  purchases: { date: number; total_cost: number; vat_line?: boolean }[];
  products: { id: string; category?: string }[];
  ledger: LedgerEntry[];
};

export type Bucket = { key: string; label: string; from: number; revenue: number; grossProfit: number; cashIn: number; cashOut: number };
export type Metrics = {
  revenue: number; vatCollected: number; inputVat: number; salesIncVat: number; refunds: number;
  cogs: number; grossProfit: number; marginPct: number | null;
  opex: number; opexParts: { name: string; amount: number }[]; netProfit: number;
  tickets: number; avgTicket: number; ticketTotal: number;
  paid: { cash: number; mobile: number; wallet: number; credit: number };
  cashIn: number; cashOut: number;
  buckets: Bucket[]; bucketUnit: "day" | "week" | "month";
  hourly: number[];
  topItems: { id: string; name: string; qty: number; value: number }[]; // best TOP_KEPT by value
  categories: { name: string; value: number }[];
};

/** How many best-selling items each store keeps (the screen shows 8; the extra lets stores be added together). */
const TOP_KEPT = 25;
const inRange = (t: number, p: Period) => t >= p.from && t <= p.to;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const net = (e: LedgerEntry, acct: string) => e.lines.filter((l) => l.account === acct).reduce((s, l) => s + l.debit - l.credit, 0);

/** Day buckets up to ~2 months, weeks up to ~7 months, months beyond. */
export function bucketUnitFor(p: Period, firstActivity: number): "day" | "week" | "month" {
  const from = p.key === "all" ? Math.min(firstActivity, p.to) : p.from;
  const days = (p.to + 1 - from) / DAY;
  return days <= 62 ? "day" : days <= 215 ? "week" : "month";
}
function bucketStart(ts: number, unit: "day" | "week" | "month") {
  const t = new Date(ts);
  if (unit === "month") return at(t.getFullYear(), t.getMonth(), 1);
  if (unit === "day") return at(t.getFullYear(), t.getMonth(), t.getDate());
  const back = (t.getDay() + 6) % 7; // weeks start on Monday
  return at(t.getFullYear(), t.getMonth(), t.getDate() - back);
}
function nextBucket(start: number, unit: "day" | "week" | "month") {
  const t = new Date(start);
  return unit === "month" ? at(t.getFullYear(), t.getMonth() + 1, 1) : at(t.getFullYear(), t.getMonth(), t.getDate() + (unit === "week" ? 7 : 1));
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function bucketLabel(start: number, unit: "day" | "week" | "month") {
  const t = new Date(start);
  return unit === "month" ? `${MONTHS[t.getMonth()]} ${String(t.getFullYear()).slice(2)}` : `${t.getDate()} ${MONTHS[t.getMonth()]}`;
}

/** The first date anything happened (a sale or an expense), or "now" when there is nothing yet. */
export function firstActivity(input: Pick<MetricsInput, "orders" | "expenses">): number {
  let first = Infinity;
  for (const o of input.orders) if (o.created_at > 0 && o.created_at < first) first = o.created_at;
  for (const e of input.expenses) if (e.date > 0 && e.date < first) first = e.date;
  return first;
}

/** firstOverride: the earliest activity across several stores, so their trend buckets line up when added together. */
export function financeMetrics(input: MetricsInput, period: Period, unitOverride?: "day" | "week" | "month", firstOverride?: number): Metrics {
  const orders = input.orders.filter((o) => inRange(o.created_at, period));
  const costs = input.costEntries.filter((c) => inRange(c.date, period));
  const waste = input.wasteEntries.filter((c) => inRange(c.date, period));
  const expenses = input.expenses.filter((e) => inRange(e.date, period));
  const loyalty = sum(orders.map((o) => o.loyalty_earned ?? 0));

  const revenue = sum(orders.map((o) => Math.round(o.total_amount) - Math.round(o.vat_amount ?? 0)));
  const vatCollected = sum(orders.map((o) => Math.round(o.vat_amount ?? 0)));
  const salesIncVat = sum(orders.map((o) => Math.round(o.total_amount)));
  const refunds = 0 - sum(orders.filter((o) => o.is_reversal).map((o) => Math.round(o.total_amount) - Math.round(o.vat_amount ?? 0)));
  const inputVat = sum(input.purchases.filter((p) => p.vat_line && inRange(p.date, period)).map((p) => Math.round(p.total_cost)));
  const cogs = sum(costs.map((c) => Math.round(c.amount)));
  const grossProfit = revenue - cogs;

  const byCat = new Map<string, number>();
  for (const e of expenses) byCat.set(e.category, (byCat.get(e.category) ?? 0) + Math.round(e.amount));
  const opexParts = [...byCat].map(([name, amount]) => ({ name, amount }));
  const wasteTotal = sum(waste.map((w) => Math.round(w.amount)));
  if (wasteTotal) opexParts.push({ name: "Wastage", amount: wasteTotal });
  if (loyalty) opexParts.push({ name: "Loyalty cashback", amount: Math.round(loyalty) });
  opexParts.sort((a, b) => b.amount - a.amount);
  const opex = sum(opexParts.map((p) => p.amount));

  const sales = orders.filter((o) => !o.is_reversal && !o.reversed);
  const tickets = sales.length;
  const ticketTotal = sum(sales.map((o) => o.total_amount));

  // How customers paid: read off the same ledger lines the books use.
  const paid = { cash: 0, mobile: 0, wallet: 0, credit: 0 };
  for (const o of orders) {
    const e = saleEntry(o as never);
    paid.cash += net(e, "1000");
    paid.mobile += net(e, "1010");
    paid.credit += net(e, "1100");
    paid.wallet += Math.round(o.wallet_paid ?? 0);
  }

  // Money in and out of cash + bank, from the ledger.
  const flows = input.ledger.filter((e) => e.id !== "opening" && !e.id.startsWith("transfer-") && inRange(e.date, period));
  const flow = (e: LedgerEntry) => {
    let i = 0, o = 0;
    for (const l of e.lines) if (l.account === "1000" || l.account === "1010") { i += l.debit; o += l.credit; }
    return { i, o };
  };
  let cashIn = 0, cashOut = 0;
  for (const e of flows) { const f = flow(e); cashIn += f.i; cashOut += f.o; }

  // Trend buckets.
  const first = Math.min(firstOverride ?? firstActivity(input), period.to);
  const unit = unitOverride ?? bucketUnitFor(period, first);
  const start = bucketStart(period.key === "all" ? first : period.from, unit);
  const end = Math.min(period.to, Date.now() > period.to ? period.to : Date.now());
  const buckets: Bucket[] = [];
  const index = new Map<number, Bucket>();
  for (let s = start; s <= Math.max(end, start) && buckets.length < 400; s = nextBucket(s, unit)) {
    const b: Bucket = { key: String(s), label: bucketLabel(s, unit), from: s, revenue: 0, grossProfit: 0, cashIn: 0, cashOut: 0 };
    buckets.push(b); index.set(s, b);
  }
  const into = (ts: number) => index.get(bucketStart(ts, unit));
  for (const o of orders) { const b = into(o.created_at); if (b) b.revenue += Math.round(o.total_amount) - Math.round(o.vat_amount ?? 0); }
  for (const c of costs) { const b = into(c.date); if (b) b.grossProfit -= Math.round(c.amount); }
  for (const b of buckets) b.grossProfit += b.revenue;
  for (const e of flows) { const b = into(e.date); if (b) { const f = flow(e); b.cashIn += f.i; b.cashOut += f.o; } }

  // When each sale happened, by hour of the day (sales only, refunds are not "trading hours").
  const hourly = Array.from({ length: 24 }, () => 0);
  for (const o of sales) hourly[new Date(o.created_at).getHours()] += Math.round(o.total_amount) - Math.round(o.vat_amount ?? 0);

  // Items and categories at shelf price (refunds subtract).
  const catOf = new Map(input.products.map((p) => [p.id, p.category || "Other"]));
  const items = new Map<string, { id: string; name: string; qty: number; value: number }>();
  const cats = new Map<string, number>();
  for (const o of orders) for (const i of o.items) {
    const v = Math.round(i.price * i.qty);
    const it = items.get(i.product_id) ?? { id: i.product_id, name: i.name, qty: 0, value: 0 };
    it.qty += i.qty; it.value += v; items.set(i.product_id, it);
    const c = catOf.get(i.product_id) ?? "Other";
    cats.set(c, (cats.get(c) ?? 0) + v);
  }
  const topItems = [...items.values()].filter((i) => i.value > 0).sort((a, b) => b.value - a.value).slice(0, TOP_KEPT);
  const categories = [...cats].map(([name, value]) => ({ name, value })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value);

  return {
    revenue, vatCollected, inputVat, salesIncVat, refunds, cogs, grossProfit, marginPct: revenue > 0 ? Math.round((grossProfit / revenue) * 100) : null,
    opex, opexParts, netProfit: grossProfit - opex, tickets, avgTicket: tickets ? Math.round(ticketTotal / tickets) : 0, ticketTotal,
    paid, cashIn, cashOut, buckets, bucketUnit: unit, hourly, topItems, categories,
  };
}


/**
 * Adds several stores' numbers together (all computed for the same period with the same bucket unit and start, so the
 * trend lines up bucket by bucket). Items and categories are matched by name, since each store has its own product ids.
 */
export function mergeMetrics(parts: Metrics[]): Metrics {
  if (parts.length === 1) return parts[0];
  const num = (f: (m: Metrics) => number) => sum(parts.map(f));
  const revenue = num((m) => m.revenue), grossProfit = num((m) => m.grossProfit), tickets = num((m) => m.tickets), ticketTotal = num((m) => m.ticketTotal);

  const opex = new Map<string, number>();
  for (const m of parts) for (const p of m.opexParts) opex.set(p.name, (opex.get(p.name) ?? 0) + p.amount);
  const opexParts = [...opex].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);

  const base = parts[0];
  const buckets: Bucket[] = base.buckets.map((b, i) => ({
    ...b,
    revenue: sum(parts.map((m) => m.buckets[i]?.revenue ?? 0)), grossProfit: sum(parts.map((m) => m.buckets[i]?.grossProfit ?? 0)),
    cashIn: sum(parts.map((m) => m.buckets[i]?.cashIn ?? 0)), cashOut: sum(parts.map((m) => m.buckets[i]?.cashOut ?? 0)),
  }));

  const items = new Map<string, { id: string; name: string; qty: number; value: number }>();
  for (const m of parts) for (const i of m.topItems) {
    const k = i.name.trim().toLowerCase();
    const it = items.get(k) ?? { id: k, name: i.name, qty: 0, value: 0 };
    it.qty += i.qty; it.value += i.value; items.set(k, it);
  }
  const cats = new Map<string, number>();
  for (const m of parts) for (const c of m.categories) cats.set(c.name, (cats.get(c.name) ?? 0) + c.value);

  return {
    revenue, vatCollected: num((m) => m.vatCollected), inputVat: num((m) => m.inputVat), salesIncVat: num((m) => m.salesIncVat), refunds: num((m) => m.refunds),
    cogs: num((m) => m.cogs), grossProfit, marginPct: revenue > 0 ? Math.round((grossProfit / revenue) * 100) : null,
    opex: num((m) => m.opex), opexParts, netProfit: num((m) => m.netProfit), tickets, avgTicket: tickets ? Math.round(ticketTotal / tickets) : 0, ticketTotal,
    paid: { cash: num((m) => m.paid.cash), mobile: num((m) => m.paid.mobile), wallet: num((m) => m.paid.wallet), credit: num((m) => m.paid.credit) },
    cashIn: num((m) => m.cashIn), cashOut: num((m) => m.cashOut),
    buckets, bucketUnit: base.bucketUnit,
    hourly: Array.from({ length: 24 }, (_, h) => sum(parts.map((m) => m.hourly[h]))),
    // Each store keeps its best TOP_KEPT items; the combined list is built from those (an item outside every store's best 25 cannot reach the top 8).
    topItems: [...items.values()].sort((a, b) => b.value - a.value).slice(0, TOP_KEPT),
    categories: [...cats].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
  };
}

/* ---------- Things that need the owner's attention ---------- */

export type Alert = { level: "danger" | "warn" | "info"; text: string; to?: "payables" | "receivables" | "inventory" | "shift" | "expenses" };

export function financeAlerts(x: {
  overdueBills: number; overdueBillCount: number; lateReceivables: number; lateReceivableCount: number; lowStock: number; outOfStock: number;
  netProfit: number; revenue: number; shiftVariance: number; shiftVarianceCount: number; unpaidOnline: number; format: (n: number) => string;
}): Alert[] {
  const out: Alert[] = [];
  if (x.overdueBills > 0) out.push({ level: "danger", to: "payables", text: `${x.overdueBillCount} supplier bill${x.overdueBillCount === 1 ? "" : "s"} overdue: ${x.format(x.overdueBills)}` });
  if (x.lateReceivables > 0) out.push({ level: "warn", to: "receivables", text: `${x.format(x.lateReceivables)} owed by ${x.lateReceivableCount} customer item${x.lateReceivableCount === 1 ? "" : "s"} is past its due date` });
  if (x.outOfStock > 0) out.push({ level: "warn", to: "inventory", text: `${x.outOfStock} item${x.outOfStock === 1 ? "" : "s"} out of stock` });
  if (x.lowStock > 0) out.push({ level: "info", to: "inventory", text: `${x.lowStock} item${x.lowStock === 1 ? "" : "s"} running low` });
  if (x.shiftVarianceCount > 0) out.push({ level: "warn", to: "shift", text: `${x.shiftVarianceCount} shift${x.shiftVarianceCount === 1 ? "" : "s"} closed with a cash difference (net ${x.format(x.shiftVariance)})` });
  if (x.revenue > 0 && x.netProfit < 0) out.push({ level: "danger", to: "expenses", text: `Costs are higher than sales in this period: net ${x.format(x.netProfit)}` });
  if (x.unpaidOnline > 0) out.push({ level: "info", text: `${x.unpaidOnline} online order${x.unpaidOnline === 1 ? "" : "s"} waiting for payment` });
  return out;
}

/** Rows of a plain CSV for the period: one line per bucket, so the owner can open it in Excel. */
export type BranchRow = { name: string; revenue: number; grossProfit: number; netProfit: number; tickets: number; cashIn: number; cashOut: number };
export function metricsCsv(m: Metrics, periodLabel: string, branches?: BranchRow[]): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const lines: (string | number)[][] = [
    ["Finance summary", periodLabel],
    [], ["Measure", "TZS"],
    ["Sales (without VAT)", m.revenue], ["VAT collected", m.vatCollected], ["Sales including VAT", m.salesIncVat], ["Refunds and credit notes", m.refunds],
    ["Cost of goods sold", m.cogs], ["Gross profit", m.grossProfit], ...m.opexParts.map((p) => [`Operating: ${p.name}`, p.amount]), ["Operating costs", m.opex], ["Net profit", m.netProfit],
    ["VAT claimable on purchases", m.inputVat], ["Money in", m.cashIn], ["Money out", m.cashOut],
    [], [`By ${m.bucketUnit}`, "Sales", "Gross profit", "Money in", "Money out"],
    ...m.buckets.map((b) => [b.label, b.revenue, b.grossProfit, b.cashIn, b.cashOut]),
    ...(branches && branches.length > 1 ? [[], ["By store", "Sales", "Gross profit", "Net profit", "Orders", "Money in", "Money out"], ...branches.map((b) => [b.name, b.revenue, b.grossProfit, b.netProfit, b.tickets, b.cashIn, b.cashOut])] : []),
  ];
  return lines.map((r) => r.map(q).join(",")).join("\n");
}
