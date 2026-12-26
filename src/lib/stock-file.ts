type Item = { id: string; name: string; barcode?: string; sku?: string };

/** Matches file rows to items by barcode, SKU or exact name. Blank or bad quantities are never treated as zero. */
export function matchStockRows(rows: Record<string, unknown>[], items: Item[]) {
  const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const found = new Map<string, number>(), skipped: string[] = [];
  rows.forEach((row, i) => {
    const r = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ""), v]));
    const qtyText = norm(r.quantity ?? r.qty ?? r.stock ?? r.countedquantity ?? r.openingstock);
    const barcode = norm(r.barcode), sku = norm(r.sku), name = norm(r.name ?? r.item ?? r.product ?? r.itemname ?? r.productname);
    const hits = barcode ? items.filter((p) => norm(p.barcode) === barcode) : sku ? items.filter((p) => norm(p.sku) === sku) : items.filter((p) => name && norm(p.name) === name);
    const qty = Number(qtyText.replace(/,/g, ""));
    const why = !qtyText || !Number.isSafeInteger(qty) || qty < 0 ? "no valid quantity" : hits.length !== 1 ? (hits.length ? "matches several items" : "item not found") : found.has(hits[0].id) ? "listed twice" : "";
    if (why) skipped.push(`Row ${i + 2} ${name || barcode || sku}: ${why}`);
    else found.set(hits[0].id, qty);
  });
  return { found, skipped };
}
