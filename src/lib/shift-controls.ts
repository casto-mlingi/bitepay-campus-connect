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
export type FundTransfer = { id: string; store_id: string; shift_id?: string; amount: number; from: "cash" | "bank"; created_at: number; by_name?: string };
export function transferTotals(id: string, rows: FundTransfer[]) {
  const delta = rows.filter((r) => r.shift_id === id).reduce((sum, r) => sum + (r.from === "bank" ? r.amount : -r.amount), 0);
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
