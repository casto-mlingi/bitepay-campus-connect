import { stockLosses } from "./staff-books";
import { isStockTakeRow } from "./wastage";

/**
 * Clearing stock-adjustment losses: a way for the owner to "start afresh" after stock was corrected in bulk
 * (many counts, an import, a first real stock take). The stock itself stays exactly as it is; only the MONEY
 * value of those rows stops counting as a loss or a gain in Losses, profit and the books.
 *
 * Nothing is deleted or edited: a clear is one record that lists the stock rows it covers, so it can be taken
 * back, and every row of the store's purchases stays as it was.
 */
export type ClearScope = "stocktake" | "all";
export type LossClear = {
  id: string; store_id: string;
  created_at: number; updated_at: number;
  by_id: string; by_name: string; note?: string;
  scope: ClearScope;
  /** Rows dated up to this moment were covered. */
  to: number;
  /** The stock rows whose money value was cleared. */
  ids: string[];
  count: number;
  /** At cost: value of stock found again, value of stock lost, and lost minus found (the figure the Losses card shows). */
  found: number; lost: number; net: number;
  undone_at?: number; undone_by?: string;
};

type Row = { id: string; store_id?: string; date: number; qty: number; total_cost: number; product_id?: string; waste_reason?: string; counted?: number; loss_value?: number };

/** The stock rows whose value is cleared right now (records that were taken back count for nothing). */
export function clearedIds(clears: readonly LossClear[], storeId?: string): Set<string> {
  const out = new Set<string>();
  for (const c of clears) if (!c.undone_at && (!storeId || c.store_id === storeId)) for (const id of c.ids) out.add(id);
  return out;
}

export type ClearPreview = { ids: string[]; count: number; found: number; lost: number; net: number };
const EMPTY: ClearPreview = { ids: [], count: 0, found: 0, lost: 0, net: 0 };

/**
 * What a clear would cover: stock-count corrections (default) or every stock shortage and wastage row of this
 * store dated up to `to`, minus what is already cleared. Rows with no money value are left out.
 */
export function previewClear(purchases: readonly Row[], clears: readonly LossClear[], opts: { storeId: string; scope: ClearScope; to: number }): ClearPreview {
  const mine = purchases.filter((p) => !p.store_id || p.store_id === opts.storeId);
  const done = clearedIds(clears, opts.storeId);
  const wanted = new Set(mine.filter((p) => !!p.waste_reason && p.date <= opts.to && !done.has(p.id) && (opts.scope === "all" || isStockTakeRow(p as never))).map((p) => p.id));
  if (!wanted.size) return EMPTY;
  // Cost of rows without a stored value comes from the whole purchase history, so it is worked out on every row.
  const entries = stockLosses(mine).filter((e) => wanted.has(e.id));
  let found = 0, lost = 0;
  for (const e of entries) if (e.amount < 0) found += -e.amount; else lost += e.amount;
  return { ids: entries.map((e) => e.id), count: entries.length, found, lost, net: lost - found };
}
