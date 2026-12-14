/**
 * Phase 5 mirror: snapshot records -> normalized tables (catalog_products,
 * stock_movements; scripts/phase2-normalized-catalog.sql).
 *
 * Every stock movement is derived from existing evidence and gets an id fixed
 * by its source (opening stock, a purchase, one product on one order), so the
 * mirror can be re-run or re-sent any number of times without double counting.
 * The ledger sum equals retail-stock's rule before its display clamp at zero:
 * opening + purchases received - quantities sold (+ refunds, which are
 * negative sale quantities).
 */
type Row = Record<string, unknown>;
export type CatalogRow = {
  store_id: string; id: string; name: string; category: string | null; department: string | null;
  barcode: string | null; sku: string | null; unit: string; pack_unit: string | null; pack_size: number | null;
  price: number; cost_price: number; opening_stock: number; low_stock_threshold: number; archived_at: string | null;
};
export type Movement = {
  id: string; store_id: string; product_id: string;
  movement_type: "opening" | "purchase" | "sale" | "refund";
  quantity: number; unit_cost: number | null; reference_id: string | null; shift_id: string | null; created_by: string | null; created_at: string;
};

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const iso = (v: unknown) => new Date(typeof v === "number" && Number.isFinite(v) ? v : 0).toISOString();
const rows = (s: Row, f: string) => (Array.isArray(s[f]) ? (s[f] as Row[]) : []);

export function catalogRows(products: Row[], storeIds: Set<string>): CatalogRow[] {
  return products.filter((p) => storeIds.has(String(p.store_id)) && typeof p.id === "string").map((p) => ({
    store_id: String(p.store_id), id: String(p.id), name: String(p.name ?? ""),
    category: str(p.category), department: str(p.department), barcode: str(p.barcode), sku: str(p.sku),
    unit: str(p.unit) ?? "pcs", pack_unit: str(p.pack_unit), pack_size: typeof p.pack_size === "number" ? p.pack_size : null,
    price: num(p.price), cost_price: num(p.cost_price), opening_stock: num(p.opening_stock), low_stock_threshold: num(p.low_stock_threshold),
    archived_at: typeof p.archived_at === "number" ? iso(p.archived_at) : null,
  }));
}

/**
 * Movements for the given stores. `catalogIds` limits sale lines to catalog
 * items (dishes and other non-stock lines are not stock movements).
 */
export function stockMovements(src: { products: Row[]; purchases: Row[]; orders: Row[] }, storeIds: Set<string>, catalogIds?: Set<string>): Movement[] {
  const known = catalogIds ?? new Set(src.products.filter((p) => storeIds.has(String(p.store_id))).map((p) => String(p.id)));
  const out: Movement[] = [];
  for (const p of src.products) {
    if (!storeIds.has(String(p.store_id)) || !num(p.opening_stock)) continue;
    out.push({ id: `open:${p.id}`, store_id: String(p.store_id), product_id: String(p.id), movement_type: "opening", quantity: num(p.opening_stock), unit_cost: num(p.cost_price), reference_id: String(p.id), shift_id: null, created_by: null, created_at: iso(p.created_at ?? 0) });
  }
  for (const b of src.purchases) {
    if (!storeIds.has(String(b.store_id)) || typeof b.product_id !== "string" || !known.has(b.product_id) || !num(b.qty)) continue;
    out.push({ id: `buy:${b.id}`, store_id: String(b.store_id), product_id: b.product_id, movement_type: "purchase", quantity: num(b.qty), unit_cost: num(b.qty) ? num(b.total_cost) / num(b.qty) : null, reference_id: String(b.id), shift_id: str(b.shift_id), created_by: null, created_at: iso(b.date) });
  }
  for (const o of src.orders) {
    if (!storeIds.has(String(o.store_id)) || !Array.isArray(o.items)) continue;
    const perProduct = new Map<string, number>();
    for (const i of o.items as Row[]) {
      const pid = String(i.product_id);
      if (!known.has(pid) || !num(i.qty)) continue;
      perProduct.set(pid, (perProduct.get(pid) ?? 0) + num(i.qty));
    }
    for (const [pid, qty] of perProduct) {
      if (!qty) continue;
      out.push({ id: `sale:${o.id}:${pid}`, store_id: String(o.store_id), product_id: pid, movement_type: qty > 0 ? "sale" : "refund", quantity: -qty, unit_cost: null, reference_id: String(o.id), shift_id: str(o.shift_id), created_by: str(o.staff_id) ?? str(o.created_by), created_at: iso(o.created_at) });
    }
  }
  return out;
}

/** Balance per product from movements (no clamp: a negative balance is a finding, not hidden). */
export function ledgerBalances(movements: { product_id: string; quantity: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of movements) m.set(x.product_id, round3((m.get(x.product_id) ?? 0) + x.quantity));
  return m;
}

/** App rule (retail-stock) for every catalog product, before the display clamp. */
export function appBalances(src: { products: Row[]; purchases: Row[]; orders: Row[] }, storeIds: Set<string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of src.products) if (storeIds.has(String(p.store_id))) out.set(String(p.id), num(p.opening_stock));
  for (const b of src.purchases) if (storeIds.has(String(b.store_id)) && typeof b.product_id === "string" && out.has(b.product_id)) out.set(b.product_id, out.get(b.product_id)! + num(b.qty));
  for (const o of src.orders) if (storeIds.has(String(o.store_id)) && Array.isArray(o.items)) for (const i of o.items as Row[]) {
    const pid = String(i.product_id);
    if (out.has(pid)) out.set(pid, out.get(pid)! - num(i.qty));
  }
  for (const [k, v] of out) out.set(k, round3(v));
  return out;
}

export type Reconciliation = { products: number; matching: number; mismatches: { product_id: string; app: number; ledger: number }[]; missingInLedger: number };

/** Compare the app's stock with the ledger tables, product by product. */
export function reconcile(app: Map<string, number>, ledger: Map<string, number>): Reconciliation {
  const mismatches: Reconciliation["mismatches"] = [];
  let missingInLedger = 0;
  for (const [pid, a] of app) {
    const l = ledger.get(pid);
    if (l === undefined) { if (a !== 0) { missingInLedger++; mismatches.push({ product_id: pid, app: a, ledger: 0 }); } continue; }
    if (Math.abs(a - l) > 0.0005) mismatches.push({ product_id: pid, app: a, ledger: l });
  }
  return { products: app.size, matching: app.size - mismatches.length, mismatches, missingInLedger };
}

/** Rows of an upload (change set) that the mirror must write. */
export function changedForMirror(uploaded: Row, storeIds: Set<string>, catalogIds: Set<string>) {
  const products = rows(uploaded, "products");
  return {
    catalog: catalogRows(products, storeIds),
    movements: stockMovements({ products, purchases: rows(uploaded, "purchases"), orders: rows(uploaded, "orders") }, storeIds, new Set([...catalogIds, ...products.map((p) => String(p.id))])),
  };
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
