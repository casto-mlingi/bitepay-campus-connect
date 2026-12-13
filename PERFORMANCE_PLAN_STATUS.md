# Performance plan — status (branch `performance-plan-groups-0-7`)

Nothing in this branch touches the live database. SQL scripts are provided for
you to run on a copy first, then production.

## Done in code

| Group / phase | What changed | Where |
|---|---|---|
| **Phase 0 — security** | `pullSnapshot` used to return **every store's data, including plain passwords and PINs, to anyone** (no sign-in check). Now: signed-out devices get only the store directory and price catalog; staff get their owner group; customers get their own records and their canteens' menus. Passwords/PINs leave the server only as salted hashes; offline PIN checks still work. Uploads keep stored secrets and save new ones hashed. | `snapshot-scope.ts`, `secret-hash.ts`, `sync.functions.ts` |
| **Phase 0 — database guard** | Root cause of "Database upload timed out": the snapshot trigger compared every old row with every new row (17k products ≈ 290 million comparisons, ~75 s per save) and stored each version twice. New guard: same protections, set comparison, one version per save — 72 ms for 17k rows in testing. | `scripts/phase0-snapshot-performance.sql` (run it) |
| **Group 1 — POS** | (Already on main: 48-item cap, zero-stock hidden but searchable, O(1) barcode map, one-pass stock map, batched import.) Added: a scanned item that can't be added now gets an error tone and a clear "out of stock — restock in Inventory" message, instead of the success beep. Selling below zero stays blocked (no override), to keep stock evidence intact. | `pos.tsx`, `scan-feedback.ts` |
| **Group 2 — sync** | Unchanged views answer "not modified" (a few bytes instead of the whole store). Uploads send only changed rows; full upload every 30 min as a safety net. No more key-sorted re-serialization of the whole store on every edit. Saves by *other* businesses no longer force a merge. Timeouts: 20 s routine, 60 s for first download / large uploads. | `use-snapshot-sync.ts`, `snapshot-scope.ts` |
| **Group 3 — shift count** | Settings: *Enable Shift Stock Count* (default OFF for shops/supermarkets, unchanged for food & hospitality) and *Allow Cashiers to Autofill*. Shops count only items sold this shift. Autofill copies system quantities with a permanent audit mark (who, when); editing a number removes the mark; reports label autofilled lines. EN/SW/FR. | `shift-stock.ts`, `shift.tsx`, `settings.tsx` |
| **Phase 2 — tables (prepared)** | Additive `catalog_products` + immutable `stock_movements` + derived `stock_balances` view. Keyed by the app's text ids (the plan's `ALTER TABLE products` cannot hold them — that legacy table uses UUID store ids). Tested with 100k products: barcode 1.5 ms, name search 20 ms. Not used by the app yet. | `scripts/phase2-normalized-catalog.sql` |

## Not done yet (needs later sessions + live testing)

- **Phase 3 — server APIs** (paginated search, barcode lookup, idempotent checkout, chunked import) on the new tables.
- **Phase 5 — store-by-store migration**: per-store flag, dual-write snapshot → tables, daily reconciliation, switch only after 7 matching days. Pilot on a test store before Asante.
- **Phase 4/5 — IndexedDB (Dexie)** instead of localStorage (5 MB limit) — required for 100k items on phones.
- **Phase 7 — 100k load test** on throttled devices.
- **One shared snapshot for all businesses**: the server still keeps one record, so every save locks it for all stores. Splitting per owner group (or the Phase 5 tables) is the lasting fix.
- **Plain passwords at rest**: the server now stores new/changed secrets hashed, but existing ones stay plain until changed. A one-off re-hash script can follow once this release is verified.
- **Snapshot version retention**: `scripts/snapshot-versions-retention.sql` is preview-only by default; deleting old versions removes backups — your decision, after a tested backup.

## Before merging — please test on the preview with real accounts

1. Owner, cashier, waiter and customer sign in; each sees only their own business.
2. A supervisor approves a refund with their PIN; a customer pays from wallet with their wallet PIN (PINs are now checked against hashes).
3. Make a sale offline, reconnect, confirm it uploads (status pill turns green).
4. Close a shift with a witness PIN; try the new stock count settings.
5. Then run `scripts/phase0-snapshot-performance.sql` on a database copy, then production.
