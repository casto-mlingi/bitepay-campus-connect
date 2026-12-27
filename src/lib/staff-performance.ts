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

/** The same days of this month and of each of the three months before, newest first. */
export function monthWindows(now = Date.now()): [number, number][] {
  const d = new Date(now);
  return [0, 1, 2, 3].map((back) => {
    const y = d.getFullYear(), m = d.getMonth() - back;
    const days = new Date(y, m + 1, 0).getDate();
    const end = back ? new Date(y, m, Math.min(d.getDate(), days), d.getHours(), d.getMinutes()).getTime() : now + 1;
    return [new Date(y, m, 1).getTime(), end];
  });
}

/** This month against the average of earlier months. Months before the person joined are left out. */
export function progress(who: Parameters<typeof staffPerformance>[0], data: Parameters<typeof staffPerformance>[3], joined = 0, now = Date.now()) {
  const [current, ...earlier] = monthWindows(now);
  const figures = ([from, to]: [number, number]) => staffPerformance(who, from, to, data, to).map(([label, v]): [string, number | null] => [label, v === "—" ? null : Number(v.replace(/,/g, ""))]);
  const past = earlier.filter(([, to]) => to > joined).map(figures);
  return figures(current).map(([label, value], i) => {
    const values = past.map((p) => p[i][1]).filter((v): v is number => v !== null);
    const average = values.length && values.some((v) => v > 0) ? values.reduce((a, b) => a + b, 0) / values.length : null;
    return { label, value, average, change: value !== null && average ? ((value - average) / average) * 100 : null };
  });
}
