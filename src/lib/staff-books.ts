import { staffDebtBalances, type StaffDebtPayment } from "./staff-debts";

/** Wastage and stock-take differences at cost. A negative amount is stock found again. */
export function stockLosses(
  purchases: { id: string; date: number; qty: number; total_cost: number; product_id?: string; waste_reason?: string; loss_value?: number }[],
  /** Rows whose money value the owner cleared (loss-clear): the stock stays, the loss or gain no longer counts. */
  cleared?: ReadonlySet<string>,
) {
  const unit = (id?: string) => {
    const bought = purchases.filter((p) => p.product_id === id && !p.waste_reason && p.qty > 0);
    const qty = bought.reduce((n, p) => n + p.qty, 0);
    return qty ? bought.reduce((n, p) => n + p.total_cost, 0) / qty : 0;
  };
  return purchases.filter((p) => p.waste_reason && !cleared?.has(p.id)).map((p) => ({ id: p.id, date: p.date, amount: p.loss_value ?? Math.round(-p.qty * unit(p.product_id)) })).filter((e) => e.amount);
}

/** Salary held back against a debt is still salary; a cleared debt is a loss. */
export function debtCosts(payments: StaffDebtPayment[]) {
  return payments.filter((p) => p.method !== "cash").map((p) => ({ id: p.id, date: p.created_at, category: p.method === "salary" ? "Labor" : "Staff debts cleared", amount: p.amount }));
}

/** Ledger moves in and out of "Staff debts" (1110). Staff credit sales are booked by the sale itself. */
export function debtMoves(shifts: Parameters<typeof staffDebtBalances>[0], payments: StaffDebtPayment[]) {
  const moves: { id: string; date: number; memo: string; debit: "1110" | "1000" | "6000"; credit: "1000" | "1200" | "1110"; amount: number }[] = [];
  let n = 0;
  for (const r of staffDebtBalances(shifts, []).values()) for (const i of r.incidents)
    moves.push({ id: `staffdebt-${i.shift_id}-${n++}`, date: i.date, memo: `Staff debt · ${i.item}`, debit: "1110", credit: i.item === "Cash short in drawer" ? "1000" : "1200", amount: i.amount });
  for (const p of payments)
    moves.push({ id: `staffpay-${p.id}`, date: p.created_at, memo: p.method === "cash" ? "Staff debt paid" : p.method === "salary" ? "Staff debt taken from salary" : "Staff debt cleared", debit: p.method === "cash" ? "1000" : "6000", credit: "1110", amount: p.amount });
  return moves;
}
