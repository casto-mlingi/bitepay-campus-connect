import { isInternalTransfer, type AccountId } from "./accounts";
export type ShiftMovement = { shift_id?: string; cash_delta?: number; bank_delta?: number; tender?: string; cash_paid?: number };
export function shiftTotals(id: string, opening: number, orders: ShiftMovement[], transactions: { shift_id?: string; order_id?: string; type: string; amount: number; tender?: string; wallet_payout?: boolean }[], outflows: { shift_id?: string; amount: number; method: string }[]) {
  let cash = opening, mobile = 0;
  for (const o of orders.filter((o) => o.shift_id === id)) { cash += o.cash_delta ?? (o.tender === "cash" ? o.cash_paid ?? 0 : 0); mobile += o.bank_delta ?? (o.tender === "mobile" ? o.cash_paid ?? 0 : 0); }
  for (const t of transactions.filter((t) => t.shift_id === id && !t.order_id)) {
    if (t.wallet_payout) cash -= t.amount;
    else if (t.type === "topup") { if (t.tender === "mobile") mobile += t.amount; else if (t.tender === "cash") cash += t.amount; }
  }
  for (const p of outflows.filter((p) => p.shift_id === id)) { if (p.method === "bank") mobile -= p.amount; else cash -= p.amount; }
  return { expected_cash: cash, expected_mobile: mobile };
}
export function validHandover(counted: number, retained: number, drop: number, mobile: number) { return [counted, retained, drop, mobile].every((n) => Number.isSafeInteger(n) && n >= 0) && counted === retained + drop; }
/** `from` and `to` keep the older cash/bank answer; `from_account` and `to_account` name the exact accounts (a mobile network counts as "bank"). */
export type FundTransfer = { id: string; store_id: string; shift_id?: string; amount: number; from: "cash" | "bank"; to?: "cash" | "bank"; from_account?: AccountId; to_account?: AccountId; created_at: number; by_name?: string };
export function transferTotals(id: string, rows: FundTransfer[]) {
  // Bank to a mobile network (or back) moves nothing in or out of the drawer.
  const delta = rows.filter((r) => r.shift_id === id && !isInternalTransfer(r)).reduce((sum, r) => sum + (r.from === "bank" ? r.amount : -r.amount), 0);
  return { cash: delta, mobile: -delta };
}
export function shiftEvidence(id: string, rows: { id: string; shift_id?: string }[]) { return rows.filter((r) => r.shift_id === id).map((r) => r.id).sort().join("|"); }
type ShiftRow = { id: string; store_id: string; cashier_id: string; opened_at: number; closed_at?: number };

/** The cashier's own open shifts in this store, newest first. Normally one; more only from before shifts followed the cashier. */
export function ownOpenShifts<S extends ShiftRow>(shifts: S[], storeId: string | null | undefined, userId: string | undefined): S[] {
  if (!storeId || !userId) return [];
  return shifts.filter((s) => s.store_id === storeId && s.cashier_id === userId && !s.closed_at).sort((a, b) => b.opened_at - a.opened_at);
}

/**
 * The shift this person is working on. It follows the cashier to any device: the cashier's own open shift wins.
 * With none of their own, a shared till keeps working as before: the open shift this device points to, even if it is a colleague's.
 */
export function pickActiveShift<S extends ShiftRow>(shifts: S[], storeId: string | null | undefined, userId: string | undefined, pointerId: string | null): S | null {
  if (!storeId) return null;
  const pointed = pointerId ? shifts.find((s) => s.id === pointerId && s.store_id === storeId && !s.closed_at) ?? null : null;
  if (pointed && userId && pointed.cashier_id === userId) return pointed;
  return ownOpenShifts(shifts, storeId, userId)[0] ?? pointed;
}

/**
 * A cashier who closes does not count or type any money. The system assumes the starting float stays in the drawer
 * and everything else goes to the safe; the manager's count later replaces this with what was really there.
 */
export function closeFigures(opening: number, expectedCash: number) {
  const expected = Math.max(0, Math.round(expectedCash));
  const retained = Math.min(Math.max(0, opening), expected);
  return { retained_float: retained, cash_drop: expected - retained };
}

/** What the manager's count means: the float stays, the rest is in the safe, and the difference is for the owner to read. */
export function countFigures(opening: number, expectedCash: number, counted: number) {
  const retained = Math.min(Math.max(0, opening), counted);
  return { retained_float: retained, cash_drop: counted - retained, cash_variance: counted - Math.round(expectedCash) };
}

export type CountableShift = { cashier_id: string; closed_at?: number; verified_close?: boolean; counted_at?: number };
/** Closed by the simple close and not counted by a manager yet. */
export const needsCount = (s: CountableShift) => !!s.closed_at && !!s.verified_close && !s.counted_at;

/** Only a supervisor or the owner counts, never the cashier of that shift; a count already made can be redone by the owner only. */
export function mayCountShift(role: string | undefined, userId: string, shift: CountableShift): { ok: true } | { ok: false; reason: string } {
  if (!shift.closed_at || !shift.verified_close) return { ok: false, reason: "This shift is not waiting for a count" };
  if (role !== "owner" && role !== "supervisor") return { ok: false, reason: "Only a manager or the owner counts the cash" };
  if (shift.cashier_id === userId) return { ok: false, reason: "You cannot count the cash of your own shift" };
  if (shift.counted_at && role !== "owner") return { ok: false, reason: "This shift was already counted. Only the owner can count again" };
  return { ok: true };
}

export function validCount(counted: number) { return Number.isSafeInteger(counted) && counted >= 0; }

/** A shift that stays open longer than this was almost certainly forgotten: it takes no new sales (while online) until it is closed. */
export const STALE_SHIFT_MS = 24 * 3_600_000;
export const isStaleShift = (s: { opened_at: number; closed_at?: number }, now = Date.now()) => !s.closed_at && now - s.opened_at >= STALE_SHIFT_MS;

type SaleRow = { store_id: string; cashier_id?: string; shift_id?: string; created_at: number; total_amount: number; is_reversal?: boolean };
/**
 * Sales this cashier rang between the shift's opening and its closing (or now) that are NOT on the shift.
 * A report only adds up what is stamped with its shift, so these would be missing from it: the report says so.
 */
export function salesOutsideShift(shift: { id: string; store_id: string; cashier_id: string; opened_at: number; closed_at?: number }, orders: SaleRow[], now = Date.now()) {
  const to = shift.closed_at ?? now;
  const rows = orders.filter((o) => o.store_id === shift.store_id && o.cashier_id === shift.cashier_id && o.shift_id !== shift.id && !o.is_reversal && o.total_amount > 0 && o.created_at >= shift.opened_at && o.created_at <= to);
  return { count: rows.length, amount: Math.round(rows.reduce((n, o) => n + o.total_amount, 0)), withoutShift: rows.filter((o) => !o.shift_id).length };
}
