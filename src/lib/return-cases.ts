import { isAccountId, methodOf, type AccountId } from "./accounts";
import type { Order } from "./store";

/**
 * Customer returns that need a second look.
 *
 * A normal return (customer changed mind, wrong item, overcharged) goes straight back on the shelf.
 * Anything else (damaged, expired, doubtful) is HELD: the refund is paid, but the goods stay out of stock until the
 * GRN manager inspects them and decides: restock, send back to the supplier, or write off as a loss.
 *
 * Nothing here is a mutable balance. A held line is a credit-note line with `held: true`; the decision is an
 * append-only record with a fixed id, so the first decision wins and two devices can never double-count.
 */

export const RETURN_REASONS = ["Customer changed mind", "Wrong item", "Overcharged", "Damaged or faulty", "Expired", "Other"] as const;
export const LOSS_REASONS = ["Expired", "Damaged or spoiled", "Opened or used", "Not our product", "Other"] as const;

/** Reasons where an unopened item is simply put back on the shelf. */
const SHELF_REASONS: ReadonlySet<string> = new Set(["Customer changed mind", "Wrong item", "Overcharged"]);

/** "shelf": back in stock now. "inspect": held for the GRN manager. */
export function routeReturn(reason: string, doubtful: boolean): "shelf" | "inspect" {
  return SHELF_REASONS.has(reason) && !doubtful ? "shelf" : "inspect";
}

export type ReturnCase = {
  id: string;
  store_id: string;
  /** The credit note. */
  order_id: string;
  receipt_no: string;
  /** The sale it came back from. */
  sale_id?: string;
  product_id: string;
  name: string;
  qty: number;
  /** Selling price per unit that was refunded. */
  price: number;
  /** Cost per unit when it came back. */
  unit_cost: number;
  reason: string;
  date: number;
  by_name?: string;
};

export type ReturnDecision = {
  kind: "decision";
  /** rd:<case id>: one decision per case. */
  id: string;
  store_id: string;
  case_id: string;
  order_id: string;
  product_id: string;
  name: string;
  unit_cost: number;
  reason: string;
  restock_qty: number;
  supplier_qty: number;
  writeoff_qty: number;
  supplier?: string;
  expected_credit?: number;
  loss_reason?: string;
  note?: string;
  /** Day the goods went back on the shelf. */
  restock_date: number;
  date: number;
  by_id: string;
  by_name: string;
  created_at: number;
};

export type ReturnSettlement = {
  kind: "settlement";
  /** rs:<case id>: one answer from the supplier per case. */
  id: string;
  store_id: string;
  case_id: string;
  supplier: string;
  outcome: "credited" | "refused";
  /** Money the supplier gave back. 0 when refused. */
  amount: number;
  method: "cash" | "bank";
  /** The exact account that received the money (a mobile network is "bank" in `method`). */
  account?: AccountId;
  /** Shift whose drawer took the cash (cash credits only), so the shift count stays right. */
  shift_id?: string;
  date: number;
  note?: string;
  by_id: string;
  by_name: string;
  created_at: number;
};

export type ReturnRecord = ReturnDecision | ReturnSettlement;

const EPS = 1e-6;
const q3 = (n: number) => Math.round(n * 1000) / 1000;
const day = (t: number) => new Date(new Date(t).toDateString()).getTime();

export const caseId = (orderId: string, index: number) => `${orderId}:${index}`;

/** Every held return line, oldest first. Derived from the credit notes, so there is no second list to keep in step. */
export function returnCases(orders: Order[]): ReturnCase[] {
  const out: ReturnCase[] = [];
  for (const o of orders) {
    if (!o.is_reversal) continue;
    o.items.forEach((i, idx) => {
      if (!i.held || !(i.qty < 0)) return;
      out.push({
        id: caseId(o.id, idx), store_id: o.store_id, order_id: o.id, receipt_no: o.receipt_no ?? o.id, sale_id: o.reversal_of,
        product_id: i.product_id, name: i.name, qty: -i.qty, price: i.price, unit_cost: i.unit_cost ?? 0,
        reason: i.return_reason ?? o.cancel_reason ?? "Other", date: o.created_at, by_name: o.cashier_name,
      });
    });
  }
  return out.sort((a, b) => a.date - b.date || a.id.localeCompare(b.id));
}

const decisions = (records: ReturnRecord[]) => records.filter((r): r is ReturnDecision => r.kind === "decision");
const settlements = (records: ReturnRecord[]) => records.filter((r): r is ReturnSettlement => r.kind === "settlement");

/** First decision per case wins (a repeat from a second device is ignored). */
export function decisionByCase(records: ReturnRecord[]): Map<string, ReturnDecision> {
  const out = new Map<string, ReturnDecision>();
  for (const d of [...decisions(records)].sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id))) if (!out.has(d.case_id)) out.set(d.case_id, d);
  return out;
}

export function settlementByCase(records: ReturnRecord[]): Map<string, ReturnSettlement> {
  const out = new Map<string, ReturnSettlement>();
  for (const s of [...settlements(records)].sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id))) if (!out.has(s.case_id)) out.set(s.case_id, s);
  return out;
}

/** Returns still waiting for the GRN manager. */
export function openCases(cases: ReturnCase[], records: ReturnRecord[]): ReturnCase[] {
  const done = decisionByCase(records);
  return cases.filter((c) => !done.has(c.id));
}

/** Goods sitting in the inspection area: out of stock, but still ours, so they stay in the inventory value. */
export function heldStock(cases: ReturnCase[], records: ReturnRecord[]) {
  const qty = new Map<string, number>();
  let value = 0, count = 0;
  for (const c of openCases(cases, records)) {
    qty.set(c.product_id, q3((qty.get(c.product_id) ?? 0) + c.qty));
    value += c.qty * c.unit_cost;
    count++;
  }
  return { qty, value: Math.round(value), count };
}

/** Quantity put back on the shelf by inspection, per product. Added to stock. */
export function restockedMap(records: ReturnRecord[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of decisionByCase(records).values()) if (d.restock_qty > 0) out.set(d.product_id, q3((out.get(d.product_id) ?? 0) + d.restock_qty));
  return out;
}

export type DecisionInput = {
  restock_qty: number;
  supplier_qty: number;
  writeoff_qty: number;
  supplier?: string;
  expected_credit?: number;
  loss_reason?: string;
  note?: string;
  /** Day it goes back on the shelf. Today by default; never in the future. */
  restock_date?: number;
};

export function buildDecision(c: ReturnCase, input: DecisionInput, by: { id: string; name: string }, now: number): { ok: true; record: ReturnDecision } | { ok: false; reason: string } {
  const restock = q3(input.restock_qty), supplier = q3(input.supplier_qty), loss = q3(input.writeoff_qty);
  if (![restock, supplier, loss].every((n) => Number.isFinite(n) && n >= 0)) return { ok: false, reason: "Quantities cannot be negative" };
  if (Math.abs(restock + supplier + loss - c.qty) > EPS) return { ok: false, reason: `Share all ${c.qty} between shelf, supplier and loss` };
  if (supplier > 0 && !input.supplier?.trim()) return { ok: false, reason: "Choose the supplier" };
  if (loss > 0 && !input.loss_reason?.trim()) return { ok: false, reason: "Say why it is a loss" };
  const credit = input.expected_credit;
  if (credit != null && (!Number.isFinite(credit) || credit < 0)) return { ok: false, reason: "Expected credit cannot be negative" };
  const date = input.restock_date ?? day(now);
  if (restock > 0 && (date > day(now) || date < day(c.date))) return { ok: false, reason: date > day(now) ? "The shelf date cannot be in the future" : "The shelf date cannot be before the return" };
  return {
    ok: true,
    record: {
      kind: "decision", id: `rd:${c.id}`, store_id: c.store_id, case_id: c.id, order_id: c.order_id, product_id: c.product_id, name: c.name,
      unit_cost: c.unit_cost, reason: c.reason, restock_qty: restock, supplier_qty: supplier, writeoff_qty: loss,
      supplier: supplier > 0 ? input.supplier!.trim() : undefined,
      expected_credit: supplier > 0 && credit != null ? Math.round(credit) : undefined,
      loss_reason: loss > 0 ? input.loss_reason!.trim() : undefined,
      note: input.note?.trim() || undefined,
      restock_date: restock > 0 ? date : day(now), date: now, by_id: by.id, by_name: by.name, created_at: now,
    },
  };
}

export type SettlementInput = { outcome: "credited" | "refused"; amount: number; method: "cash" | "bank"; account?: AccountId; note?: string; shift_id?: string };

export function buildSettlement(d: ReturnDecision, input: SettlementInput, by: { id: string; name: string }, now: number): { ok: true; record: ReturnSettlement } | { ok: false; reason: string } {
  if (!(d.supplier_qty > 0) || !d.supplier) return { ok: false, reason: "Nothing was sent to a supplier" };
  const amount = input.outcome === "refused" ? 0 : Math.round(input.amount);
  if (input.outcome === "credited" && !(amount > 0)) return { ok: false, reason: "Enter the money the supplier gave back" };
  const account: AccountId = input.account && isAccountId(input.account) ? input.account : input.method;
  const method = methodOf(account);
  return {
    ok: true,
    record: {
      kind: "settlement", id: `rs:${d.case_id}`, store_id: d.store_id, case_id: d.case_id, supplier: d.supplier, outcome: input.outcome,
      amount, method, ...(amount > 0 ? { account } : {}), shift_id: amount > 0 && method === "cash" ? input.shift_id : undefined,
      date: now, note: input.note?.trim() || undefined, by_id: by.id, by_name: by.name, created_at: now,
    },
  };
}

/** Prefix of ledger entries that are money coming back from a supplier (they are cash, not stock). */
export const RECOVERY_PREFIX = "retrec-";

export type LossEntry = { id: string; date: number; amount: number; memo: string };

/**
 * Loss entries at cost: goods written off, goods sent to a supplier (a loss until the supplier pays), and the money
 * a supplier gave back (negative). Same shape as the other waste entries, so dashboards and the income statement pick them up.
 */
export function returnLossEntries(records: ReturnRecord[]): LossEntry[] {
  const out: LossEntry[] = [];
  const first = decisionByCase(records);
  for (const d of first.values()) {
    const lost = Math.round(d.writeoff_qty * d.unit_cost), sent = Math.round(d.supplier_qty * d.unit_cost);
    if (lost) out.push({ id: `retloss-${d.id}-w`, date: d.date, amount: lost, memo: `Returned goods lost · ${d.name}${d.loss_reason ? ` (${d.loss_reason})` : ""}` });
    if (sent) out.push({ id: `retloss-${d.id}-s`, date: d.date, amount: sent, memo: `Returned goods sent to ${d.supplier ?? "supplier"} · ${d.name}` });
  }
  for (const s of settlementByCase(records).values()) {
    const d = first.get(s.case_id);
    if (d && s.amount > 0) out.push({ id: `${RECOVERY_PREFIX}${s.id}`, date: s.date, amount: -s.amount, memo: `Supplier credit · ${d.name}` });
  }
  return out;
}

/** Supplier money coming in: Dr cash or bank, Cr Expenses (it cancels the loss booked when the goods were sent). */
export function recoveryMoves(records: ReturnRecord[]) {
  const first = decisionByCase(records);
  return [...settlementByCase(records).values()].filter((s) => s.amount > 0 && first.has(s.case_id)).map((s) => ({
    id: `${RECOVERY_PREFIX}${s.id}`, date: s.date, memo: `Supplier credit for returned goods · ${s.supplier}`,
    debit: (s.method === "bank" ? "1010" : "1000") as "1010" | "1000", credit: "6000" as const, amount: s.amount,
  }));
}

// ---------------------------------------------------------------- report

export type CaseStatus = "waiting" | "restocked" | "supplier" | "claim-open" | "credited" | "refused" | "lost" | "split";

/** Where a held return stands. */
export function caseStatus(d?: ReturnDecision, s?: ReturnSettlement): CaseStatus {
  if (!d) return "waiting";
  const kinds = [d.restock_qty, d.supplier_qty, d.writeoff_qty].filter((n) => n > 0).length;
  return kinds > 1 ? "split" : d.restock_qty > 0 ? "restocked" : d.writeoff_qty > 0 ? "lost" : !s ? "claim-open" : s.outcome;
}

export type RecentReturn = {
  key: string;
  order_id: string;
  receipt_no: string;
  date: number;
  name: string;
  qty: number;
  reason: string;
  refund: number;
  /** false: went straight back on the shelf. true: held for inspection. */
  held: boolean;
  status: CaseStatus | "shelf";
  decision?: ReturnDecision;
  settlement?: ReturnSettlement;
  /** Money lost on this line, as the books have it. 0 for shelf returns and goods still waiting. */
  loss: number;
};

/** The latest returned lines with where each one stands, newest first. Old credit notes without a reason are left out. */
export function recentReturns(orders: Order[], records: ReturnRecord[], limit = 10): RecentReturn[] {
  const dec = decisionByCase(records), set = settlementByCase(records);
  const out: RecentReturn[] = [];
  for (const o of [...orders].filter((x) => x.is_reversal).sort((a, b) => b.created_at - a.created_at)) {
    o.items.forEach((i, idx) => {
      if (!(i.qty < 0) || !(i.held || i.return_reason)) return;
      const id = caseId(o.id, idx), d = i.held ? dec.get(id) : undefined, s = i.held ? set.get(id) : undefined;
      const loss = d ? Math.round(d.writeoff_qty * d.unit_cost) + Math.round(d.supplier_qty * d.unit_cost) - (s?.amount ?? 0) : 0;
      out.push({
        key: id, order_id: o.id, receipt_no: o.receipt_no ?? o.id, date: o.created_at, name: i.name, qty: -i.qty, reason: i.return_reason ?? o.cancel_reason ?? "Other",
        refund: Math.round(i.price * -i.qty), held: !!i.held, status: i.held ? caseStatus(d, s) : "shelf", decision: d, settlement: s, loss,
      });
    });
  }
  return out.sort((a, b) => b.date - a.date || a.key.localeCompare(b.key)).slice(0, limit);
}

export type ReportRow = {
  case: ReturnCase;
  status: CaseStatus;
  decision?: ReturnDecision;
  settlement?: ReturnSettlement;
  /** Refund value of this line (price × qty). */
  refund: number;
  /** Money lost on this line, as the books have it. */
  loss: number;
  /** Money a supplier gave back. */
  recovered: number;
};

export type ReturnsReport = {
  rows: ReportRow[];
  /** Normal returns: straight back on the shelf. */
  shelf: { lines: number; qty: number; refund: number };
  /** Everything that was held for inspection. */
  held: { lines: number; qty: number; refund: number };
  waiting: { lines: number; value: number };
  restocked: { qty: number; value: number };
  /** At cost. `awaiting` is the part no supplier has answered yet. */
  supplier: { sent: number; credited: number; refused: number; awaiting: number };
  writtenOff: { qty: number; value: number };
  /** What the business lost on returned goods, as the books show it. */
  netLoss: number;
  byReason: { reason: string; lines: number; qty: number; refund: number; loss: number }[];
  byProduct: { product_id: string; name: string; qty: number; refund: number; loss: number }[];
};

export function returnsReport(orders: Order[], records: ReturnRecord[], from: number, to: number): ReturnsReport {
  const cases = returnCases(orders).filter((c) => c.date >= from && c.date < to);
  const dec = decisionByCase(records), set = settlementByCase(records);

  const rows: ReportRow[] = cases.map((c) => {
    const d = dec.get(c.id), s = set.get(c.id);
    const loss = d ? Math.round(d.writeoff_qty * d.unit_cost) + Math.round(d.supplier_qty * d.unit_cost) - (s?.amount ?? 0) : 0;
    const status = caseStatus(d, s);
    return { case: c, status, decision: d, settlement: s, refund: Math.round(c.price * c.qty), loss, recovered: s?.amount ?? 0 };
  });

  const shelf = { lines: 0, qty: 0, refund: 0 };
  for (const o of orders) {
    if (!o.is_reversal || o.created_at < from || o.created_at >= to) continue;
    for (const i of o.items) if (i.qty < 0 && !i.held && !i.damaged && i.return_reason) { shelf.lines++; shelf.qty = q3(shelf.qty + -i.qty); shelf.refund += Math.round(i.price * -i.qty); }
  }

  const held = { lines: rows.length, qty: q3(rows.reduce((n, r) => n + r.case.qty, 0)), refund: rows.reduce((n, r) => n + r.refund, 0) };
  const waiting = { lines: 0, value: 0 };
  const restocked = { qty: 0, value: 0 };
  const supplier = { sent: 0, credited: 0, refused: 0, awaiting: 0 };
  const writtenOff = { qty: 0, value: 0 };
  for (const r of rows) {
    const d = r.decision;
    if (!d) { waiting.lines++; waiting.value += Math.round(r.case.qty * r.case.unit_cost); continue; }
    restocked.qty = q3(restocked.qty + d.restock_qty); restocked.value += Math.round(d.restock_qty * d.unit_cost);
    writtenOff.qty = q3(writtenOff.qty + d.writeoff_qty); writtenOff.value += Math.round(d.writeoff_qty * d.unit_cost);
    const sent = Math.round(d.supplier_qty * d.unit_cost);
    supplier.sent += sent;
    if (!r.settlement) supplier.awaiting += sent;
    else if (r.settlement.outcome === "credited") supplier.credited += r.settlement.amount;
    else supplier.refused += sent;
  }
  const netLoss = rows.reduce((n, r) => n + r.loss, 0);

  const reasons = new Map<string, { reason: string; lines: number; qty: number; refund: number; loss: number }>();
  const products = new Map<string, { product_id: string; name: string; qty: number; refund: number; loss: number }>();
  for (const r of rows) {
    const a = reasons.get(r.case.reason) ?? { reason: r.case.reason, lines: 0, qty: 0, refund: 0, loss: 0 };
    a.lines++; a.qty = q3(a.qty + r.case.qty); a.refund += r.refund; a.loss += r.loss; reasons.set(r.case.reason, a);
    const p = products.get(r.case.product_id) ?? { product_id: r.case.product_id, name: r.case.name, qty: 0, refund: 0, loss: 0 };
    p.qty = q3(p.qty + r.case.qty); p.refund += r.refund; p.loss += r.loss; products.set(r.case.product_id, p);
  }
  return {
    rows, shelf, held, waiting, restocked, supplier, writtenOff, netLoss,
    byReason: [...reasons.values()].sort((a, b) => b.loss - a.loss || b.refund - a.refund),
    byProduct: [...products.values()].sort((a, b) => b.loss - a.loss || b.refund - a.refund),
  };
}

/** Cash that suppliers paid into a drawer, in the same shape as rider handovers, for the shift count. */
export function settlementCash(records: ReturnRecord[]) {
  return settlements(records).filter((s) => s.shift_id && s.amount > 0 && s.method === "cash").map((s) => ({ id: s.id, shift_id: s.shift_id, cash_delta: s.amount, bank_delta: 0 }));
}

export type PurchaseSource = { supplier: string; vendor_id?: string; unit_cost: number; date: number; invoice_no?: string };
type PurchaseRow = { product_id?: string; supplier?: string; vendor_id?: string; qty: number; total_cost: number; date: number; waste_reason?: string; invoice_no?: string };

/**
 * Who we bought a product from and what we paid each time, newest supplier first, one row per supplier (their latest price).
 * This is what the GRN manager claims back when goods go to a supplier.
 */
export function purchaseSources(productId: string, purchases: PurchaseRow[], limit = 3): PurchaseSource[] {
  const latest = new Map<string, PurchaseSource>();
  for (const p of [...purchases].sort((a, b) => b.date - a.date)) {
    if (p.product_id !== productId || p.waste_reason || !(p.qty > 0) || !p.supplier?.trim()) continue;
    const key = p.vendor_id ?? p.supplier.trim().toLowerCase();
    if (!latest.has(key)) latest.set(key, { supplier: p.supplier.trim(), vendor_id: p.vendor_id, unit_cost: Math.round((p.total_cost / p.qty) * 100) / 100, date: p.date, invoice_no: p.invoice_no });
  }
  return [...latest.values()].slice(0, limit);
}
