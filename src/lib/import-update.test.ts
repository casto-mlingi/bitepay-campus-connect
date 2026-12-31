import test from "node:test";
import assert from "node:assert/strict";
import { buildPlan, codeKey, parseCell, selection, summarize, type Existing, type Field, type PlanOptions } from "./import-update";

const ALL: Field[] = ["stock", "price", "cost", "category", "unit", "tax_code", "low_stock"];
const opts = (over: Partial<PlanOptions> = {}): PlanOptions => ({
  kind: "product", enabled: new Set(ALL), units: ["pcs", "kg", "liters", "packet"], defaultTax: "A",
  validTax: (c) => ["A", "B", "C", "D", "E"].includes(c), categories: new Set(["groceries", "drinks"]), ...over,
});
const sugar: Existing = { id: "p1", name: "Sugar 1kg", barcode: "6001234567890", sku: "SUG-1", category: "Groceries", unit: "pcs", price: 3000, cost: 2400, low_stock: 5, stock: 20 };
const soda: Existing = { id: "p2", name: "Soda 500ml", barcode: "5449000000996", category: "Drinks", unit: "pcs", price: 1000, cost: 700, low_stock: 10, stock: 48, tax_code: "B" };
const rice: Existing = { id: "p3", name: "Rice 1kg", category: "Groceries", unit: "kg", price: 2800, cost: 2200, low_stock: 0, stock: 0 };
const items = [sugar, soda, rice];

test("numbers and codes read the way Excel leaves them", () => {
  assert.equal(parseCell(" 1,250 "), 1250);
  assert.equal(parseCell(""), undefined);
  assert.equal(parseCell("abc"), null);
  assert.equal(codeKey("0123 4567.0"), codeKey("1234567"));
  assert.equal(codeKey("SUG-1"), "sug-1");
});

test("a row is found by barcode, then SKU, then name, and nothing is guessed", () => {
  const plan = buildPlan([
    { barcode: "6001234567890", name: "Wrong name", stock: "25" },
    { sku: "sug-1", stock: "21" },
    { name: " soda  500ML ", stock: "40" },
  ], items, opts());
  assert.deepEqual([plan.rows[0], plan.rows[2]].map((r) => [r.id, r.matchedBy]), [["p1", "barcode"], ["p2", "name"]]);
  assert.match(plan.rows[0].warnings[0], /calls it "Wrong name"/);
  assert.equal(plan.rows[1].kind, "problem", "the second line for the same item is refused");
  assert.match(plan.rows[1].problem ?? "", /line 2/);
});

test("stock in the file becomes the stock now, up or down, and blank cells change nothing", () => {
  const plan = buildPlan([
    { name: "Sugar 1kg", stock: "35", price: "", category: "" },
    { name: "Soda 500ml", stock: "30" },
    { name: "Rice 1kg", stock: "0" },
  ], items, opts());
  const [a, b, c] = plan.rows;
  assert.deepEqual(a.changes, [{ field: "stock", before: 20, after: 35 }]);
  assert.deepEqual(b.changes, [{ field: "stock", before: 48, after: 30 }]);
  assert.equal(c.kind, "same");
});

test("every field that differs is listed with before and after", () => {
  const plan = buildPlan([{ name: "Sugar 1kg", stock: "20", price: "3,200", cost_price: "2500", category: "Baking", unit: "KG", tax_code: "b", low_stock_threshold: "8" }], items, opts());
  const r = plan.rows[0];
  assert.equal(r.kind, "update");
  assert.deepEqual(r.changes.map((c) => [c.field, c.before, c.after]), [
    ["price", 3000, 3200], ["cost", 2400, 2500], ["category", "Groceries", "Baking"], ["unit", "pcs", "kg"], ["tax_code", "A", "B"], ["low_stock", 5, 8],
  ]);
  assert.ok(r.warnings.some((w) => /new category/.test(w)), "a category nobody has is flagged, in case it is a typo");
});

test("switching a field off ignores its column", () => {
  const rows = [{ name: "Sugar 1kg", stock: "30", price: "9000" }];
  const noPrice = buildPlan(rows, items, opts({ enabled: new Set<Field>(["stock"]) }));
  assert.deepEqual(noPrice.rows[0].changes.map((c) => c.field), ["stock"]);
  const nothing = buildPlan(rows, items, opts({ enabled: new Set<Field>(["category"]) }));
  assert.equal(nothing.rows[0].kind, "same");
});

test("bad cells stop that row only and say why", () => {
  const plan = buildPlan([
    { name: "Sugar 1kg", stock: "twelve" },
    { name: "Soda 500ml", unit: "bottles" },
    { name: "Rice 1kg", tax_code: "Z" },
    { name: "Sugar 1kg", price: "0" },
    { name: "Soda 500ml", stock: "-4" },
  ], items, opts());
  assert.deepEqual(plan.rows.map((r) => r.kind), ["problem", "problem", "problem", "problem", "problem"]);
  assert.match(plan.rows[0].problem ?? "", /Stock "twelve"/);
  assert.match(plan.rows[1].problem ?? "", /Unit "bottles"/);
  assert.match(plan.rows[2].problem ?? "", /Tax code "Z"/);
});

test("big jumps and a cost above the price get a warning but are still allowed", () => {
  const plan = buildPlan([
    { name: "Soda 500ml", stock: "10", price: "1500", cost_price: "1700" },
    { name: "Sugar 1kg", stock: "400" },
  ], items, opts());
  assert.equal(plan.rows[0].kind, "update");
  assert.equal(plan.rows[0].warnings.length, 3);
  assert.ok(plan.rows[1].warnings.some((w) => /five times/.test(w)));
});

test("items that are not in the file are listed with stock above zero, only when the file matched something", () => {
  const plan = buildPlan([{ name: "Sugar 1kg", stock: "20" }], items, opts());
  assert.deepEqual(plan.missing.map((m) => m.id), ["p2"], "rice already has 0 so there is nothing to zero");
  assert.deepEqual(buildPlan([{ name: "Something else", price: "500" }], items, opts()).missing, [], "a file that matches nothing is probably the wrong file");
  assert.deepEqual(buildPlan([{ name: "Sugar 1kg", stock: "20" }], items, opts({ enabled: new Set<Field>(["price"]) })).missing, []);
});

test("new items need a name and a price, and the same new name cannot be added twice", () => {
  const plan = buildPlan([
    { name: "Salt 500g", price: "800" },
    { name: "salt 500G", price: "800" },
    { name: "Pepper", price: "" },
    { price: "500" },
  ], items, opts());
  assert.deepEqual(plan.rows.map((r) => r.kind), ["new", "problem", "problem", "problem"]);
  assert.deepEqual(summarize(plan), { added: 1, updated: 0, same: 0, problems: 3, missing: 0, warnings: 0 });
});

test("two items with one barcode or one name are never guessed between", () => {
  const twin: Existing = { ...soda, id: "p9", name: "Soda twin", barcode: "5449000000996" };
  const plan = buildPlan([{ barcode: "5449000000996", stock: "1" }, { name: "Cola", stock: "1" }], [sugar, soda, twin, { ...rice, id: "r1", name: "Cola" }, { ...rice, id: "r2", name: "cola" }], opts());
  assert.deepEqual(plan.rows.map((r) => r.kind), ["problem", "problem"]);
  assert.match(plan.rows[0].problem ?? "", /belongs to 2 items/);
  assert.match(plan.rows[1].problem ?? "", /2 items are called "Cola"/);
});

test("kitchen items have no price, tax code or barcode to compare", () => {
  const flour: Existing = { id: "r1", name: "Flour", category: "Grains", unit: "kg", cost: 1800, low_stock: 5, stock: 12 };
  const plan = buildPlan([{ name: "flour", stock: "9", avg_cost: "1900", low_threshold: "6", unit: "kg", price: "99999", tax_code: "E" }], [flour],
    opts({ kind: "raw", units: ["kg", "liters", "pcs"] }));
  assert.deepEqual(plan.rows[0].changes.map((c) => [c.field, c.before, c.after]), [["stock", 12, 9], ["cost", 1800, 1900], ["low_stock", 5, 6]]);
});

test("only the lines the owner ticked are handed on", () => {
  const plan = buildPlan([{ name: "Sugar 1kg", stock: "30" }, { name: "Soda 500ml", stock: "30" }, { name: "Salt", price: "800" }], items, opts());
  const picked = selection(plan, new Set([2, 4]), new Set(["p3", "p2"]));
  assert.deepEqual(picked.updates.map((u) => u.id), ["p1"]);
  assert.deepEqual(picked.news.map((n) => n.name), ["Salt"]);
  assert.deepEqual(picked.zero, [], "p2 was in the file, p3 has no stock: neither is 'missing'");
  const gone = selection(buildPlan([{ name: "Sugar 1kg", stock: "20" }], items, opts()), new Set(), new Set(["p2"]));
  assert.deepEqual(gone.zero, [{ id: "p2", name: "Soda 500ml", before: 48 }]);
});

test("the store re-checks every value it is about to save", async () => {
  const { normalizeValue, stockDiff, undoCounted, canRevert, keyOf } = await import("./import-update");
  const o = { units: ["pcs", "kg"], validTax: (c: string) => "ABCDE".includes(c) && c.length === 1 };
  assert.equal(normalizeValue("product", "price", 3200, o), 3200);
  assert.equal(normalizeValue("product", "price", 0, o), null);
  assert.equal(normalizeValue("product", "price", 12.5, o), null, "prices are whole shillings");
  assert.equal(normalizeValue("raw", "price", 500, o), null, "kitchen items have no selling price");
  assert.equal(normalizeValue("product", "stock", -1, o), null);
  assert.equal(normalizeValue("raw", "stock", 2.34567, o), 2.346);
  assert.equal(normalizeValue("product", "unit", " KG ", o), "kg");
  assert.equal(normalizeValue("product", "unit", "box", o), null);
  assert.equal(normalizeValue("product", "tax_code", "b", o), "B");
  assert.equal(normalizeValue("raw", "tax_code", "B", o), null);
  assert.equal(normalizeValue("product", "category", "  ", o), null);
  assert.equal(normalizeValue("product", "cost", "abc", o), null);
  assert.equal(keyOf("product", "cost"), "cost_price");
  assert.equal(keyOf("raw", "cost"), "avg_cost");
  assert.equal(keyOf("raw", "price"), undefined);
  assert.equal(stockDiff(20, 35), 15);
  assert.equal(stockDiff(0.1 + 0.2, 0.3), 0, "decimal noise is not a change");
  // Import raised 20 -> 35 (+15). Since then 6 were sold, so 29 are left: taking it back leaves 14, not 20.
  assert.equal(undoCounted(29, 15), 14);
  assert.equal(undoCounted(3, 15), 0, "never below zero");
  assert.equal(undoCounted(10, -8), 18, "an import that took 8 away gives 8 back");
  assert.equal(canRevert(3200, 3200), true);
  assert.equal(canRevert(3300, 3200), false, "someone changed it again, so it is left alone");
});
