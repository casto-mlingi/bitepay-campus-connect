-- PHASE 2 — Normalized retail catalog and stock ledger (ADDITIVE ONLY).
--
-- Creates new tables next to the existing ones. Nothing existing is altered,
-- nothing is deleted, and the app does not read or write these tables yet:
-- Phase 3/5 (server APIs + dual-write per store behind a feature flag) will
-- fill them. Safe to run more than once.
--
-- Why new tables instead of ALTER TABLE products (as first planned):
-- the legacy `products` table keys stores by UUID with foreign keys, while the
-- app's real records use text ids (e.g. "s1702...", "p1702...") and live in the
-- snapshot. Altering `products` could not hold them.
--
-- Run on a copy first:   psql "$DATABASE_URL" -f scripts/phase2-normalized-catalog.sql
-- On a busy production database, create the indexes one at a time with
-- CREATE INDEX CONCURRENTLY (outside a transaction) instead of the block below.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS catalog_products (
  store_id      text NOT NULL,
  id            text NOT NULL,
  name          text NOT NULL,
  category      text,
  department    text,
  barcode       text,
  sku           text,
  unit          text NOT NULL DEFAULT 'pcs',
  pack_unit     text,
  pack_size     numeric(15,3),
  price         numeric(15,2) NOT NULL DEFAULT 0,
  cost_price    numeric(15,2) NOT NULL DEFAULT 0,
  opening_stock numeric(15,3) NOT NULL DEFAULT 0,
  low_stock_threshold numeric(15,3) NOT NULL DEFAULT 0,
  allow_decimal boolean NOT NULL DEFAULT false,
  track_stock   boolean NOT NULL DEFAULT true,
  archived_at   timestamptz,                 -- products are archived, never deleted
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, id)
);

-- One live barcode per store; archived items may keep an old code.
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_products_store_barcode
  ON catalog_products (store_id, barcode) WHERE archived_at IS NULL AND barcode IS NOT NULL AND barcode <> '';
CREATE INDEX IF NOT EXISTS idx_catalog_products_store_sku
  ON catalog_products (store_id, sku) WHERE archived_at IS NULL AND sku IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_catalog_products_store_category
  ON catalog_products (store_id, category);
CREATE INDEX IF NOT EXISTS idx_catalog_products_name_trgm
  ON catalog_products USING gin (name gin_trgm_ops);

-- Immutable stock ledger: every change is a signed row, never an edited balance.
CREATE TABLE IF NOT EXISTS stock_movements (
  id            text PRIMARY KEY,            -- client-made, idempotent (e.g. "<order_id>:<product_id>")
  store_id      text NOT NULL,
  product_id    text NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('opening','purchase','sale','refund','waste','adjustment','transfer_in','transfer_out')),
  quantity      numeric(15,3) NOT NULL,      -- signed: sales negative, purchases positive
  unit_cost     numeric(15,2),
  reference_id  text,                        -- order id, voucher id, shift count id
  shift_id      text,
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_store_product
  ON stock_movements (store_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_reference
  ON stock_movements (reference_id);

CREATE OR REPLACE FUNCTION bitepay_stock_movements_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Stock movements are immutable; add a correcting movement instead';
END $$;
DROP TRIGGER IF EXISTS stock_movements_immutable ON stock_movements;
CREATE TRIGGER stock_movements_immutable BEFORE UPDATE OR DELETE ON stock_movements
FOR EACH ROW EXECUTE FUNCTION bitepay_stock_movements_immutable();

-- Read view: the balance is always derived from the ledger (no cached number to drift).
CREATE OR REPLACE VIEW stock_balances AS
  SELECT store_id, product_id, sum(quantity) AS current_quantity, max(created_at) AS updated_at
  FROM stock_movements
  GROUP BY store_id, product_id;
