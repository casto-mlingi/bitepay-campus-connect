type Order = { cashier_id?: string; created_at: number; total_amount: number; is_reversal?: boolean };
type Shift = { cashier_id: string; closed_at?: number; opened_at: number; cash_variance?: number; not_counted?: boolean; voids?: { price: number; qty: number; at: number }[] };

/** Cash differences, voids and returns for one person between two times. */
export function accountability(id: string, from: number, to: number, orders: Order[], shifts: Shift[]) {
  const inside = (t: number) => t >= from && t < to;
  const own = shifts.filter((s) => s.cashier_id === id);
  const closed = own.filter((s) => s.closed_at && inside(s.closed_at));
  const short = closed.filter((s) => (s.cash_variance ?? 0) < 0), over = closed.filter((s) => (s.cash_variance ?? 0) > 0);
  const voids = own.flatMap((s) => s.voids ?? []).filter((v) => inside(v.at));
  const handled = orders.filter((o) => o.cashier_id === id && inside(o.created_at));
  const sold = handled.filter((o) => !o.is_reversal).reduce((n, o) => n + o.total_amount, 0);
  const returns = handled.filter((o) => o.is_reversal);
  const sum = (list: Shift[]) => list.reduce((n, s) => n + Math.abs(s.cash_variance ?? 0), 0);
  const voidValue = voids.reduce((n, v) => n + v.price * v.qty, 0), returnValue = -returns.reduce((n, o) => n + o.total_amount, 0);
  return {
    closedShifts: closed.length, shortCount: short.length, shortValue: sum(short), overCount: over.length, overValue: sum(over),
    voidCount: voids.length, voidValue, voidRate: sold > 0 ? (voidValue / sold) * 100 : null,
    returnCount: returns.length, returnValue, returnRate: sold > 0 ? (returnValue / sold) * 100 : null,
  };
}
