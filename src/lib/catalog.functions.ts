/**
 * Phase 3 — catalog search and barcode lookup served from the normalized
 * tables (catalog_products + stock_movements), for stores switched on for the
 * mirror. Scoped to the signed-in person's own stores. Returns
 * { ok: false } when the tables are not installed, so callers can fall back to
 * the on-device catalog.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadEntry, viewerFor } from "@/lib/sync.functions";

const Search = z.object({ store_id: z.string().min(1).max(120), q: z.string().max(100).default(""), limit: z.number().int().min(1).max(50).default(48), offset: z.number().int().min(0).max(100_000).default(0) });
const Lookup = z.object({ store_id: z.string().min(1).max(120), code: z.string().min(1).max(100) });

async function authorize(storeId: string) {
  const { readSessionCookie } = await import("@/lib/auth/session.server");
  const { getSql } = await import("@/lib/db.server");
  const sql = getSql();
  const entry = await loadEntry(sql, "global");
  if (!entry) throw new Error("No data yet");
  const viewer = await viewerFor(entry.snapshot, readSessionCookie(), sql);
  const allowed = viewer?.role === "super_admin" || (viewer?.role === "staff" && viewer.storeIds.has(storeId));
  if (!allowed) throw new Error("Not allowed for this store");
  return sql;
}

export const searchCatalog = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Search.parse(raw))
  .handler(async ({ data }) => {
    const sql = await authorize(data.store_id);
    const { searchCatalogRows } = await import("@/lib/catalog-mirror.server");
    return searchCatalogRows(sql, data.store_id, data.q, data.limit, data.offset);
  });

export const lookupBarcode = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Lookup.parse(raw))
  .handler(async ({ data }) => {
    const sql = await authorize(data.store_id);
    const { lookupBarcodeRow } = await import("@/lib/catalog-mirror.server");
    return lookupBarcodeRow(sql, data.store_id, data.code);
  });
