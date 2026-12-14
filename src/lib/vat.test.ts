import { test } from "node:test";
import assert from "node:assert/strict";
import { vatInside, vatReport, vatDueDate } from "./vat";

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
