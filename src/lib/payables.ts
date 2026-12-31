/**
 * Accounts payable: supplier bills (credit purchases) and supplier payments.
 * Pure helpers — balances are derived from append-only payment rows so offline
 * device merges keep every payment. All amounts are whole shillings.
 */

export type Vendor = {
  id: string;
  store_id: string;
  name: string;
  phone?: string;
  terms_days: number; // 0 = cash on delivery
  created_at: number;
  updated_at: number;
};

import type { AccountId } from "./accounts";

export type VendorPayment = {
  shift_id?: string;
  id: string;
  store_id: string;
  vendor_id: string;
  purchase_id: string;
  amount: number;
  method: "cash" | "bank";
  /** The exact account the money came out of (cash, bank, or a mobile money network); `method` keeps the older cash/bank answer. */
  account?: AccountId;
  reference?: string;
  paid_by_name?: string;
  created_at: number;
};

type BillLike = { id: string; total_cost: number; on_credit?: boolean; vendor_id?: string; date: number; due_date?: number; credit_for?: string };
/** Credit notes: negative rows of goods returned to the supplier, each reducing one bill. */
type CreditLike = { credit_for?: string; total_cost: number; on_credit?: boolean };

/** Supplier credit notes against one bill (returns / reversals of a credit GRN). */
export function creditedOn(billId: string, credits: CreditLike[] = []): number {
  return credits.filter((c) => c.on_credit && c.credit_for === billId && c.total_cost < 0).reduce((s, c) => s - Math.round(c.total_cost), 0);
}
/** A row that is a bill (not a credit note). */
export const isBill = (p: { on_credit?: boolean; total_cost: number; credit_for?: string }) => !!p.on_credit && !p.credit_for && p.total_cost > 0;

const DAY = 86_400_000;

export function paidOn(billId: string, payments: VendorPayment[]): number {
  return payments.filter((p) => p.purchase_id === billId).reduce((s, p) => s + Math.round(p.amount), 0);
}

/** Amount still owed on a supplier bill (0 for purchases paid at the time). */
export function billBalance(bill: BillLike, payments: VendorPayment[], credits: CreditLike[] = []): number {
  if (!bill.on_credit || bill.credit_for || bill.total_cost <= 0) return 0;
  return Math.max(0, Math.round(bill.total_cost) - paidOn(bill.id, payments) - creditedOn(bill.id, credits));
}

export type Aging = "paid" | "current" | "due_soon" | "overdue";

/** QuickBooks-style status: due within 3 days = due soon, past due date = overdue. */
export function agingOf(bill: BillLike, payments: VendorPayment[], now = Date.now(), credits: CreditLike[] = []): { status: Aging; daysOverdue: number } {
  if (billBalance(bill, payments, credits) === 0) return { status: "paid", daysOverdue: 0 };
  const due = bill.due_date ?? bill.date;
  if (now > due) return { status: "overdue", daysOverdue: Math.max(1, Math.floor((now - due) / DAY)) };
  if (due - now <= 3 * DAY) return { status: "due_soon", daysOverdue: 0 };
  return { status: "current", daysOverdue: 0 };
}

export function dueDate(date: number, termsDays: number): number {
  return date + Math.max(0, Math.round(termsDays)) * DAY;
}

/** A payment may never exceed what is still owed on the bill. */
export function validPayment(bill: BillLike, payments: VendorPayment[], amount: number, credits: CreditLike[] = []): boolean {
  const a = Math.round(amount);
  return a > 0 && a <= billBalance(bill, payments, credits);
}

/** What the store owes suppliers right now: total, overdue, and due within 3 days (credit notes already taken off). */
export function payableTotals(purchases: (BillLike & { total_cost: number })[], payments: VendorPayment[], now = Date.now()) {
  const t = { owed: 0, overdue: 0, overdueCount: 0, dueSoon: 0, openCount: 0 };
  for (const p of purchases) {
    if (!isBill(p)) continue;
    const balance = billBalance(p, payments, purchases);
    if (balance <= 0) continue;
    t.owed += balance; t.openCount++;
    const a = agingOf(p, payments, now, purchases).status;
    if (a === "overdue") { t.overdue += balance; t.overdueCount++; }
    if (a === "due_soon") t.dueSoon += balance;
  }
  return t;
}
