/**
 * Goods Received Notes (GRN) — receiving supplier stock without a purchase order.
 *
 * Pure rules, no React. The store keeps GRN headers in `goodsReceipts` and,
 * when a GRN is posted, writes ordinary `Purchase` rows (stock and money follow
 * the existing purchase rules). Row ids are fixed by the GRN id, so a GRN posted
 * on two offline devices merges into one set of rows instead of doubling stock.
 * Posted GRNs are never edited: mistakes are undone by a full reversal or a
 * partial return to supplier, both written as negative rows (audit trail kept).
 * Money is whole shillings; per-piece cost is never rounded (line totals are).
 */
export const VAT_RATE = 0.18;

export type VatMode = "exclusive" | "inclusive" | "none";
/** Where the money for a paid GRN came from. "credit" = supplier bill (pay later). */
export type PaidFrom = "bank" | "drawer" | "safe" | "credit";
export type GrnStatus = "draft" | "posted" | "reversed";

export type GrnLine = {
  id: string;
  item_id: string;
  name: string;
  /** Packs received (crates, cartons…) — or pieces when pack_size is 1. */
  packs: number;
  /** Stocking pieces in one pack. */
  pack_size: number;
  pack_unit?: string;
  /** Invoice price of one pack. */
  pack_price: number;
  expiry_date?: string;
  /** Supplier discount on the whole line, in shillings. */
  discount: number;
  /** Selling price to set (approved roles) or request (others). */
  new_price?: number;
};

export type PriceRequest = {
  id: string; item_id: string; name: string; price: number; old_price: number;
  requested_by: string; requested_by_name: string; at: number;
  status: "pending" | "approved" | "rejected"; decided_by?: string; decided_at?: number;
};

export type GrnReturn = {
  id: string; at: number; by: string; by_name: string; approved_by: string; reason: string;
  lines: { item_id: string; name: string; pieces: number; cost: number }[];
  vat: number;
  exchanged_at?: number;
};

export type GoodsReceipt = {
  id: string;
  store_id: string;
  /** Running number per store, set when first saved. */
  grn_no?: number;
  status: GrnStatus;
  vendor_id?: string;
  supplier: string;
  invoice_no: string;
  invoice_date?: number;
  received_at: number;
  vat_mode: VatMode;
  paid_from: PaidFrom;
  terms_days?: number;
  /** Grand total printed on the supplier's invoice (incl. VAT). */
  invoice_total?: number;
  lines: GrnLine[];
  notes?: string;
  // Frozen at posting:
  net_total?: number; vat_amount?: number; gross_total?: number; variance?: number;
  override_by?: string; override_reason?: string;
  posted_at?: number; posted_by?: string; posted_by_name?: string;
  // Corrections (append-only):
  reversed_at?: number; reversed_by?: string; reversal_reason?: string;
  returns?: GrnReturn[];
  supplier_receipt_no?: string;
  order_no?: string;
  /** A deleted draft is kept hidden so other devices do not bring it back. */
  deleted?: boolean;
  price_requests?: PriceRequest[];
  /** Set by the server when another posted GRN has the same supplier + invoice number. */
  duplicate_suspect?: boolean;
  created_by: string; created_by_name: string; created_at: number; updated_at: number;
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function linePieces(l: Pick<GrnLine, "packs" | "pack_size">): number {
  return round3(l.packs * l.pack_size);
}
/** Line value to the cent: packs × pack price − discount. Prices may carry cents (1,250.50). */
export function lineExact(l: Pick<GrnLine, "packs" | "pack_price" | "discount">): number {
  return Math.round((l.packs * l.pack_price - (l.discount || 0)) * 100) / 100;
}
/** Line value in whole shillings, as shown on the line. The invoice total rounds once, not line by line. */
export function lineValue(l: Pick<GrnLine, "packs" | "pack_price" | "discount">): number {
  return Math.round(lineExact(l));
}
/** Cost of one piece, unrounded, from the exact line value (keeps the cents). */
export function pieceCost(l: Pick<GrnLine, "packs" | "pack_size" | "pack_price" | "discount">): number {
  const pieces = linePieces(l);
  return pieces > 0 ? lineExact(l) / pieces : 0;
}

export function lineError(l: GrnLine): string | null {
  if (!l.item_id) return "Choose an item";
  if (!(l.packs > 0) || !Number.isFinite(l.packs)) return "Enter how many were received";
  if (!(l.pack_size > 0) || !Number.isFinite(l.pack_size)) return "Enter pieces per pack";
  if (!(l.pack_price >= 0) || !Number.isFinite(l.pack_price)) return "Enter the pack price";
  if (!(l.discount >= 0) || l.discount > l.packs * l.pack_price) return "Discount cannot be more than the line value";
  if (l.new_price != null && !(Number.isSafeInteger(l.new_price) && l.new_price > 0)) return "Enter a valid selling price";
  return null;
}

export type GrnTotals = { linesTotal: number; net: number; vat: number; gross: number };

/** Invoice totals: exclusive adds VAT on top, inclusive takes it out of the line values. */
export function grnTotals(lines: GrnLine[], mode: VatMode, rate = VAT_RATE): GrnTotals {
  const linesTotal = Math.round(lines.reduce((n, l) => n + lineExact(l), 0));
  if (mode === "exclusive") { const vat = Math.round(linesTotal * rate); return { linesTotal, net: linesTotal, vat, gross: linesTotal + vat }; }
  if (mode === "inclusive") { const net = Math.round(linesTotal / (1 + rate)); return { linesTotal, net, vat: linesTotal - net, gross: linesTotal }; }
  return { linesTotal, net: linesTotal, vat: 0, gross: linesTotal };
}

/** Split a whole-shilling amount across weights so the parts add up exactly (largest remainder). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((n, w) => n + w, 0);
  if (sum <= 0) return weights.map((_, i) => (i === 0 ? total : 0));
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((n, x) => n + x, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]] += 1;
  return out;
}

/**
 * Stock cost of each line. A store with a VRN claims input VAT, so stock is
 * costed without VAT (VAT goes to account 1300); without a VRN the VAT paid is
 * part of what the goods cost.
 */
export function lineStockCosts(lines: GrnLine[], totals: GrnTotals, claimsVat: boolean): number[] {
  const base = claimsVat ? totals.net : totals.gross;
  return allocate(base, lines.map(lineExact));
}

export const normInvoice = (s: string) => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
export const supplierKey = (g: Pick<GoodsReceipt, "vendor_id" | "supplier">) => g.vendor_id ? `v:${g.vendor_id}` : `s:${g.supplier.trim().toLowerCase()}`;
export const invoiceKey = (g: Pick<GoodsReceipt, "vendor_id" | "supplier" | "invoice_no">) => `${supplierKey(g)}|${normInvoice(g.invoice_no)}`;

/** Another live GRN (or older purchase voucher) of this store with the same supplier + invoice number. */
export function duplicateInvoice(
  grn: GoodsReceipt,
  others: GoodsReceipt[],
  legacy: { store_id: string; supplier: string; vendor_id?: string; invoice_no?: string; goods_receipt_id?: string; voucher_id?: string }[] = [],
): GoodsReceipt | { legacy: true } | null {
  if (!normInvoice(grn.invoice_no)) return null;
  const key = invoiceKey(grn);
  const hit = others.find((o) => o.id !== grn.id && o.store_id === grn.store_id && o.status !== "reversed" && invoiceKey(o) === key);
  if (hit) return hit;
  const old = legacy.find((p) => p.store_id === grn.store_id && !p.goods_receipt_id && p.invoice_no && invoiceKey({ vendor_id: p.vendor_id, supplier: p.supplier, invoice_no: p.invoice_no }) === key);
  return old ? { legacy: true } : null;
}

/** Invoice total typed from the supplier's paper minus what the lines add up to. */
export const grnVariance = (grn: Pick<GoodsReceipt, "invoice_total">, totals: GrnTotals) =>
  grn.invoice_total == null ? 0 : Math.round(grn.invoice_total) - totals.gross;

export type PostContext = {
  others: GoodsReceipt[];
  legacy?: Parameters<typeof duplicateInvoice>[2];
  hasActiveShift: boolean;
  alreadyPosted: boolean;
};

/** Why a GRN cannot be posted yet (null = ready). Variance needs a manager override first. */
export function postBlock(grn: GoodsReceipt, ctx: PostContext): string | null {
  if (grn.status !== "draft") return "This GRN is already posted";
  if (ctx.alreadyPosted) return "This GRN is already posted";
  if (!grn.supplier.trim()) return "Choose the supplier";
  if (!normInvoice(grn.invoice_no)) return "Enter the supplier invoice number";
  if (!grn.lines.length) return "Add at least one item";
  for (const l of grn.lines) { const e = lineError(l); if (e) return `${l.name || "Item"}: ${e}`; }
  if (grn.invoice_total == null || !Number.isSafeInteger(grn.invoice_total) || grn.invoice_total < 0) return "Enter the invoice total from the supplier's invoice";
  if (duplicateInvoice(grn, ctx.others, ctx.legacy)) return "This supplier invoice number was already received";
  if (grn.paid_from === "drawer" && !ctx.hasActiveShift) return "Open a shift to pay from the cash drawer, or choose bank or safe";
  const v = grnVariance(grn, grnTotals(grn.lines, grn.vat_mode));
  if (v !== 0 && !(grn.override_by && grn.override_reason?.trim())) return "Invoice total does not match the items — a supervisor must approve the difference";
  return null;
}

/** Row ids are fixed by the GRN so repeated or parallel posting merges into one set. */
export const grnRowId = (grnId: string, part: string) => `grn:${grnId}:${part}`;

export type PurchaseRowDraft = {
  id: string; product_id?: string; raw_id: string; raw_name: string; qty: number; total_cost: number;
  vat_line?: boolean; credit_for?: string; reversal_of?: string; return_id?: string;
};

/** Rows to write when posting: one per line plus a VAT row when the store claims VAT. */
export function postingRows(grn: GoodsReceipt, claimsVat: boolean, isProduct: (itemId: string) => boolean): PurchaseRowDraft[] {
  const totals = grnTotals(grn.lines, grn.vat_mode);
  const costs = lineStockCosts(grn.lines, totals, claimsVat);
  const rows: PurchaseRowDraft[] = grn.lines.map((l, i) => {
    const product = isProduct(l.item_id);
    return { id: grnRowId(grn.id, l.id), ...(product ? { product_id: l.item_id } : {}), raw_id: product ? "" : l.item_id, raw_name: l.name, qty: linePieces(l), total_cost: costs[i] };
  });
  if (claimsVat && totals.vat) rows.push({ id: grnRowId(grn.id, "vat"), raw_id: "", raw_name: `Input VAT ${Math.round(VAT_RATE * 100)}% · ${grn.invoice_no}`, qty: 0, total_cost: totals.vat, vat_line: true });
  return rows;
}

type PostedRow = { id: string; product_id?: string; raw_id: string; raw_name: string; qty: number; total_cost: number; vat_line?: boolean; reversal_of?: string; return_id?: string; goods_receipt_id?: string };

/** Pieces of each item still counted as received on this GRN (after earlier returns). */
export function remainingByItem(rows: PostedRow[]): Map<string, { pieces: number; cost: number; name: string; rowId: string }> {
  const out = new Map<string, { pieces: number; cost: number; name: string; rowId: string }>();
  for (const r of rows) {
    if (r.vat_line) continue;
    const item = r.product_id ?? r.raw_id;
    const cur = out.get(item) ?? { pieces: 0, cost: 0, name: r.raw_name, rowId: r.id };
    cur.pieces = round3(cur.pieces + r.qty);
    cur.cost += r.total_cost;
    if (!r.reversal_of && !r.return_id) cur.rowId = r.id;
    out.set(item, cur);
  }
  return out;
}

export type CorrectionCheck = { stockOf: (itemId: string) => number | null; owedOnGrn: number; onCredit: boolean };

/**
 * Rows returning `pieces` of each item to the supplier (negative purchases).
 * Cost per piece is the line's own average, VAT is returned in proportion.
 */
export function returnRows(grnId: string, returnId: string, rows: PostedRow[], wanted: { item_id: string; pieces: number }[], vatRowTotal: number, linesNetTotal: number): { rows: PurchaseRowDraft[]; value: number; vat: number } {
  const left = remainingByItem(rows);
  const out: PurchaseRowDraft[] = [];
  let value = 0;
  for (const w of wanted) {
    const cur = left.get(w.item_id);
    if (!cur || !(w.pieces > 0)) continue;
    const pieces = Math.min(w.pieces, cur.pieces);
    const cost = cur.pieces > 0 ? Math.round((cur.cost * pieces) / cur.pieces) : 0;
    const isProduct = rows.some((r) => r.product_id === w.item_id);
    out.push({ id: grnRowId(grnId, `ret:${returnId}:${w.item_id}`), ...(isProduct ? { product_id: w.item_id } : {}), raw_id: isProduct ? "" : w.item_id, raw_name: cur.name, qty: -pieces, total_cost: -cost, return_id: returnId, credit_for: cur.rowId });
    value += cost;
  }
  const vat = vatRowTotal && linesNetTotal ? Math.round((vatRowTotal * value) / linesNetTotal) : 0;
  if (vat) out.push({ id: grnRowId(grnId, `ret:${returnId}:vat`), raw_id: "", raw_name: "Input VAT returned", qty: 0, total_cost: -vat, vat_line: true, return_id: returnId, credit_for: grnRowId(grnId, "vat") });
  return { rows: out, value, vat };
}

/** Why a return (or a full reversal = return everything) cannot be made. */
export function correctionBlock(wanted: { item_id: string; pieces: number }[], rows: PostedRow[], check: CorrectionCheck, value: number): string | null {
  if (!wanted.some((w) => w.pieces > 0)) return "Choose at least one item and quantity";
  const left = remainingByItem(rows);
  for (const w of wanted) {
    if (!(w.pieces > 0)) continue;
    const cur = left.get(w.item_id);
    if (!cur || w.pieces > cur.pieces + 1e-9) return `${cur?.name ?? "Item"}: more than what is left on this GRN`;
    const stock = check.stockOf(w.item_id);
    if (stock != null && w.pieces > stock + 1e-9) return `${cur.name}: only ${stock} in stock — the rest was already sold`;
  }
  if (check.onCredit && value > check.owedOnGrn) return "Part of this bill is already paid — the return is more than what is still owed";
  return null;
}

/** Full reversal = return every remaining piece of every line. */
export function reversalWanted(rows: PostedRow[]): { item_id: string; pieces: number }[] {
  return [...remainingByItem(rows)].filter(([, v]) => v.pieces > 0).map(([item_id, v]) => ({ item_id, pieces: v.pieces }));
}

/** Profit on the selling price: markup on cost and margin on price, in percent. */
export function markupMargin(price: number, cost: number): { markup: number | null; margin: number | null } {
  return {
    markup: cost > 0 ? ((price - cost) / cost) * 100 : null,
    margin: price > 0 ? ((price - cost) / price) * 100 : null,
  };
}

/** Last receipt cost per piece of an item, and how the new cost compares. */
export function priceChange(newPieceCost: number, lastPieceCost: number | null): { pct: number | null; direction: "up" | "down" | "same" | "new" } {
  if (lastPieceCost == null || lastPieceCost <= 0) return { pct: null, direction: "new" };
  const pct = ((newPieceCost - lastPieceCost) / lastPieceCost) * 100;
  return { pct, direction: Math.abs(pct) < 0.5 ? "same" : pct > 0 ? "up" : "down" };
}

export const nextGrnNo = (list: { store_id: string; grn_no?: number }[], storeId: string) =>
  list.reduce((n, g) => (g.store_id === storeId ? Math.max(n, g.grn_no ?? 0) : n), 0) + 1;
/** The id ending keeps labels distinct if offline devices pick the same number.
 * GRNs saved before numbering keep a short code from their id. */
export const grnLabel = (g: { id: string; grn_no?: number }) => g.grn_no ? `GRN-${String(g.grn_no).padStart(6, "0")}-${g.id.slice(-4).toUpperCase()}` : g.id.slice(0, 8);

/** Last stock cost per piece, put back into the basis the invoice prices use. */
export function prefillPackPrice(pieceCost: number, packSize: number, mode: VatMode, claimsVat: boolean): number {
  const factor = claimsVat && mode === "inclusive" ? 1 + VAT_RATE : !claimsVat && mode === "exclusive" ? 1 / (1 + VAT_RATE) : 1;
  return Math.round(pieceCost * packSize * factor * 100) / 100;
}
