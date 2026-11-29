/** Read-only cost evidence for the manager's production screen; never changes stock or accounting. */
type Pot = { name: string; unit: string; unit_cost?: number | null; created_at: number; store_id: string };
type Mapping = { product_id: string; commodity_name: string; unit: string; quantity: number; store_id: string };
type Batch = { product_id: string; plates: number; unit_cost: number; created_at: number };
export function productionDishCost(productId: string, mappings: Mapping[], pots: Pot[], batches: Batch[]): number | null {
  const links = mappings.filter((m) => m.product_id === productId);
  if (links.length) {
    let total = 0;
    for (const link of links) {
      const latest = pots.filter((p) => p.store_id === link.store_id && p.unit === link.unit && p.name.trim().toLowerCase() === link.commodity_name.trim().toLowerCase())
        .sort((a, b) => b.created_at - a.created_at)[0];
      if (latest?.unit_cost == null || !Number.isFinite(latest.unit_cost) || latest.unit_cost < 0) return null;
      total += latest.unit_cost * link.quantity;
    }
    return total;
  }
  const latest = batches.filter((b) => b.product_id === productId && b.plates > 0).sort((a, b) => b.created_at - a.created_at)[0];
  return latest && Number.isFinite(latest.unit_cost) && latest.unit_cost >= 0 ? latest.unit_cost : null;
}