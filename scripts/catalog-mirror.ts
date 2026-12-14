/**
 * Phase 5 store switch for the normalized tables. Run with Bun (or tsx) against DATABASE_URL:
 *
 *   bun scripts/catalog-mirror.ts status
 *   bun scripts/catalog-mirror.ts enable <storeId> [note]   # switch on + full backfill
 *   bun scripts/catalog-mirror.ts backfill <storeId>        # re-copy (safe to repeat)
 *   bun scripts/catalog-mirror.ts reconcile <storeId>       # compare app stock vs tables, logs result
 *   bun scripts/catalog-mirror.ts disable <storeId>         # stop mirroring (tables are kept)
 *
 * Needs scripts/phase2-normalized-catalog.sql and scripts/phase5-store-switch.sql first.
 * Prints counts and product ids only — never names, customers or money.
 * Start with a test store; switch Asante on only after the test store matches 7 days in a row.
 */
import postgres from "postgres";
import { backfillStore, reconcileStore } from "../src/lib/catalog-mirror.server";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL");
const sql = postgres(url, { max: 1, prepare: false });
const [cmd, storeId, ...rest] = process.argv.slice(2);

async function snapshot() {
  const [row] = await sql<{ payload: string }[]>`select payload from app_snapshots where key = 'global'`;
  if (!row) throw new Error("No snapshot found");
  return JSON.parse(String(row.payload)) as Record<string, unknown>;
}
function needStore(snap?: Record<string, unknown>) {
  if (!storeId) throw new Error("Give a store id");
  if (snap && !(snap.stores as { id: string }[] | undefined)?.some((s) => s.id === storeId)) throw new Error(`Store ${storeId} not found`);
}

try {
  if (cmd === "status") {
    const on = await sql`select s.store_id, s.enabled_at,
        (select count(*) from catalog_products p where p.store_id = s.store_id)::int as products,
        (select count(*) from stock_movements m where m.store_id = s.store_id)::int as movements,
        (select json_agg(r order by r.run_at desc) from (select run_at, products, matching, mismatches from catalog_reconciliations c where c.store_id = s.store_id order by run_at desc limit 7) r) as last_checks
      from normalized_sync_stores s order by s.enabled_at`;
    console.log(on.length ? JSON.stringify(on, null, 2) : "No store is switched on.");
  } else if (cmd === "enable") {
    const snap = await snapshot(); needStore(snap);
    await sql`insert into normalized_sync_stores (store_id, note) values (${storeId}, ${rest.join(" ") || null}) on conflict (store_id) do nothing`;
    console.log("Switched on. Backfilling…", await backfillStore(sql, snap, storeId));
    const r = await reconcileStore(sql, snap, storeId);
    console.log(`Reconciliation: ${r.matching}/${r.products} products match, ${r.mismatches.length} differ.`);
  } else if (cmd === "backfill") {
    const snap = await snapshot(); needStore(snap);
    console.log(await backfillStore(sql, snap, storeId));
  } else if (cmd === "reconcile") {
    const snap = await snapshot(); needStore(snap);
    const r = await reconcileStore(sql, snap, storeId);
    console.log(`${r.matching}/${r.products} products match, ${r.mismatches.length} differ.`);
    if (r.mismatches.length) console.log("First differences (product id, app, tables):", r.mismatches.slice(0, 10).map((m) => `${m.product_id}: ${m.app} vs ${m.ledger}`).join("; "));
  } else if (cmd === "disable") {
    needStore();
    await sql`delete from normalized_sync_stores where store_id = ${storeId}`;
    console.log("Switched off. Tables are kept; nothing was deleted from them.");
  } else {
    console.log("Commands: status | enable <storeId> [note] | backfill <storeId> | reconcile <storeId> | disable <storeId>");
  }
} finally {
  await sql.end();
}
