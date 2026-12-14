/**
 * Writes the Phase 5 mirror (catalog-mirror) into the normalized tables.
 * Runs after an upload has committed, never inside it, so a mirror problem can
 * never block or roll back a sale. If the tables are not installed yet
 * (scripts/phase2 + phase5 not run), it does nothing.
 */
import type { Sql } from "postgres";
import { catalogRows, stockMovements, changedForMirror, appBalances, reconcile, type CatalogRow, type Movement } from "./catalog-mirror";

type Row = Record<string, unknown>;
const BATCH = 500;
let enabledCache: { at: number; ids: Set<string> } | null = null;

/** Stores switched on for the mirror (cached 60 s; empty when the tables are not installed). */
export async function mirroredStoreIds(sql: Sql, fresh = false): Promise<Set<string>> {
  if (!fresh && enabledCache && Date.now() - enabledCache.at < 60_000) return enabledCache.ids;
  try {
    const rows = await sql<{ store_id: string }[]>`select store_id from normalized_sync_stores`;
    enabledCache = { at: Date.now(), ids: new Set(rows.map((r) => r.store_id)) };
  } catch {
    enabledCache = { at: Date.now(), ids: new Set() };
  }
  return enabledCache.ids;
}

const CATALOG_COLS = ["store_id", "id", "name", "category", "department", "barcode", "sku", "unit", "pack_unit", "pack_size", "price", "cost_price", "opening_stock", "low_stock_threshold", "archived_at"] as const;
const MOVEMENT_COLS = ["id", "store_id", "product_id", "movement_type", "quantity", "unit_cost", "reference_id", "shift_id", "created_by", "created_at"] as const;

export async function writeMirror(sql: Sql, catalog: CatalogRow[], movements: Movement[]) {
  for (let i = 0; i < catalog.length; i += BATCH) {
    const batch = catalog.slice(i, i + BATCH);
    await sql`
      insert into catalog_products ${sql(batch, ...CATALOG_COLS)}
      on conflict (store_id, id) do update set
        name = excluded.name, category = excluded.category, department = excluded.department,
        barcode = excluded.barcode, sku = excluded.sku, unit = excluded.unit, pack_unit = excluded.pack_unit,
        pack_size = excluded.pack_size, price = excluded.price, cost_price = excluded.cost_price,
        opening_stock = excluded.opening_stock, low_stock_threshold = excluded.low_stock_threshold,
        archived_at = excluded.archived_at, updated_at = now()`;
  }
  // Movements are immutable: an id already written is never changed (re-sends are no-ops).
  for (let i = 0; i < movements.length; i += BATCH) {
    await sql`insert into stock_movements ${sql(movements.slice(i, i + BATCH), ...MOVEMENT_COLS)} on conflict (id) do nothing`;
  }
}

/** After a committed upload: mirror the uploaded rows of switched-on stores. */
export async function mirrorUpload(sql: Sql, saved: Row, uploaded: Row, uploaderStoreIds: Set<string>) {
  const enabled = await mirroredStoreIds(sql);
  const stores = new Set([...uploaderStoreIds].filter((id) => enabled.has(id)));
  if (!stores.size) return;
  const products = (Array.isArray(saved.products) ? saved.products : []) as Row[];
  const catalogIds = new Set(products.filter((p) => stores.has(String(p.store_id))).map((p) => String(p.id)));
  const { catalog, movements } = changedForMirror(uploaded, stores, catalogIds);
  // Mirror the saved (rule-checked) version of each uploaded product, not the device's copy.
  const savedById = new Map(products.map((p) => [String(p.id), p]));
  const checkedCatalog = catalogRows(catalog.map((c) => savedById.get(c.id)).filter((p): p is Row => !!p), stores);
  await writeMirror(sql, checkedCatalog, movements);
}

const pick = (s: Row, f: string) => (Array.isArray(s[f]) ? (s[f] as Row[]) : []);

/** Full copy of one store's catalog and evidence into the tables (idempotent). */
export async function backfillStore(sql: Sql, snapshot: Row, storeId: string) {
  const stores = new Set([storeId]);
  const src = { products: pick(snapshot, "products"), purchases: pick(snapshot, "purchases"), orders: pick(snapshot, "orders") };
  const catalog = catalogRows(src.products, stores);
  const movements = stockMovements(src, stores);
  await writeMirror(sql, catalog, movements);
  return { products: catalog.length, movements: movements.length };
}

/** Compare app stock with the ledger for one store and log the result. */
export async function reconcileStore(sql: Sql, snapshot: Row, storeId: string) {
  const stores = new Set([storeId]);
  const app = appBalances({ products: pick(snapshot, "products"), purchases: pick(snapshot, "purchases"), orders: pick(snapshot, "orders") }, stores);
  const rows = await sql<{ product_id: string; qty: string }[]>`select product_id, sum(quantity)::text as qty from stock_movements where store_id = ${storeId} group by product_id`;
  const ledger = new Map(rows.map((r) => [r.product_id, Math.round(Number(r.qty) * 1000) / 1000]));
  const result = reconcile(app, ledger);
  await sql`insert into catalog_reconciliations (store_id, products, matching, mismatches, sample)
    values (${storeId}, ${result.products}, ${result.matching}, ${result.mismatches.length}, ${sql.json(result.mismatches.slice(0, 20))})`;
  return result;
}

// ---- Phase 3 queries (used by catalog.functions after the store check) ----
export type CatalogItem = { id: string; name: string; barcode: string | null; sku: string | null; price: number; unit: string; category: string | null; stock: number };
const toItem = (r: Record<string, unknown>): CatalogItem => ({ id: String(r.id), name: String(r.name), barcode: (r.barcode as string) ?? null, sku: (r.sku as string) ?? null, price: Number(r.price), unit: String(r.unit), category: (r.category as string) ?? null, stock: Number(r.stock ?? 0) });

/** One page of a store's catalog by name, exact barcode or SKU; exact code matches first. */
export async function searchCatalogRows(sql: Sql, storeId: string, query: string, limit: number, offset: number) {
  const q = query.trim();
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  try {
    // Pick the page first, then total stock only for those items (the ledger grows with every sale).
    const rows = await sql`
      with page as (
        select p.store_id, p.id, p.name, p.barcode, p.sku, p.price, p.unit, p.category, count(*) over () as total,
          (coalesce(p.barcode, '') = ${q} or coalesce(p.sku, '') = ${q}) as exact
        from catalog_products p
        where p.store_id = ${storeId} and p.archived_at is null
          and (${q} = '' or p.name ilike ${like} or p.barcode = ${q} or p.sku = ${q})
        order by exact desc, p.name
        limit ${limit} offset ${offset}
      )
      select page.*, (select coalesce(sum(m.quantity), 0) from stock_movements m where m.store_id = page.store_id and m.product_id = page.id) as stock
      from page order by page.exact desc, page.name`;
    return { ok: true as const, total: rows.length ? Number(rows[0].total) : 0, items: rows.map(toItem) };
  } catch {
    return { ok: false as const, total: 0, items: [] as CatalogItem[] };
  }
}

export async function lookupBarcodeRow(sql: Sql, storeId: string, code: string) {
  const c = code.trim();
  try {
    const [row] = await sql`
      select p.id, p.name, p.barcode, p.sku, p.price, p.unit, p.category,
        (select coalesce(sum(m.quantity), 0) from stock_movements m where m.store_id = p.store_id and m.product_id = p.id) as stock
      from catalog_products p
      where p.store_id = ${storeId} and p.archived_at is null and (p.barcode = ${c} or p.sku = ${c})
      limit 1`;
    return { ok: true as const, item: row ? toItem(row) : null };
  } catch {
    return { ok: false as const, item: null };
  }
}
