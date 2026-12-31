import test from "node:test";
import assert from "node:assert/strict";
import { buildWasteRows, isWasteRow, nextWasteNo, wasteGroups, wasteLabel, wasteTotals, type WasteProduct, type WasteSource } from "./wastage";
import { grnPrintDocument } from "./grn-print";
import { wasteCsv, wasteReportDocument } from "./wastage-print";
import type { GoodsReceipt } from "./grn";

const products: WasteProduct[] = [
  { id: "p1", name: "Sprite 500ml", price: 1000, barcode: "54491069", cost_price: 700 },
  { id: "p2", name: "Grapes \"Asante\" <fresh>", price: 13000, sku: "GR-1", cost_price: 9500 },
];
let n = 0;
const newId = () => `id-${String(++n).padStart(4, "0")}`;
const base = { products, purchases: [] as WasteSource[], stock: new Map([["p1", 10], ["p2", 5]]), storeId: "s1", by: "Christina", now: 1_700_000_000_000, newId };

test("one sheet: every line shares a group and number, with cost and selling value fixed now", () => {
  const r = buildWasteRows({ ...base, lines: [{ productId: "p1", qty: 2, reason: "Expired" }, { productId: "p2", qty: 1, reason: "Damaged" }] });
  assert.ok(r.ok);
  assert.equal(r.rows.length, 2);
  assert.equal(r.no, 1);
  assert.ok(r.rows.every((x) => x.waste_group === r.id && x.waste_no === 1 && x.qty < 0 && x.waste_by === "Christina"));
  assert.deepEqual(r.rows.map((x) => [x.loss_value, x.waste_retail]), [[1400, 2000], [9500, 13000]]);
});

test("two lines of the same item share its stock; more than the stock is refused", () => {
  const ok = buildWasteRows({ ...base, lines: [{ productId: "p1", qty: 6, reason: "Expired" }, { productId: "p1", qty: 4, reason: "Damaged" }] });
  assert.ok(ok.ok);
  const bad = buildWasteRows({ ...base, lines: [{ productId: "p1", qty: 6, reason: "Expired" }, { productId: "p1", qty: 5, reason: "Damaged" }] });
  assert.equal(bad.ok, false);
  assert.match(bad.ok ? "" : bad.reason, /more than the stock: Sprite/);
  assert.equal(buildWasteRows({ ...base, lines: [] }).ok, false);
  assert.equal(buildWasteRows({ ...base, lines: [{ productId: "p1", qty: 0, reason: "Expired" }] }).ok, false);
});

test("numbers continue per store", () => {
  assert.equal(nextWasteNo([{ store_id: "s1", waste_no: 4 }, { store_id: "s2", waste_no: 9 }], "s1"), 5);
  assert.equal(wasteLabel({ id: "abcdef-12ab", no: 12 }), "WST-000012-12AB");
});

test("sheets are grouped, totalled and sorted; old rows are put together by day and person; stock-take rows are left out", () => {
  const sheet = buildWasteRows({ ...base, lines: [{ productId: "p1", qty: 2, reason: "Expired" }, { productId: "p2", qty: 1, reason: "Damaged" }] });
  assert.ok(sheet.ok);
  const old = (id: string, date: number, by: string): WasteSource => ({ id, store_id: "s1", date, qty: -1, total_cost: 0, product_id: "p1", raw_name: "Sprite 500ml", waste_reason: "Expired", waste_by: by });
  const stockTake: WasteSource = { ...old("st", 5, "Boss"), counted: 3, loss_value: 700 };
  const bought: WasteSource = { id: "b1", store_id: "s1", date: 1, qty: 10, total_cost: 7000, product_id: "p1", raw_name: "Sprite 500ml" };
  const groups = wasteGroups([...(sheet.rows as WasteSource[]), old("o1", 1_600_000_000_000, "Amina"), old("o2", 1_600_000_000_500, "Amina"), stockTake, bought], "s1", products);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].lines.length, 2);
  assert.equal(groups[0].cost, 1400 + 9500);
  assert.equal(groups[0].retail, 2000 + 13000);
  assert.equal(groups[1].lines.length, 2);
  assert.equal(groups[1].cost, 1400, "old rows use the average cost of what was bought (700 each)");
  assert.match(groups[1].label, /^WST-\d{8}-A$/);
  assert.equal(isWasteRow(stockTake), false);
  assert.deepEqual(wasteTotals(groups), { pieces: 5, cost: 10900 + 1400, retail: 15000 + 2000, lines: 4 });
});

test("the wastage report names the sheet, shows negative pieces and the total cost, and escapes names", () => {
  const r = buildWasteRows({ ...base, lines: [{ productId: "p2", qty: 2, reason: "Damaged" }] });
  assert.ok(r.ok);
  const groups = wasteGroups(r.rows as WasteSource[], "s1", products);
  const html = wasteReportDocument(groups, { storeName: "Asante <TZ>" });
  assert.match(html, /Adjust Number: <b>WST-000001-/);
  assert.match(html, /-2<\/td>/);
  assert.match(html, /Total wastage cost: <b>TZS 19,000<\/b>/);
  assert.match(html, /Grapes &quot;Asante&quot; &lt;fresh&gt;/);
  assert.ok(!html.includes("<fresh>") && !html.includes("<TZ>"));
  assert.match(html, /End of Report/);
  assert.match(wasteCsv(groups), /"WST-000001-.*","Grapes ""Asante"" <fresh>"/);
});

test("a GRN prints as its own page with side margins and no page-hiding tricks", () => {
  const grn = { id: "g-xyz-ca12", store_id: "s1", grn_no: 5, supplier: "Cocacola Kwanza", invoice_no: "DI1000094831", supplier_receipt_no: "1349", status: "posted", received_at: 1_798_700_000_000, lines: [{ id: "l1", item_id: "p1", name: "SPRITE 500ML", packs: 10, pack_size: 12, pack_price: 8475, discount: 0 }], gross_total: 170003, vat_amount: 25933 } as unknown as GoodsReceipt;
  const html = grnPrintDocument(grn, { storeName: "Asante Supermarkets", barcodes: new Map([["p1", "54491069"]]), receivedBy: "Medardi Kavishe" });
  assert.match(html, /@page\{size:A4;margin:12mm 12mm\}/);
  assert.match(html, /body\{padding:0 5mm/);
  assert.match(html, /GRN-000005-CA12/);
  assert.match(html, /54491069/);
  assert.match(html, /Received by: Medardi Kavishe/);
  assert.ok(!html.includes("visibility"), "must not hide the app to print");
});
