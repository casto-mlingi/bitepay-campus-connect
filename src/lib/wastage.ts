import { retailUnitCostMap } from "./retail-stock";

/** The parts of a stock row and a product that wastage needs (the real `Purchase` and `Product` fit these). */
export type WasteSource = {
  id: string; store_id: string; date: number; qty: number; total_cost: number;
  product_id?: string; raw_name: string; waste_reason?: string; waste_by?: string; counted?: number; loss_value?: number;
  /** Wastage recorded together share a group and a number, like one stock-adjustment sheet. */
  waste_group?: string; waste_no?: number; waste_retail?: number;
};
export type WasteProduct = { id: string; name: string; price: number; barcode?: string; sku?: string; opening_stock?: number; cost_price?: number };

export type WasteLine = { id: string; product_id?: string; name: string; code: string; pieces: number; reason: string; cost: number; retail: number; by: string };
export type WasteGroup = { id: string; no?: number; label: string; at: number; by: string; lines: WasteLine[]; pieces: number; cost: number; retail: number };

const pad = (n: number) => String(n).padStart(6, "0");

/** Wastage rows only: stock-take corrections (`counted`) and stock found again are not wastage. */
export const isWasteRow = (p: Pick<WasteSource, "waste_reason" | "counted" | "qty">) => !!p.waste_reason && p.counted === undefined && p.qty < 0;

export const nextWasteNo = (rows: Pick<WasteSource, "store_id" | "waste_no">[], storeId: string) =>
  rows.reduce((n, p) => (p.store_id === storeId ? Math.max(n, p.waste_no ?? 0) : n), 0) + 1;

/** The ending of the group id keeps numbers distinct if two offline devices pick the same one. */
export const wasteLabel = (g: { id: string; no?: number }) => (g.no ? `WST-${pad(g.no)}-${g.id.slice(-4).toUpperCase()}` : g.id);

const dayKey = (at: number) => new Date(at).toLocaleDateString("en-CA");
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 3) || "NA";

/**
 * Wastage sheets, newest first. Rows saved before sheets existed are put together by day and person,
 * so older wastage can be printed too. Cost is what was fixed when it was recorded; for old rows it is
 * worked out from the average cost.
 */
export function wasteGroups(purchases: WasteSource[], storeId: string, products: WasteProduct[]): WasteGroup[] {
  const mine = purchases.filter((p) => p.store_id === storeId);
  const rows = mine.filter(isWasteRow);
  if (!rows.length) return [];
  const byId = new Map(products.map((p) => [p.id, p]));
  const unit = retailUnitCostMap(products, mine);
  const groups = new Map<string, WasteGroup>();
  // Oldest first; lines saved together keep the order they were added in.
  const ordered = rows.map((p, i) => ({ p, i })).sort((a, b) => a.p.date - b.p.date || a.i - b.i).map((x) => x.p);
  for (const p of ordered) {
    const prod = p.product_id ? byId.get(p.product_id) : undefined;
    const pieces = -p.qty;
    const by = p.waste_by ?? "";
    const id = p.waste_group ?? `old-${dayKey(p.date)}-${by}`;
    let g = groups.get(id);
    if (!g) {
      const legacy = !p.waste_group;
      g = { id, no: p.waste_no, label: legacy ? `WST-${dayKey(p.date).replaceAll("-", "")}-${initials(by)}` : wasteLabel({ id, no: p.waste_no }), at: p.date, by, lines: [], pieces: 0, cost: 0, retail: 0 };
      groups.set(id, g);
    }
    const cost = p.loss_value ?? Math.round(pieces * (p.product_id ? unit.get(p.product_id) ?? 0 : 0));
    const retail = p.waste_retail ?? Math.round(pieces * (prod?.price ?? 0));
    g.lines.push({ id: p.id, product_id: p.product_id, name: p.raw_name, code: prod?.barcode || prod?.sku || "", pieces, reason: p.waste_reason ?? "", cost, retail, by });
    g.pieces += pieces; g.cost += cost; g.retail += retail;
    g.at = Math.max(g.at, p.date);
  }
  return [...groups.values()].sort((a, b) => b.at - a.at);
}

export const wasteTotals = (groups: WasteGroup[]) => groups.reduce((t, g) => ({ pieces: t.pieces + g.pieces, cost: t.cost + g.cost, retail: t.retail + g.retail, lines: t.lines + g.lines.length }), { pieces: 0, cost: 0, retail: 0, lines: 0 });

export type WasteInput = { productId: string; qty: number; reason: string };
export type WasteBuilt<R> = { ok: true; rows: R[]; id: string; no: number } | { ok: false; reason: string };

/**
 * One sheet of wastage as stock rows. Every line is checked against what is on the shelf (two lines of
 * the same item share its stock), and the cost and selling value are fixed now so a later price or
 * cost change never rewrites an old sheet.
 */
export function buildWasteRows(input: {
  lines: WasteInput[]; products: WasteProduct[]; purchases: WasteSource[]; stock: ReadonlyMap<string, number>;
  storeId: string; by: string; now: number; newId: () => string;
}): WasteBuilt<WasteSource & { supplier: string; payment_method: "cash"; raw_id: string; total_cost: number; product_id: string }> {
  const { lines, products, purchases, stock, storeId, by, now } = input;
  if (!lines.length) return { ok: false, reason: "Add at least one item" };
  const unit = retailUnitCostMap(products, purchases);
  const left = new Map<string, number>();
  const id = input.newId(), no = nextWasteNo(purchases, storeId);
  const rows = [];
  for (const l of lines) {
    const product = products.find((p) => p.id === l.productId);
    if (!product) return { ok: false, reason: "Item not found" };
    if (!(l.qty > 0)) return { ok: false, reason: `Enter a quantity for ${product.name}` };
    const available = left.get(product.id) ?? stock.get(product.id) ?? 0;
    if (l.qty > available) return { ok: false, reason: `Quantity is more than the stock: ${product.name}` };
    left.set(product.id, available - l.qty);
    rows.push({
      id: input.newId(), store_id: storeId, product_id: product.id, raw_id: "", raw_name: product.name, qty: -l.qty, total_cost: 0, date: now,
      supplier: "Wastage", payment_method: "cash" as const, waste_reason: l.reason, waste_by: by,
      waste_group: id, waste_no: no, loss_value: Math.round(l.qty * (unit.get(product.id) ?? 0)), waste_retail: Math.round(l.qty * product.price),
    });
  }
  return { ok: true, rows, id, no };
}
