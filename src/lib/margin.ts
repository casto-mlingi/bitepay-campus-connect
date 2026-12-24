export type MarginPolicy = { critical: number; target: number; watch: number; categories: Record<string, number> };
export const DEFAULT_POLICY: MarginPolicy = { critical: 10, target: 20, watch: 30, categories: {} };
export type MarginException = { min: number; reason: string; by: string; at: number; review: string };

type Line = { product_id: string; name: string; price: number; qty: number; tax_code?: string };
type Sale = { items: Line[]; total_amount: number; vat_amount?: number; delivery_fee?: number; cost_amount?: number; created_at: number };
export type Totals = { id: string; name: string; qty: number; revenue: number; cost: number };

/**
 * Per-product revenue (after discounts, without VAT) and cost from each sale's saved cost.
 * A sale stores one cost, so with several items it is shared in proportion to their average cost.
 */
export function productTotals(orders: Sale[], from: number, to: number, unitCost: (id: string) => number) {
  const out = new Map<string, Totals>();
  for (const o of orders) {
    if (o.created_at < from || o.created_at >= to) continue;
    const net = o.total_amount - (o.delivery_fee ?? 0) - (o.vat_amount ?? 0);
    const sales = o.items.map((i) => (i.price * i.qty) / (o.vat_amount && i.tax_code === "A" ? 1.18 : 1));
    const costs = o.items.map((i) => unitCost(i.product_id) * i.qty);
    const salesSum = sales.reduce((a, b) => a + b, 0), costSum = costs.reduce((a, b) => a + b, 0);
    const saved = o.cost_amount ?? costSum;
    o.items.forEach((i, n) => {
      const row = out.get(i.product_id) ?? { id: i.product_id, name: i.name, qty: 0, revenue: 0, cost: 0 };
      const share = salesSum ? sales[n] / salesSum : 0;
      row.qty += i.qty;
      row.revenue += net * share;
      row.cost += saved * (costSum ? costs[n] / costSum : share);
      out.set(i.product_id, row);
    });
  }
  return out;
}

export type Status = "Loss" | "Critical" | "Below target" | "Watch" | "Approved" | "Acceptable";

/** A current approval wins over the category target, which wins over the global one. */
export function judge(revenue: number, cost: number, category: string, policy: MarginPolicy, exception?: MarginException, today = new Date().toLocaleDateString("en-CA")) {
  const profit = revenue - cost;
  const margin = revenue > 0 ? (profit / revenue) * 100 : profit < 0 ? -100 : 0;
  const approved = !!exception && exception.review >= today;
  const expected = approved ? exception.min : policy.categories[category] ?? policy.target;
  const status: Status = profit < 0 ? "Loss"
    : approved ? (margin >= expected ? "Approved" : "Below target")
    : margin < Math.min(policy.critical, expected) ? "Critical"
    : margin < expected ? "Below target"
    : margin < policy.watch ? "Watch" : "Acceptable";
  return { profit, margin, expected, status, expired: !!exception && !approved };
}
