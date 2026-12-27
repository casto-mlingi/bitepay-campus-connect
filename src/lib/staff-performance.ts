type Order = { cashier_id?: string; created_at: number; total_amount: number; is_reversal?: boolean; reversed?: boolean };
type Shift = { cashier_id: string; witness_id?: string; opened_at: number; closed_at?: number };
type Grn = { created_by: string; status: string; created_at: number; lines: unknown[]; returns?: unknown[]; deleted?: boolean };
type Row = { date: number; waste_by?: string; waste_reason?: string; counted?: number };

/** Figures for one person between two times, chosen to suit their role. */
export function staffPerformance(
  who: { id: string; name: string; role: string }, from: number, to: number,
  data: { orders: Order[]; shifts: Shift[]; grns: Grn[]; purchases: Row[] }, now = Date.now(),
): [string, string][] {
  const inside = (t: number) => t >= from && t < to;
  const num = (n: number) => Math.round(n).toLocaleString("en-US");
  const shifts = data.shifts.filter((s) => s.cashier_id === who.id && inside(s.opened_at));
  const hours = shifts.reduce((n, s) => n + Math.max(0, (s.closed_at ?? now) - s.opened_at), 0) / 3_600_000;
  const stock = data.purchases.filter((p) => p.waste_by === who.name && p.waste_reason && inside(p.date));
  if (who.role === "grn_manager") {
    const grns = data.grns.filter((g) => g.created_by === who.id && g.status !== "draft" && !g.deleted && inside(g.created_at));
    return [["GRNs received", num(grns.length)], ["Item lines received", num(grns.reduce((n, g) => n + g.lines.length, 0))],
      ["GRNs with supplier returns", num(grns.filter((g) => g.returns?.length).length)], ["Wastage entries", num(stock.filter((p) => p.counted === undefined).length)]];
  }
  const sales = data.orders.filter((o) => o.cashier_id === who.id && !o.is_reversal && !o.reversed && inside(o.created_at));
  const total = sales.reduce((n, o) => n + o.total_amount, 0);
  const selling: [string, string][] = [["Sales (TZS)", num(total)], ["Customers served", num(sales.length)], ["Average basket (TZS)", num(sales.length ? total / sales.length : 0)],
    ["Shifts worked", num(shifts.length)], ["Hours on shift", hours.toFixed(1)], ["Customers per hour", hours >= 1 ? (sales.length / hours).toFixed(1) : "—"]];
  if (who.role === "cashier") return selling;
  return [["Shifts received in handover", num(data.shifts.filter((s) => s.witness_id === who.id && inside(s.closed_at ?? s.opened_at)).length)],
    ["Stock take changes", num(stock.filter((p) => p.counted !== undefined).length)], ...selling];
}
