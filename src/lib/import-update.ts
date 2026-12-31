/**
 * Updating existing items from an Excel/CSV file (owner only).
 *
 * Pure rules, no screens and no store: each file row is matched to an item already in the system
 * (barcode first, then SKU, then name), compared field by field, and described as a plan the owner reviews
 * before anything is saved. Blank cells never change anything. Names, barcodes and SKUs are used to find
 * the item and are never rewritten.
 */

export type Kind = "product" | "raw";
export type Field = "stock" | "price" | "cost" | "category" | "unit" | "tax_code" | "low_stock";

export const FIELD_LABEL: Record<Field, string> = {
  stock: "Stock", price: "Selling price", cost: "Cost", category: "Category", unit: "Unit", tax_code: "Tax code", low_stock: "Low-stock alert",
};
/** The fields each kind of item can have changed, in the order they are shown. */
export const FIELDS_BY_KIND: Record<Kind, Field[]> = {
  product: ["stock", "price", "cost", "category", "unit", "tax_code", "low_stock"],
  raw: ["stock", "cost", "category", "unit", "low_stock"],
};
/** The file column (the `key` of the import columns) that carries each field. */
export const COLUMN: Record<Kind, Partial<Record<Field, string>>> = {
  product: { stock: "stock", price: "price", cost: "cost_price", category: "category", unit: "unit", tax_code: "tax_code", low_stock: "low_stock_threshold" },
  raw: { stock: "stock", cost: "avg_cost", category: "category", unit: "unit", low_stock: "low_threshold" },
};

/** An item already in the system, reduced to what the import compares. */
export type Existing = {
  id: string; name: string; barcode?: string; sku?: string;
  category: string; unit?: string; tax_code?: string;
  low_stock?: number; price?: number; cost?: number;
  /** Current stock. Left out for items that have no counted stock (kitchen dishes). */
  stock?: number;
};

export type Change = { field: Field; before: string | number; after: string | number };
export type PlanRow = {
  /** Line in the file (the header is line 1). */
  line: number;
  kind: "new" | "update" | "same" | "problem";
  name: string;
  id?: string;
  matchedBy?: "barcode" | "sku" | "name";
  changes: Change[];
  warnings: string[];
  problem?: string;
  /** The file row, kept so a new item can be created from it. */
  file: Record<string, string>;
};
export type ImportPlan = { rows: PlanRow[]; missing: Existing[] };

export type PlanOptions = {
  kind: Kind;
  /** Fields the owner has switched on; the others are ignored. */
  enabled: ReadonlySet<Field>;
  /** Valid units for this kind of item. */
  units: readonly string[];
  /** The tax code an item without one is taken to have. */
  defaultTax: string;
  validTax: (code: string) => boolean;
  /** Categories that already exist, lower-cased, so a typo is flagged as a new one. */
  categories: ReadonlySet<string>;
};

/** A number from a cell: undefined when blank, null when it is not a number. Thousands commas are allowed. */
export function parseCell(v: string | undefined): number | null | undefined {
  const s = (v ?? "").trim();
  if (!s) return undefined;
  const n = Number(s.replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** A barcode or SKU as Excel tends to leave it: spaces, ".0" endings and lost leading zeros do not matter. */
export function codeKey(v: string | undefined): string {
  const s = (v ?? "").trim().replace(/\s+/g, "").replace(/\.0+$/, "").toLowerCase();
  if (/^\d+$/.test(s)) return s.replace(/^0+(?=\d)/, "");
  return s;
}
const nameKey = (v: string | undefined) => (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();

function indexBy(items: Existing[], key: (i: Existing) => string) {
  const m = new Map<string, Existing[]>();
  for (const i of items) { const k = key(i); if (k) m.set(k, [...(m.get(k) ?? []), i]); }
  return m;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000 + 0; // + 0 turns -0 into 0

export function buildPlan(file: Record<string, string>[], existing: Existing[], o: PlanOptions): ImportPlan {
  const byBarcode = indexBy(existing, (i) => codeKey(i.barcode));
  const bySku = indexBy(existing, (i) => codeKey(i.sku));
  const byName = indexBy(existing, (i) => nameKey(i.name));
  const cols = COLUMN[o.kind];
  const claimed = new Map<string, number>();
  const newNames = new Map<string, number>();
  const rows: PlanRow[] = [];

  file.forEach((raw, idx) => {
    const line = idx + 2;
    const name = (raw.name ?? "").trim();
    const base = { line, name, changes: [] as Change[], warnings: [] as string[], file: raw };
    const problem = (why: string): PlanRow => ({ ...base, kind: "problem", problem: why });

    // 1. Find the item.
    let item: Existing | undefined, by: PlanRow["matchedBy"];
    for (const [label, code, index] of [["barcode", codeKey(raw.barcode), byBarcode], ["sku", codeKey(raw.sku), bySku]] as const) {
      if (item || !code) continue;
      const hit = index.get(code) ?? [];
      if (hit.length > 1) { rows.push(problem(`The ${label} ${raw[label]} belongs to ${hit.length} items (${hit.slice(0, 3).map((h) => h.name).join(", ")}). Fix them first.`)); return; }
      if (hit.length === 1) { item = hit[0]; by = label; }
    }
    if (!item && name) {
      const hit = byName.get(nameKey(name)) ?? [];
      if (hit.length > 1) { rows.push(problem(`${hit.length} items are called "${name}". Add the barcode or SKU to tell them apart.`)); return; }
      if (hit.length === 1) { item = hit[0]; by = "name"; }
    }

    // 2. Nothing matched: a new item.
    if (!item) {
      if (!name) { rows.push(problem("No name, barcode or SKU that matches an item.")); return; }
      const twice = newNames.get(nameKey(name));
      if (twice) { rows.push(problem(`"${name}" is also on line ${twice}. Only one can be added.`)); return; }
      const price = parseCell(raw.price);
      if (o.kind === "product" && !(price && price > 0)) { rows.push(problem("A new item needs a selling price above 0.")); return; }
      newNames.set(nameKey(name), line);
      rows.push({ ...base, kind: "new" });
      return;
    }

    // 3. An item that exists: what would change?
    const first = claimed.get(item.id);
    if (first) { rows.push(problem(`Same item as line ${first}; only the first one is used.`)); return; }
    claimed.set(item.id, line);

    const changes: Change[] = [], warnings: string[] = [], errors: string[] = [];
    const cell = (f: Field) => { const k = cols[f]; return k ? (raw[k] ?? "").trim() : ""; };
    const number = (f: Field, min: number): number | undefined => {
      if (!o.enabled.has(f)) return undefined;
      const n = parseCell(cell(f));
      if (n === undefined) return undefined;
      if (n === null || n < min) { errors.push(`${FIELD_LABEL[f]} "${cell(f)}" is not a valid number.`); return undefined; }
      return n;
    };
    if (by !== "name" && name && nameKey(name) !== nameKey(item.name)) warnings.push(`The file calls it "${name}", the system calls it "${item.name}". Check the barcode or SKU.`);

    const stock = item.stock === undefined ? undefined : number("stock", 0);
    if (stock !== undefined && item.stock !== undefined) {
      const after = round3(stock), before = item.stock;
      if (after !== before) {
        changes.push({ field: "stock", before, after });
        if (before >= 10 && after < before / 2) warnings.push(`Stock drops from ${before} to ${after}, more than half.`);
        else if (before > 0 && after - before >= 100 && after > before * 5) warnings.push(`Stock rises from ${before} to ${after}, more than five times.`);
      }
    }
    const price = o.kind === "product" ? number("price", 0) : undefined;
    if (price !== undefined) {
      const after = Math.round(price);
      if (after <= 0) errors.push(`Selling price "${cell("price")}" must be above 0.`);
      else if (after !== item.price) {
        changes.push({ field: "price", before: item.price ?? 0, after });
        const was = item.price ?? 0;
        if (was > 0 && Math.abs(after - was) / was > 0.3) warnings.push(`Price changes from ${was.toLocaleString("en-US")} to ${after.toLocaleString("en-US")}, more than 30%.`);
      }
    }
    const cost = number("cost", 0);
    if (cost !== undefined) {
      const after = Math.round(cost);
      if (after !== Math.round(item.cost ?? 0)) changes.push({ field: "cost", before: Math.round(item.cost ?? 0), after });
    }
    const nowPrice = (changes.find((c) => c.field === "price")?.after as number | undefined) ?? item.price;
    const nowCost = (changes.find((c) => c.field === "cost")?.after as number | undefined) ?? item.cost;
    if (o.kind === "product" && changes.some((c) => c.field === "price" || c.field === "cost") && nowCost && nowPrice && nowCost > nowPrice) warnings.push(`Cost ${nowCost.toLocaleString("en-US")} is above the selling price ${nowPrice.toLocaleString("en-US")}.`);

    if (o.enabled.has("category") && cell("category")) {
      const after = cell("category");
      if (after !== item.category) {
        changes.push({ field: "category", before: item.category, after });
        if (!o.categories.has(after.toLowerCase())) warnings.push(`"${after}" is a new category.`);
      }
    }
    if (o.enabled.has("unit") && cell("unit")) {
      const after = cell("unit").toLowerCase();
      if (!o.units.includes(after)) errors.push(`Unit "${cell("unit")}" is not one of: ${o.units.join(", ")}.`);
      else if (after !== (item.unit ?? "")) changes.push({ field: "unit", before: item.unit ?? "", after });
    }
    if (o.kind === "product" && o.enabled.has("tax_code") && cell("tax_code")) {
      const after = cell("tax_code").toUpperCase();
      if (!o.validTax(after)) errors.push(`Tax code "${cell("tax_code")}" must be A, B, C, D or E.`);
      else if (after !== (item.tax_code ?? o.defaultTax)) changes.push({ field: "tax_code", before: item.tax_code ?? o.defaultTax, after });
    }
    const low = number("low_stock", 0);
    if (low !== undefined && low !== (item.low_stock ?? 0)) changes.push({ field: "low_stock", before: item.low_stock ?? 0, after: round3(low) });

    if (errors.length) { rows.push({ ...problem(errors.join(" ")), id: item.id, matchedBy: by }); return; }
    rows.push({ ...base, kind: changes.length ? "update" : "same", name: item.name, id: item.id, matchedBy: by, changes, warnings });
  });

  const anyMatched = claimed.size > 0;
  const missing = anyMatched && o.enabled.has("stock")
    ? existing.filter((i) => !claimed.has(i.id) && i.stock !== undefined && i.stock > 0)
    : [];
  return { rows, missing };
}

export type Summary = { added: number; updated: number; same: number; problems: number; missing: number; warnings: number };
export function summarize(plan: ImportPlan): Summary {
  const n = (k: PlanRow["kind"]) => plan.rows.filter((r) => r.kind === k).length;
  return { added: n("new"), updated: n("update"), same: n("same"), problems: n("problem"), missing: plan.missing.length, warnings: plan.rows.filter((r) => r.warnings.length).length };
}

/** What the owner chose to save, ready to hand to the store. */
export type Selection = {
  news: PlanRow[];
  updates: { id: string; name: string; changes: Change[] }[];
  /** Items to set to zero stock because they were not in the file. */
  zero: { id: string; name: string; before: number }[];
};
export function selection(plan: ImportPlan, chosenLines: ReadonlySet<number>, zeroIds: ReadonlySet<string>): Selection {
  return {
    news: plan.rows.filter((r) => r.kind === "new" && chosenLines.has(r.line)),
    updates: plan.rows.filter((r) => r.kind === "update" && r.id && chosenLines.has(r.line)).map((r) => ({ id: r.id!, name: r.name, changes: r.changes })),
    zero: plan.missing.filter((m) => zeroIds.has(m.id)).map((m) => ({ id: m.id, name: m.name, before: m.stock ?? 0 })),
  };
}

/** One saved import, kept so the owner can see what changed and take the last one back. */
export type ItemImport = {
  id: string; store_id: string; kind: Kind; file_name: string;
  created_at: number; updated_at: number; by_id: string; by_name: string;
  added: number; updated: number; stock_up: number; stock_down: number; zeroed: number;
  /** The numbered stock sheet the stock changes of products were written on. */
  sheet_id?: string; sheet_no?: number;
  added_ids: string[];
  /** [item id, field, before, after]. Product stock lives on the sheet, not here. */
  changes: [string, Field, string | number, string | number][];
  /** True when the list of changes was too long to keep, so the import cannot be taken back. */
  no_undo?: boolean;
  undone_at?: number; undone_by?: string;
};
export const MAX_KEPT_CHANGES = 3000;

/** Where each field lives on the saved item. Stock is not here: it is written as stock movements, not as a field. */
export const PRODUCT_KEY: Partial<Record<Field, string>> = { price: "price", cost: "cost_price", category: "category", unit: "unit", tax_code: "tax_code", low_stock: "low_stock_threshold" };
export const RAW_KEY: Partial<Record<Field, string>> = { cost: "avg_cost", category: "category", unit: "unit", low_stock: "low_threshold" };
export const keyOf = (kind: Kind, f: Field) => (kind === "product" ? PRODUCT_KEY : RAW_KEY)[f];

/**
 * The value the store will really save for a change, or null when it must be refused.
 * The store calls this again at the moment of saving, so a screen can never push in a bad value.
 */
export function normalizeValue(kind: Kind, f: Field, v: unknown, o: { units: readonly string[]; validTax: (c: string) => boolean }): string | number | null {
  switch (f) {
    case "stock": case "low_stock": { const n = Number(v); return Number.isFinite(n) && n >= 0 ? round3(n) : null; }
    case "price": { const n = Number(v); return kind === "product" && Number.isSafeInteger(n) && n > 0 ? n : null; }
    case "cost": { const n = Number(v); return Number.isSafeInteger(n) && n >= 0 ? n : null; }
    case "category": { const s = typeof v === "string" ? v.trim() : ""; return s || null; }
    case "unit": { const s = typeof v === "string" ? v.trim().toLowerCase() : ""; return o.units.includes(s) ? s : null; }
    case "tax_code": { const s = typeof v === "string" ? v.trim().toUpperCase() : ""; return kind === "product" && o.validTax(s) ? s : null; }
  }
}

/** How much stock must be written so the item ends up at `counted`. Zero means nothing to write. */
export function stockDiff(current: number, counted: number): number { return round3(counted - current); }

/**
 * The count that takes back a stock change of `diff` while keeping anything sold or received since:
 * the stock now, less what the import added (or plus what it took away), never below zero.
 */
export function undoCounted(currentNow: number, diff: number): number { return round3(Math.max(0, currentNow - diff)); }

/** Field changes can be taken back only while the item still holds the value the import gave it. */
export const canRevert = (nowValue: unknown, importedValue: string | number) => String(nowValue ?? "") === String(importedValue);
