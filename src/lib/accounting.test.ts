import { it } from "node:test";
import { strict as assert } from "node:assert";
import { buildLedger, isBalanced, saleEntry, trialBalance } from "./accounting";

const base = { purchases: [], expenses: [], cogs: 0, walletLiabilities: 0, inventoryValue: 0 };
it("cooked waste reduces inventory and profit, never cash or bank", () => {
  const e = buildLedger({ ...base, orders: [], cash: 0, bank: 0, wasteEntries: [{ id: "w", date: 1, amount: 1800 }] }).find((e) => e.id === "waste-w");
  assert.ok(e); if (!e) return;
  assert.equal(e.lines.find((l) => l.account === "6000")?.debit, 1800);
  assert.equal(e.lines.find((l) => l.account === "1200")?.credit, 1800);
  assert.equal(e.lines.some((l) => l.account === "1000" || l.account === "1010"), false); assert.ok(isBalanced(e));
});

it("sold-stock costs post once at sale dates and refunds reverse the same cost", () => {
  const entries = buildLedger({ ...base, orders: [], cash: 0, bank: 0, cogs: 0, costEntries: [{ id: "s", date: 2, amount: 250000 }, { id: "r", date: 3, amount: -250000 }] });
  const sale = entries.find((e) => e.id === "cogs-s");
  const refund = entries.find((e) => e.id === "cogs-r");
  assert.equal(sale?.date, 2);
  assert.equal(sale?.lines.find((l) => l.account === "5000")?.debit, 250000);
  assert.equal(refund?.lines.find((l) => l.account === "5000")?.credit, 250000);
  assert.equal(entries.find((e) => e.id === "cogs"), undefined);
  assert.ok(entries.every(isBalanced));
});

it("5,000 saved change clears 3,000 existing debt and leaves 2,000 credit", () => {
  const e = saleEntry({ id: "change-debt", created_at: 1, total_amount: 10000, cash_paid: 10000, cash_delta: 15000, bank_delta: 0, change_saved: 5000, change_debt_settled: 3000, payment_status: "paid" });
  assert.equal(e.lines.find((l) => l.account === "1100")?.credit, 3000);
  assert.equal(e.lines.find((l) => l.account === "2000")?.credit, 2000);
  assert.ok(isBalanced(e));
});

it("10,000 topup clears 7,000 receivable and creates 3,000 deposits", () => {
  const e = buildLedger({ ...base, orders: [], cash: 10000, bank: 0, walletTopups: [{ id: "t", amount: 10000, balance_before: -7000, tender: "cash", description: "Topup", created_at: 1 }] }).find((e) => e.id === "topup-t");
  assert.equal(e?.lines.find((l) => l.account === "1100")?.credit, 7000);
  assert.equal(e?.lines.find((l) => l.account === "2000")?.credit, 3000);
  assert.ok(e && isBalanced(e));
});
it("200 loyalty is an expense and wallet credit, never cash income", () => {
  const e = saleEntry({ id: "r", created_at: 1, total_amount: 10000, wallet_paid: 10000, cash_paid: 0, payment_status: "paid", loyalty_earned: 200 });
  assert.equal(e.lines.find((l) => l.account === "6000")?.debit, 200);
  assert.ok(isBalanced(e));
});

it("a wallet shortage is a 760 receivable, not wallet deposits", () => {
  const e = saleEntry({ id: "debt", created_at: 1, total_amount: 11000, wallet_paid: 10240, cash_paid: 0, payment_status: "paid" });
  assert.equal(e.lines.find((l) => l.account === "1100")?.debit, 760);
  assert.ok(isBalanced(e));
});
it("Lipa overpayment records full bank receipt and cash change", () => {
  const e = saleEntry({ id: "lipa", created_at: 1, total_amount: 15000, cash_paid: 15000, tender: "mobile", cash_delta: -5000, bank_delta: 20000, payment_status: "paid" });
  assert.equal(e.lines.find((l) => l.account === "1010")?.debit, 20000);
  assert.equal(e.lines.find((l) => l.account === "1000")?.credit, 5000);
  assert.ok(isBalanced(e));
});
it("saved 5,000 change is a liability, not extra sales", () => {
  const e = saleEntry({ id: "change", created_at: 1, total_amount: 10000, cash_paid: 10000, cash_delta: 15000, bank_delta: 0, change_saved: 5000, payment_status: "paid" });
  assert.equal(e.lines.find((l) => l.account === "2000")?.credit, 5000);
  assert.equal(e.lines.find((l) => l.account === "4000")?.credit, 10000);
  assert.ok(isBalanced(e));
});
it("returning saved change reduces cash and customer liability by 5,000", () => {
  const entries = buildLedger({ ...base, cash: 0, bank: 0, orders: [], walletPayouts: [{ id: "p", amount: 5000, created_at: 1 }] });
  const payout = entries.find((e) => e.id === "wallet-payout-p");
  assert.equal(payout?.lines.find((l) => l.account === "1000")?.credit, 5000);
  assert.equal(payout?.lines.find((l) => l.account === "2000")?.debit, 5000);
});

it("a cash sale increases cash and revenue by the exact amount", () => {
  const e = saleEntry({ id: "a", created_at: 1, total_amount: 15000, cash_paid: 15000, payment_status: "paid" });
  assert.ok(isBalanced(e));
  assert.deepEqual(e.lines.find((l) => l.account === "1000"), { account: "1000", debit: 15000, credit: 0 });
});

it("a refund reduces cash and revenue", () => {
  const e = saleEntry({ id: "r", created_at: 2, total_amount: -5000, cash_paid: -5000, payment_status: "paid" });
  assert.deepEqual(e.lines.find((l) => l.account === "1000"), { account: "1000", debit: 0, credit: 5000 });
  assert.deepEqual(e.lines.find((l) => l.account === "4000"), { account: "4000", debit: 5000, credit: 0 });
});

it("an unpaid bill is a receivable, not cash", () => {
  const e = saleEntry({ id: "u", created_at: 3, total_amount: 8000, payment_status: "unpaid" });
  assert.equal(e.lines.find((l) => l.account === "1100")?.debit, 8000);
  assert.equal(e.lines.find((l) => l.account === "1000"), undefined);
});

it("the trial balance always balances and ties to real cash", () => {
  const entries = buildLedger({
    ...base, cash: 12000, bank: 3000,
    orders: [{ id: "a", created_at: 1, total_amount: 10000, cash_paid: 10000, payment_status: "paid" }],
    expenses: [{ id: "x", date: 2, category: "Labor", description: "", amount: 2500, payment_method: "cash" }],
  });
  const tb = trialBalance(entries);
  assert.ok(tb.balanced);
  assert.equal(tb.rows.find((r) => r.code === "1000")?.debit, 12000);
  assert.equal(tb.rows.find((r) => r.code === "1010")?.debit, 3000);
});

import { saleEntry as vatSaleEntry } from "./accounting";
import { test as vatTest } from "node:test";
import vatAssert from "node:assert/strict";
vatTest("VAT charged on a sale is owed to TRA, not revenue", () => {
  const e = vatSaleEntry({ id: "o", created_at: 1, total_amount: 11800, vat_amount: 1800, cash_paid: 11800, tender: "cash", payment_status: "paid" });
  const line = (a: string) => e.lines.find((l) => l.account === a);
  vatAssert.equal(line("4000")?.credit, 10000);
  vatAssert.equal(line("2200")?.credit, 1800);
  vatAssert.equal(line("1000")?.debit, 11800);
  const refund = vatSaleEntry({ id: "c", created_at: 2, total_amount: -11800, vat_amount: -1800, cash_paid: -11800, tender: "cash", payment_status: "paid" });
  vatAssert.equal(refund.lines.find((l) => l.account === "2200")?.debit, 1800);
});

it("cash a rider still holds, and shortages, sit in Due from riders and the books stay balanced", () => {
  // One delivery paid in cash to the rider (5,000): the sale books it as cash in, but the drawer never got it.
  const order = { id: "o1", created_at: 10, total_amount: 5000, payment_status: "paid" as const, payments: [{ id: "p1", amount: 5000, tender: "cash" as const }] };
  const entries = buildLedger({ ...base, orders: [order], cash: 0, bank: 0, riderHeld: 4000, riderDebt: 1000 } as Parameters<typeof buildLedger>[0]);
  assert.ok(entries.every(isBalanced));
  const bal = trialBalance(entries);
  assert.equal(bal.balanced, true);
  const get = (code: string) => bal.rows.find((r) => r.code === code);
  assert.equal(get("1110")?.debit, 5000);
  assert.equal(get("1000"), undefined);
  assert.equal(get("3000"), undefined);
  // He hands in 4,000 and the 1,000 shortage is written off as an expense: cash +4000, debt gone, expense 1,000.
  const after = buildLedger({ ...base, orders: [order], expenses: [{ id: "e", date: 20, category: "Other", description: "Rider shortage written off", amount: 1000, payment_method: "cash" as const }], cash: 4000, bank: 0, riderHeld: 0, riderDebt: 0 } as Parameters<typeof buildLedger>[0]);
  const bal2 = trialBalance(after);
  assert.equal(bal2.balanced, true);
  assert.equal(bal2.rows.find((r) => r.code === "1000")?.debit, 4000);
  assert.equal(bal2.rows.find((r) => r.code === "6000")?.debit, 1000);
  assert.equal(bal2.rows.find((r) => r.code === "1110"), undefined);
  assert.equal(bal2.rows.find((r) => r.code === "3000"), undefined);
});

it("bank to M-Pesa is not a journal entry, but cash to M-Pesa is", () => {
  const ft = (id: string, from: "cash" | "bank", to: "cash" | "bank", from_account: "cash" | "bank" | "mpesa" | "airtel", to_account: "cash" | "bank" | "mpesa" | "airtel") => ({ id, amount: 9000, from, to, from_account, to_account, created_at: 5 });
  const entries = buildLedger({ ...base, orders: [], cash: 0, bank: 0, fundTransfers: [ft("i1", "bank", "bank", "bank", "mpesa"), ft("i2", "bank", "bank", "mpesa", "airtel"), ft("x1", "cash", "bank", "cash", "mpesa")] });
  assert.equal(entries.find((e) => e.id === "transfer-i1"), undefined);
  assert.equal(entries.find((e) => e.id === "transfer-i2"), undefined);
  const real = entries.find((e) => e.id === "transfer-x1");
  assert.ok(real); if (!real) return;
  assert.equal(real.lines.find((l) => l.account === "1000")?.credit, 9000);
  assert.equal(real.lines.find((l) => l.account === "1010")?.debit, 9000);
  assert.ok(isBalanced(real));
});
