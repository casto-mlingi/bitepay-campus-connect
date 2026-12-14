/**
 * Shift stock count rules (supermarket-scale).
 *
 * - Stores choose whether closing a shift includes a stock count. When the
 *   owner has not chosen, shops/supermarkets/wholesale default to OFF (cash
 *   drawer only) and food & hospitality keep the count they already had.
 * - When on, shops list only items that moved during the shift (sold or
 *   refunded), never the whole catalog.
 * - "Autofill" copies the system quantity into the count. Each autofilled line
 *   is permanently marked with who did it and when, so a report can never pass
 *   off a copied number as a physical count. Cashiers may autofill only when the
 *   manager allows it; supervisors and owners always may.
 */
export type StockCountStore = { shift_stock_count?: boolean; allow_cashier_count_autofill?: boolean };
export type CountLine = {
  product_id: string; name: string; expected: number; counted: number;
  is_autofilled?: boolean; autofilled_by?: string; autofilled_at?: number;
};
type MovedOrder = { shift_id?: string; items: { product_id: string; qty: number }[] };

export function stockCountEnabled(store: StockCountStore | null | undefined, retail: boolean): boolean {
  if (typeof store?.shift_stock_count === "boolean") return store.shift_stock_count;
  return !retail;
}

export function canAutofillCount(store: StockCountStore | null | undefined, staffRole: string | undefined): boolean {
  if (staffRole === "owner" || staffRole === "supervisor") return true;
  return staffRole === "cashier" && store?.allow_cashier_count_autofill === true;
}

/** Product ids sold or refunded on this shift, in first-seen order. */
export function shiftMovedProductIds(shiftId: string, orders: MovedOrder[]): string[] {
  const seen = new Set<string>();
  for (const o of orders) {
    if (o.shift_id !== shiftId) continue;
    for (const i of o.items) if (i.qty !== 0) seen.add(i.product_id);
  }
  return [...seen];
}

/** Count lines copied from the system quantity, each carrying its audit mark. */
export function autofillCountLines(items: { product_id: string; name: string; expected: number }[], staffId: string, now: number): CountLine[] {
  return items
    .filter((x) => Number.isFinite(x.expected))
    .map((x) => {
      const expected = Math.max(0, x.expected);
      return { product_id: x.product_id, name: x.name, expected, counted: expected, is_autofilled: true, autofilled_by: staffId, autofilled_at: now };
    });
}

/**
 * A line keeps its autofill mark unless the person changed the number, in which
 * case it becomes a typed count (the mark is dropped, never forged).
 */
export function mergeCountEdit(line: CountLine, counted: number): CountLine {
  if (line.is_autofilled && counted === line.counted) return line;
  const { is_autofilled: _a, autofilled_by: _b, autofilled_at: _c, ...rest } = line;
  return { ...rest, counted };
}
