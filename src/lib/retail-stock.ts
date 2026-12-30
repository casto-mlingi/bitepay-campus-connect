export const TRADE_UNITS = ["pcs", "packet", "kg", "liters", "bag", "box", "carton", "crate", "bale", "meter", "jerrican"] as const;
export type TradeUnit = typeof TRADE_UNITS[number];
type ProductStock = { id: string; opening_stock?: number; cost_price?: number };
type PurchaseStock = { product_id?: string; qty: number; total_cost: number; waste_reason?: string };
type SaleStock = { items: { product_id: string; qty: number; damaged?: boolean; held?: boolean }[] };
/**
 * Immutable purchases and signed sale/refund quantities survive device union merges.
 * Returned goods held for inspection are not counted until the GRN manager restocks them (`restocked`: product id to quantity).
 */
export function retailStock(product: ProductStock, purchases: PurchaseStock[], orders: SaleStock[], restocked?: ReadonlyMap<string, number>) {
  const received = purchases.filter((p) => p.product_id === product.id).reduce((n, p) => n + p.qty, 0);
  const sold = orders.reduce((n, o) => n + o.items.filter((i) => i.product_id === product.id && !i.damaged && !i.held).reduce((s, i) => s + i.qty, 0), 0);
  return Math.max(0, (product.opening_stock ?? 0) + received + (restocked?.get(product.id) ?? 0) - sold);
}
export function retailUnitCost(product: ProductStock, purchases: PurchaseStock[]) {
  const receipts = purchases.filter((p) => p.product_id === product.id && !p.waste_reason);
  const qty = (product.opening_stock ?? 0) + receipts.reduce((n, p) => n + p.qty, 0);
  const value = (product.opening_stock ?? 0) * (product.cost_price ?? 0) + receipts.reduce((n, p) => n + p.total_cost, 0);
  return qty > 0 ? value / qty : product.cost_price ?? 0;
}
/** One pass over purchases and sales for every product at once; same result as retailStock per product. */
export function retailStockMap(products: ProductStock[], purchases: PurchaseStock[], orders: SaleStock[], restocked?: ReadonlyMap<string, number>): Map<string, number> {
  const received = new Map<string, number>();
  for (const p of purchases) if (p.product_id) received.set(p.product_id, (received.get(p.product_id) ?? 0) + p.qty);
  const sold = new Map<string, number>();
  for (const o of orders) for (const i of o.items) if (!i.damaged && !i.held) sold.set(i.product_id, (sold.get(i.product_id) ?? 0) + i.qty);
  const out = new Map<string, number>();
  for (const p of products) out.set(p.id, Math.max(0, (p.opening_stock ?? 0) + (received.get(p.id) ?? 0) + (restocked?.get(p.id) ?? 0) - (sold.get(p.id) ?? 0)));
  return out;
}
/** One pass average cost for every product at once; same result as retailUnitCost per product. */
export function retailUnitCostMap(products: ProductStock[], purchases: PurchaseStock[]): Map<string, number> {
  const qty = new Map<string, number>(), value = new Map<string, number>();
  for (const p of purchases) if (p.product_id && !p.waste_reason) { qty.set(p.product_id, (qty.get(p.product_id) ?? 0) + p.qty); value.set(p.product_id, (value.get(p.product_id) ?? 0) + p.total_cost); }
  const out = new Map<string, number>();
  for (const p of products) {
    const q = (p.opening_stock ?? 0) + (qty.get(p.id) ?? 0);
    const v = (p.opening_stock ?? 0) * (p.cost_price ?? 0) + (value.get(p.id) ?? 0);
    out.set(p.id, q > 0 ? v / q : p.cost_price ?? 0);
  }
  return out;
}
