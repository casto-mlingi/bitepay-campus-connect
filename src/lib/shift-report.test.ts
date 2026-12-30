import test from "node:test";
import assert from "node:assert/strict";
import { buildShiftReport, shiftReportHtml, type ReportData, type ReportLine } from "./shift-report";

const shift = { id: "SH1", store_id: "s1", cashier_id: "u1", cashier_name: "Amina", opened_at: 1_000, opening_float: 50000, opened_on: "Phone" } as never;
const sale = (id: string, over: Record<string, unknown>) => ({ id, shift_id: "SH1", store_id: "s1", created_at: Number(id.replace(/\D/g, "")) * 1000, ...over });
const data = (over: Partial<Record<keyof ReportData, unknown>> = {}): ReportData => ({
  orders: [
    sale("o1", { receipt_no: "R-20261231-001", total_amount: 10000, cash_delta: 10000, cash_paid: 10000, tender: "cash", vat_amount: 1525 }),
    sale("o2", { receipt_no: "R-20261231-002", total_amount: 5000, bank_delta: 5000, cash_paid: 5000, tender: "mobile", pay_channel: "M-Pesa", vat_amount: 763 }),
    sale("o3", { receipt_no: "R-20261231-003", total_amount: 3000, wallet_paid: 3000 }),
    sale("o4", { receipt_no: "CN-1", total_amount: -2000, cash_delta: -2000, is_reversal: true, vat_amount: -305 }),
    { id: "other", shift_id: "SH2", total_amount: 99999, cash_delta: 99999 },
  ],
  transactions: [
    { id: "t1", shift_id: "SH1", type: "topup", tender: "cash", amount: 4000 },
    { id: "t2", shift_id: "SH1", type: "topup", tender: "mobile", amount: 1000 },
    { id: "t3", shift_id: "SH1", type: "deduction", wallet_payout: true, amount: 500 },
    { id: "t4", shift_id: "SH1", order_id: "o3", type: "deduction", amount: 3000 },
  ],
  purchases: [{ shift_id: "SH1", total_cost: 2000, payment_method: "bank" }, { shift_id: "SH1", total_cost: 800, payment_method: "cash" }, { shift_id: "SH1", total_cost: 9999, payment_method: "cash", on_credit: true }],
  expenses: [{ shift_id: "SH1", amount: 1200, payment_method: "cash" }],
  vendorPayments: [{ shift_id: "SH1", amount: 600, method: "cash" }],
  fundTransfers: [{ id: "f1", store_id: "s1", shift_id: "SH1", amount: 1500, from: "cash", created_at: 1 }],
  riderHandovers: [{ shift_id: "SH1", amount: 7000 }],
  returnRecords: [{ kind: "settlement", id: "rs:c:0", store_id: "s1", case_id: "c:0", supplier: "Azam", outcome: "credited", amount: 900, method: "cash", shift_id: "SH1", date: 1, by_id: "u", by_name: "U", created_at: 1 }],
  ...over,
} as unknown as ReportData);
const all = { delivery: true, wallets: true, vat: true };
const lines = (r: ReturnType<typeof buildShiftReport>, title: string) => r.sections.find((s) => s.title === title)!.lines;
const get = (ls: ReportLine[], label: string) => ls.find((l) => l.label === label);

test("every figure of expected cash is listed and the lines add up to it", () => {
  const r = buildShiftReport(shift, data(), all);
  // 50,000 +10,000 -2,000 +4,000 -500 +7,000 +900 -1,200 -800 -600 -1,500
  assert.equal(r.expectedCash, 65300);
  assert.equal(r.kind, "X");
  const cash = lines(r, "Cash in drawer");
  const expected = cash.findIndex((l) => l.label === "Expected cash");
  assert.equal(cash.slice(0, expected).reduce((n, l) => n + (l.amount ?? 0), 0), 65300, "lines before the total add up to it");
  assert.equal(get(cash, "Other adjustments"), undefined, "nothing unexplained");
  for (const [label, amount] of [["Starting float", 50000], ["Cash sales", 10000], ["Cash refunds", -2000], ["Wallet top-ups in cash", 4000], ["Wallet balance paid out in cash", -500], ["Rider cash handed in", 7000], ["Supplier credits taken in cash", 900],
    ["Paid from drawer: expenses", -1200], ["Paid from drawer: purchases", -800], ["Paid from drawer: supplier payments", -600], ["Moved from drawer to bank", -1500]] as const) assert.equal(get(cash, label)?.amount, amount, label);
  // mobile money: +5,000 sales +1,000 top-up −2,000 bank purchase +1,500 moved in from the drawer
  assert.equal(r.expectedMobile, 5500);
  const mob = lines(r, "Mobile money");
  assert.equal(mob.slice(0, mob.findIndex((l) => l.label === "Expected mobile money")).reduce((n, l) => n + (l.amount ?? 0), 0), 5500);
});

test("sales part: receipt count, numbers, net sales, VAT and how customers paid", () => {
  const r = buildShiftReport(shift, data(), all);
  const s = lines(r, "Sales");
  assert.equal(get(s, "Receipts")?.text, "3 sales · 1 refund");
  assert.equal(get(s, "Receipt numbers")?.text, "R-20261231-001 to R-20261231-003");
  assert.equal(get(s, "Gross sales")?.amount, 18000);
  assert.equal(get(s, "Returns and refunds")?.amount, -2000);
  assert.equal(get(s, "Net sales")?.amount, 16000);
  assert.equal(get(s, "VAT included in net sales")?.amount, 1525 + 763 - 305);
  const paid = lines(r, "Paid by customers");
  assert.deepEqual(paid.map((l) => [l.label, l.amount]), [["Cash", 10000], ["M-Pesa", 5000], ["Customer wallet", 3000]]);
});

test("rider cash and wallet lines appear only when delivery / wallets are on, but money is never hidden", () => {
  const quiet = data({ riderHandovers: [], transactions: [], returnRecords: [], fundTransfers: [], purchases: [], expenses: [], vendorPayments: [], orders: [sale("o1", { total_amount: 4000, cash_delta: 4000, tender: "cash" })] });
  const off = buildShiftReport(shift, quiet, { delivery: false, wallets: false, vat: false });
  const labels = [...lines(off, "Cash in drawer"), ...lines(off, "Sales"), ...lines(off, "Paid by customers")].map((l) => l.label);
  for (const hidden of ["Rider cash handed in", "Wallet top-ups in cash", "Customer wallet", "VAT included in net sales"]) assert.ok(!labels.includes(hidden), `${hidden} hidden`);
  const on = buildShiftReport(shift, quiet, all);
  const onLabels = [...lines(on, "Cash in drawer"), ...lines(on, "Sales"), ...lines(on, "Paid by customers")].map((l) => l.label);
  for (const shown of ["Rider cash handed in", "Wallet top-ups in cash", "Customer wallet", "VAT included in net sales"]) assert.ok(onLabels.includes(shown), `${shown} shown`);
  // delivery switched off later, but a rider handed cash in on this shift: it still shows
  const stillThere = buildShiftReport(shift, data({ transactions: [] }), { delivery: false, wallets: false, vat: false });
  assert.equal(get(lines(stillThere, "Cash in drawer"), "Rider cash handed in")?.amount, 7000);
});

test("a closed shift keeps its stored figures; what the lines cannot explain shows as Other adjustments", () => {
  const closed = { ...(shift as object), closed_at: 9_000, expected_cash: 65800, expected_mobile: 5500, counted_cash: 65000, cash_variance: -800, retained_float: 50000, cash_drop: 15000, counted_mobile: 5500, mobile_variance: 0, witness_name: "Juma", notes: "Short <800>" } as never;
  const r = buildShiftReport(closed, data(), all);
  assert.equal(r.kind, "Z");
  const cash = lines(r, "Cash in drawer");
  assert.equal(get(cash, "Expected cash")?.amount, 65800);
  assert.equal(get(cash, "Other adjustments")?.amount, 500, "stored expected is 500 more than the lines explain");
  assert.equal(cash.slice(0, cash.findIndex((l) => l.label === "Expected cash")).reduce((n, l) => n + (l.amount ?? 0), 0), 65800, "still adds up");
  assert.equal(get(cash, "Shortage")?.amount, -800);
  assert.equal(get(cash, "Shortage")?.tone, "bad");
  assert.equal(get(cash, "Handed to manager / safe")?.amount, 15000);
  assert.equal(get(lines(r, "Mobile money"), "Difference")?.amount, 0);
  assert.equal(r.receiver, "Juma");
});

test("the printed report: X says nothing is closed, Z has signatures, copies are marked, text is escaped", () => {
  const x = shiftReportHtml(buildShiftReport(shift, data(), all), { storeName: "Asante <Supermarket>" });
  assert.match(x, /X REPORT/); assert.match(x, /nothing closed/); assert.match(x, /Asante &lt;Supermarket&gt;/); assert.match(x, /Close the shift to get the Z report/); assert.doesNotMatch(x, /Receiver:/);
  const closed = { ...(shift as object), closed_at: 9_000, expected_cash: 65300, expected_mobile: 5500, counted_cash: 65300, counted_mobile: 5500, witness_name: "Juma" } as never;
  const z = shiftReportHtml(buildShiftReport(closed, data(), all), { copy: true });
  assert.match(z, /Z REPORT · COPY/); assert.match(z, /Receiver: Juma/); assert.match(z, /65,300/);
});

test("a shift with no mobile money keeps that section off the report", () => {
  const cashOnly = data({ transactions: [], purchases: [], expenses: [], vendorPayments: [], fundTransfers: [], riderHandovers: [], returnRecords: [], orders: [sale("o1", { total_amount: 4000, cash_delta: 4000, tender: "cash" })] });
  const r = buildShiftReport(shift, cashOnly, all);
  assert.deepEqual(r.sections.map((x) => x.title), ["Sales", "Paid by customers", "Cash in drawer"]);
  const withMobile = buildShiftReport(shift, data(), all);
  assert.ok(withMobile.sections.some((x) => x.title === "Mobile money"));
});

test("payments made during the shift are listed, and each lowers expected cash or expected mobile money by its method", () => {
  const base = data({ transactions: [], purchases: [], vendorPayments: [], fundTransfers: [], riderHandovers: [], returnRecords: [], expenses: [] });
  const none = buildShiftReport(shift, base, all);
  assert.equal(none.sections.some((x) => x.title === "Payments made"), false);
  const paid = [
    { shift_id: "SH1", amount: 3000, payment_method: "cash", category: "Transport", description: "Fuel for delivery" },
    { shift_id: "SH1", amount: 2000, payment_method: "bank", category: "Utilities", description: "Airtime" },
    { shift_id: "SH2", amount: 9999, payment_method: "cash", category: "Other", description: "Another shift" },
  ];
  const r = buildShiftReport(shift, data({ transactions: [], purchases: [], vendorPayments: [], fundTransfers: [], riderHandovers: [], returnRecords: [], expenses: paid }), all);
  assert.equal(r.expectedCash, none.expectedCash - 3000, "the cash payment lowers expected cash only");
  assert.equal(r.expectedMobile, none.expectedMobile - 2000, "the mobile payment lowers expected mobile money only");
  const list = lines(r, "Payments made");
  assert.deepEqual(list.map((l) => [l.label, l.amount]), [["Transport: Fuel for delivery (cash)", -3000], ["Utilities: Airtime (mobile money)", -2000], ["Total paid out", -5000]]);
  assert.equal(get(lines(r, "Cash in drawer"), "Paid from drawer: expenses")?.amount, -3000);
  assert.equal(get(lines(r, "Mobile money"), "Paid by bank/mobile: expenses")?.amount, -2000);
  assert.equal(get(lines(r, "Cash in drawer"), "Other adjustments"), undefined);
});
