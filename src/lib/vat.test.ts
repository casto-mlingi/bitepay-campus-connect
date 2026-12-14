import { test } from "node:test";
import assert from "node:assert/strict";
import { vatInside, vatReport, vatDueDate, saleTax, taxMode } from "./vat";

const t = (d: string) => new Date(`${d}T10:00:00`).getTime();

test("VAT inside an inclusive price", () => {
  assert.equal(vatInside(11800, 18), 1800);
  assert.equal(vatInside(-11800, 18), -1800);
  assert.equal(vatInside(5000, 0), 0);
});

test("due on the 20th of next month, moved past a weekend", () => {
  assert.equal(vatDueDate("2026-11"), "2026-12-21", "20 Dec 2026 is a Sunday");
  assert.equal(vatDueDate("2026-12"), "2027-01-20");
});

test("month report: standard and exempt items, delivery fee, refund, input VAT", () => {
  const products = [{ id: "milk", tax_code: "A" as const }, { id: "maize", tax_code: "E" as const }, { id: "soap" }];
  const orders = [
    { id: "1", created_at: t("2026-12-01"), total_amount: 11800 + 2000, items: [{ product_id: "milk", price: 5900, qty: 2 }, { product_id: "maize", price: 2000, qty: 1 }] },
    { id: "2", created_at: t("2026-12-02"), total_amount: 5900 + 2360, delivery_fee: 2360, items: [{ product_id: "soap", price: 5900, qty: 1 }] },
    { id: "cn", created_at: t("2026-12-03"), total_amount: -5900, items: [{ product_id: "milk", price: 5900, qty: -1 }] },
    { id: "old", created_at: t("2026-11-30"), total_amount: 99999, items: [{ product_id: "milk", price: 99999, qty: 1 }] },
  ];
  const purchases = [{ date: t("2026-12-05"), total_cost: 900, vat_line: true }, { date: t("2026-12-05"), total_cost: 5000 }, { date: t("2026-12-09"), total_cost: -180, vat_line: true }];
  const r = vatReport({ month: "2026-12", vatRegistered: true, orders, purchases, products });
  const A = r.byCode.find((l) => l.code === "A")!;
  assert.equal(A.gross, 11800 + 5900 + 2360 - 5900);
  assert.equal(A.vat, 2160);
  assert.equal(r.byCode.find((l) => l.code === "E")!.vat, 0);
  assert.equal(r.outputVat, 2160);
  assert.equal(r.inputVat, 720, "GRN VAT minus a return");
  assert.equal(r.payable, 1440);
  assert.equal(r.receipts, 2, "credit notes are not counted as receipts");
  assert.equal(r.days.reduce((s, d) => s + d.vat, 0), 2160);
});

test("a store without VRN charges no VAT and claims none", () => {
  const r = vatReport({ month: "2026-12", vatRegistered: false, orders: [{ id: "1", created_at: t("2026-12-01"), total_amount: 11800, items: [{ product_id: "x", price: 11800, qty: 1 }] }], purchases: [{ date: t("2026-12-02"), total_cost: 900, vat_line: true }], products: [] });
  assert.equal(r.outputVat, 0);
  assert.equal(r.inputVat, 0);
  assert.equal(r.sales, 11800);
});

test("store policy: no VRN or switched off = no VAT; default inclusive", () => {
  assert.equal(taxMode({}), "none");
  assert.equal(taxMode({ vrn_number: "40-1" }), "inclusive");
  assert.equal(taxMode({ vrn_number: "40-1", tax: { enabled: false } }), "none");
  assert.equal(taxMode({ vrn_number: "40-1", tax: { mode: "exclusive" } }), "exclusive");
  assert.equal(taxMode({ tax: { mode: "exclusive" } }), "none", "no VRN: never charge VAT");
});

test("till totals: inclusive shows VAT inside, exclusive adds it on standard items only", () => {
  const items = [{ product_id: "milk", price: 5000, qty: 2 }, { product_id: "maize", price: 2000, qty: 1 }];
  const code = (id: string) => (id === "maize" ? "E" as const : undefined);
  const inc = saleTax(items, { vrn_number: "x" }, code);
  assert.deepEqual([inc.subtotal, inc.vat, inc.total], [12000, 1525, 12000]);
  const exc = saleTax(items, { vrn_number: "x", tax: { mode: "exclusive" } }, code);
  assert.deepEqual([exc.subtotal, exc.vat, exc.total], [12000, 1800, 13800]);
  assert.deepEqual(exc.lines.map((l) => l.tax_code), ["A", "E"]);
  const none = saleTax(items, {}, code);
  assert.deepEqual([none.vat, none.total], [0, 12000]);
  assert.equal("tax_code" in none.lines[0], false, "no codes stamped when VAT is off");
});

test("report uses the VAT stamped on each sale, even after the setting changes", () => {
  const exclusiveSale = { id: "x", created_at: t("2026-12-04"), total_amount: 13800, vat_mode: "exclusive" as const, items: [{ product_id: "milk", price: 5000, qty: 2, tax_code: "A" as const }, { product_id: "maize", price: 2000, qty: 1, tax_code: "E" as const }] };
  const r = vatReport({ month: "2026-12", vatRegistered: false, orders: [exclusiveSale], purchases: [], products: [] });
  assert.equal(r.outputVat, 1800);
  assert.equal(r.sales, 13800);
  assert.equal(r.byCode.find((l) => l.code === "A")!.net, 10000);
  const refund = { ...exclusiveSale, id: "cn", total_amount: -13800, items: exclusiveSale.items.map((i) => ({ ...i, qty: -i.qty })) };
  assert.equal(vatReport({ month: "2026-12", vatRegistered: true, orders: [exclusiveSale, refund], purchases: [], products: [] }).outputVat, 0);
});
