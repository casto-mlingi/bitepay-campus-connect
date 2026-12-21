/** Camera scans are exact barcode lookups; manual searches keep the existing text matching. */
export function inventorySearchMatches(item: { name: string; category: string; sku?: string; barcode?: string }, query: string, scanned: boolean): boolean {
  const q = query.trim();
  if (!q) return true;
  if (scanned) return item.barcode?.trim() === q;
  return `${item.name} ${item.category} ${item.sku ?? ""} ${item.barcode ?? ""}`.toLowerCase().includes(q.toLowerCase());
}