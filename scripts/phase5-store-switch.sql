-- PHASE 5 — per-store switch and reconciliation log for the normalized tables.
-- Run AFTER scripts/phase2-normalized-catalog.sql. Additive; safe to re-run.
--   psql "$DATABASE_URL" -f scripts/phase5-store-switch.sql
--
-- A store listed in normalized_sync_stores gets its products and stock
-- movements mirrored into catalog_products / stock_movements after every
-- upload. The app keeps working from the snapshot as before; the tables are
-- checked daily (catalog_reconciliations) until they match for 7 days in a row.

CREATE TABLE IF NOT EXISTS normalized_sync_stores (
  store_id   text PRIMARY KEY,
  enabled_at timestamptz NOT NULL DEFAULT now(),
  note       text
);

CREATE TABLE IF NOT EXISTS catalog_reconciliations (
  id          bigserial PRIMARY KEY,
  store_id    text NOT NULL,
  run_at      timestamptz NOT NULL DEFAULT now(),
  products    integer NOT NULL,
  matching    integer NOT NULL,
  mismatches  integer NOT NULL,
  sample      jsonb NOT NULL DEFAULT '[]'::jsonb   -- up to 20 differing products (ids and quantities only)
);
CREATE INDEX IF NOT EXISTS idx_catalog_reconciliations_store ON catalog_reconciliations (store_id, run_at DESC);
