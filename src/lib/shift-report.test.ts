import test from "node:test";
import assert from "node:assert/strict";
import { buildShiftReport, shiftReportHtml, channelLabel, openForText, type ReportData, type ReportLine } from "./shift-report";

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
  assert.deepEqual(paid.map((l) => [l.label, l.amount]), [["Cash", 10000], ["Bank / card", 0], ["M-Pesa", 5000], ["Mixx by Yas", 0], ["Airtel Money", 0], ["HaloPesa (Halotel)", 0], ["Other mobile money", 0], ["Customer wallet", 3000], ["Total received", 15000]]);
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
  assert.equal(r.receiver, "Juma");
});

test("the printed report: X says nothing is closed, Z has signatures, copies are marked, text is escaped", () => {
  const x = shiftReportHtml(buildShiftReport(shift, data(), all), { storeName: "Asante <Supermarket>" });
  assert.match(x, /X REPORT/); assert.match(x, /nothing closed/); assert.match(x, /Asante &lt;Supermarket&gt;/); assert.match(x, /X report: a check only/); assert.match(x, /Z report is the final one/); assert.match(x, /Close shift &amp; print Z report/); assert.doesNotMatch(x, /Receiver:/);
  const closed = { ...(shift as object), closed_at: 9_000, expected_cash: 65300, expected_mobile: 5500, counted_cash: 65300, counted_mobile: 5500, witness_name: "Juma" } as never;
  const z = shiftReportHtml(buildShiftReport(closed, data(), all), { copy: true });
  assert.match(z, /Z REPORT · COPY/); assert.match(z, /Receiver: Juma/); assert.match(z, /65,300/);
});

test("there is no separate bank and mobile money section: banks and networks live in Paid by customers only", () => {
  const cashOnly = data({ transactions: [], purchases: [], expenses: [], vendorPayments: [], fundTransfers: [], riderHandovers: [], returnRecords: [], orders: [sale("o1", { total_amount: 4000, cash_delta: 4000, tender: "cash" })] });
  for (const d of [cashOnly, data()]) {
    const r = buildShiftReport(shift, d, all);
    assert.ok(!r.sections.some((x) => /mobile|bank/i.test(x.title)), "no bank / mobile section");
    const text = JSON.stringify(r.sections);
    assert.doesNotMatch(text, /Expected bank|Expected mobile|Received by mobile|Counted mobile/);
  }
  assert.deepEqual(buildShiftReport(shift, cashOnly, all).sections.map((x) => x.title), ["Sales", "Paid by customers", "Cash in drawer"]);
  assert.equal(buildShiftReport(shift, data(), all).expectedMobile, 5500, "the figure is still kept for the payments check");
});

test("every network is listed even with nothing on it, and what each took is split by network", () => {
  const mixed = data({ transactions: [], purchases: [], expenses: [], vendorPayments: [], fundTransfers: [], riderHandovers: [], returnRecords: [], orders: [
    sale("o1", { total_amount: 1000, cash_delta: 1000, tender: "cash" }),
    sale("o2", { total_amount: 2000, bank_delta: 2000, tender: "mobile", pay_channel: "Mixx by Yas (Tigo Pesa)" }),
    sale("o3", { total_amount: 3000, bank_delta: 3000, tender: "mobile", pay_channel: "HaloPesa" }),
    sale("o4", { total_amount: 4000, bank_delta: 4000, tender: "mobile", pay_channel: "Bank / card" }),
    sale("o5", { total_amount: 500, bank_delta: 500, tender: "mobile" }),
    sale("o6", { total_amount: 700, bank_delta: 700, tender: "mobile", pay_channel: "AzamPesa" }),
    sale("o7", { total_amount: 800, bank_delta: 800, tender: "mobile", pay_channel: "Mpesa" }),
  ] });
  const r = buildShiftReport(shift, mixed, all);
  const paid = lines(r, "Paid by customers");
  assert.deepEqual(paid.map((l) => [l.label, l.amount]), [["Cash", 1000], ["Bank / card", 4000], ["M-Pesa", 800], ["Mixx by Yas", 2000], ["Airtel Money", 0], ["HaloPesa (Halotel)", 3000], ["AzamPesa", 700], ["Other mobile money", 500], ["Customer wallet", 0], ["Total received", 12000]]);
  assert.equal(r.expectedMobile, 11000, "the split never changes the total");
});

test("one name per network, whatever the till stored", () => {
  for (const [raw, label] of [["M-Pesa", "M-Pesa"], ["Mpesa", "M-Pesa"], ["Vodacom M-Pesa", "M-Pesa"], ["Mixx by Yas (Tigo Pesa)", "Mixx by Yas"], ["Yas", "Mixx by Yas"], ["Tigo Pesa", "Mixx by Yas"], ["Airtel Money", "Airtel Money"], ["HaloPesa", "HaloPesa (Halotel)"], ["Halotel", "HaloPesa (Halotel)"],
    ["TTCL Pesa", "TTCL Pesa"], ["Bank", "Bank / card"], ["Bank / card", "Bank / card"], ["AzamPesa", "AzamPesa"], ["Mobile money", "Other mobile money"], ["  ", "Other mobile money"], [undefined, "Other mobile money"]] as const) assert.equal(channelLabel(raw), label, String(raw));
});

test("an open shift older than a day is flagged as one that was never closed; a fresh or closed one is not", () => {
  const DAY = 86_400_000, HOUR = 3_600_000;
  const opened = Date.UTC(2026, 11, 22, 0, 48);
  const old = { ...(shift as object), opened_at: opened } as never;
  const r = buildShiftReport(old, data(), all, { now: opened + 8 * DAY + 23 * HOUR + 5 * 60_000 });
  assert.equal(r.openFor, "8 days 23 h");
  assert.deepEqual(r.warnings.map((w) => w.kind), ["stale"]);
  assert.equal(r.warnings[0].days, 8);
  assert.match(r.warnings[0].text, /open for 8 days 23 h/);
  const fresh = buildShiftReport(old, data(), all, { now: opened + 5 * HOUR + 20 * 60_000 });
  assert.equal(fresh.openFor, "5 h 20 min");
  assert.deepEqual(fresh.warnings, []);
  const closed = buildShiftReport({ ...(old as object), closed_at: opened + 9 * DAY, expected_cash: 1, expected_mobile: 0, counted_cash: 1, counted_mobile: 0 } as never, data(), all, { now: opened + 10 * DAY });
  assert.deepEqual(closed.warnings, []);
  assert.equal(closed.openFor, undefined);
  assert.match(shiftReportHtml(r), /WARNING/); assert.match(shiftReportHtml(r), /Open for/); assert.match(shiftReportHtml(r), /8 days 23 h/);
  assert.doesNotMatch(shiftReportHtml(fresh), /WARNING/);
  assert.equal(openForText(0), "0 min"); assert.equal(openForText(DAY), "1 day 0 h"); assert.equal(openForText(3 * HOUR), "3 h");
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
  assert.equal(get(lines(r, "Cash in drawer"), "Other adjustments"), undefined);
});

test("a shift closed without counting: the report says the manager counts it; once counted it shows the count, the difference and who counted", () => {
  const closed = { ...(shift as object), closed_at: 9_000, verified_close: true, expected_cash: 65300, expected_mobile: 5500, retained_float: 50000, cash_drop: 15300 } as never;
  const z = buildShiftReport(closed, data(), all);
  assert.equal(z.kind, "Z");
  const cash = lines(z, "Cash in drawer");
  assert.equal(get(cash, "Cash count")?.text, "Manager counts it");
  for (const gone of ["Counted cash", "Shortage", "Surplus", "Difference", "Float left in drawer", "Handed to manager / safe"]) assert.equal(get(cash, gone), undefined, gone);
  const html = shiftReportHtml(z);
  assert.match(html, /Manager:/); assert.doesNotMatch(html, /Received by/); assert.doesNotMatch(html, /Receiver:/);

  const counted = { ...(closed as object), counted_cash: 64800, cash_variance: -500, counted_at: 12_000, counted_by_id: "m", counted_by_name: "Neema" } as never;
  const c = buildShiftReport(counted, data(), all);
  const cl = lines(c, "Cash in drawer");
  assert.equal(get(cl, "Counted cash")?.amount, 64800);
  assert.equal(get(cl, "Shortage")?.amount, -500);
  assert.equal(get(cl, "Shortage")?.tone, "bad");
  assert.equal(get(cl, "Cash count"), undefined);
  assert.equal(get(cl, "Float left in drawer"), undefined, "those were the system's assumption, not something anyone said");
  assert.equal(c.countedBy, "Neema");
  assert.match(shiftReportHtml(c), /Counted by/); assert.match(shiftReportHtml(c), /Neema/);
});

test("sales the same cashier rang during the shift's hours but on another shift (or none) are reported as missing, never silently left out", () => {
  const opened = 1_000_000, now = opened + 10 * 3_600_000;
  const mine = { ...(shift as object), opened_at: opened } as never;
  const row = (id: string, over: Record<string, unknown>) => ({ id, store_id: "s1", cashier_id: "u1", created_at: opened + 3_600_000, total_amount: 1000, ...over });
  const d = (orders: unknown[]) => data({ orders, transactions: [], purchases: [], expenses: [], vendorPayments: [], fundTransfers: [], riderHandovers: [], returnRecords: [] });
  const r = buildShiftReport(mine, d([
    row("a", { shift_id: "SH1", total_amount: 800, cash_delta: 800, tender: "cash" }),
    row("b", { shift_id: "SH-other", total_amount: 5000 }),
    row("c", { total_amount: 2500 }),
    row("d", { shift_id: "SH-other", total_amount: 700, cashier_id: "someone-else" }),
    row("e", { shift_id: "SH-other", total_amount: 900, created_at: opened - 1 }),
    row("f", { shift_id: "SH-other", total_amount: 900, created_at: now + 1 }),
    row("g", { shift_id: "SH-other", total_amount: -400, is_reversal: true }),
    row("h", { shift_id: "SH-other", total_amount: 3000, store_id: "s2" }),
  ]), all, { now });
  assert.equal(get(lines(r, "Sales"), "Net sales")?.amount, 800, "the report still adds up only what is on the shift");
  const w = r.warnings.find((x) => x.kind === "outside")!;
  assert.equal(w.count, 2); assert.equal(w.amount, 7500);
  assert.match(w.text, /2 sales \(TZS 7,500\) by Amina/); assert.match(w.text, /some on no shift at all/); assert.match(w.text, /missing from this report/);
  assert.match(shiftReportHtml(r), /WARNING/); assert.match(shiftReportHtml(r), /missing from this report/); assert.match(shiftReportHtml(r), /Sales of this shift only/);
  assert.deepEqual(buildShiftReport(mine, d([row("a", { shift_id: "SH1", total_amount: 800, cash_delta: 800, tender: "cash" })]), all, { now }).warnings, [], "nothing outside, nothing flagged");
  const closed = buildShiftReport({ ...(mine as object), closed_at: opened + 2 * 3_600_000, expected_cash: 50800, counted_cash: 50800, cash_variance: 0 } as never, d([row("b", { shift_id: "SH-other", total_amount: 5000 }), row("late", { shift_id: "SH-other", total_amount: 111, created_at: opened + 3 * 3_600_000 })]), all, { now });
  assert.equal(closed.warnings.find((x) => x.kind === "outside")?.count, 1, "a closed shift looks only up to its closing time");
});

test("sales rung offline and not sent yet are flagged on an open report, not on a closed one", () => {
  const x = buildShiftReport(shift, data(), all, { now: 5_000, queuedSales: { count: 3, amount: 12000 } });
  const w = x.warnings.find((q) => q.kind === "queued")!;
  assert.equal(w.count, 3); assert.equal(w.amount, 12000);
  assert.match(w.text, /3 sales \(TZS 12,000\) rung offline are waiting to be sent/);
  assert.equal(buildShiftReport(shift, data(), all, { now: 5_000, queuedSales: { count: 0, amount: 0 } }).warnings.length, 0);
  const closed = { ...(shift as object), closed_at: 9_000, verified_close: true, expected_cash: 1 } as never;
  assert.equal(buildShiftReport(closed, data(), all, { now: 12_000, queuedSales: { count: 3, amount: 12000 } }).warnings.some((q) => q.kind === "queued"), false);
});

test("sales a person set aside show on both the open and the closed report, with the reason, and are not in the totals", () => {
  const aside = { count: 1, amount: 4500, reasons: ["Customer not found"] };
  const x = buildShiftReport(shift, data(), all, { now: 5_000, asideSales: aside });
  const w = x.warnings.find((q) => q.kind === "aside")!;
  assert.equal(w.count, 1); assert.equal(w.amount, 4500);
  assert.match(w.text, /1 sale \(TZS 4,500\) could not be sent and was set aside/); assert.match(w.text, /Customer not found/); assert.match(w.text, /Not in these totals/);
  assert.match(shiftReportHtml(x), /set aside/);
  const closed = { ...(shift as object), closed_at: 9_000, verified_close: true, expected_cash: 1 } as never;
  assert.equal(buildShiftReport(closed, data(), all, { now: 12_000, asideSales: aside }).warnings.some((q) => q.kind === "aside"), true, "the manager reads it on the Z report too");
  assert.equal(buildShiftReport(shift, data(), all, { now: 5_000, asideSales: { count: 0, amount: 0, reasons: [] } }).warnings.length, 0);
});
