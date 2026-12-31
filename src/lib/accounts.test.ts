import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNT_IDS, accountForReceipt, accountOf, accountRows, applyDelta, balanceOf, bankAndMobile, isInternalTransfer, methodOf, mobileTotal,
  negativeAccounts, planBalanceSet, shortfall, transferSides, withBalance, type Treasury,
} from "./accounts";
import { channelLabel } from "./shift-report";

const t0: Treasury = { cash: 100_000, bank: 400_000 };

test("an older treasury (cash and bank only) reads as zero on every mobile account", () => {
  assert.equal(balanceOf(t0, "mpesa"), 0);
  assert.equal(mobileTotal(t0), 0);
  assert.equal(bankAndMobile(t0), 400_000);
  assert.deepEqual(accountRows(t0).map((r) => r.id), [...ACCOUNT_IDS]);
  assert.equal(balanceOf(undefined, "cash"), 0);
});

test("money moves one account at a time and the books' bank line is bank plus every network", () => {
  let t = applyDelta(t0, "mpesa", 250_000);
  t = applyDelta(t, "airtel", 30_000);
  t = applyDelta(t, "bank", -150_000);
  assert.equal(balanceOf(t, "mpesa"), 250_000);
  assert.equal(balanceOf(t, "bank"), 250_000);
  assert.equal(balanceOf(t, "cash"), 100_000);
  assert.equal(mobileTotal(t), 280_000);
  assert.equal(bankAndMobile(t), 530_000);
  assert.deepEqual(t0, { cash: 100_000, bank: 400_000 }, "the old treasury is not changed");
  assert.equal(balanceOf(applyDelta(t, "cash", 0.4), "cash"), 100_000, "whole shillings only");
});

test("a treasury with extra fields keeps them", () => {
  const t = withBalance({ cash: 1, bank: 2, extra: "x" } as Treasury, "mixx", 5);
  assert.equal((t as Treasury & { extra: string }).extra, "x");
  assert.equal(balanceOf(t, "mixx"), 5);
});

test("a payment is refused when the account has too little, naming the account and both amounts", () => {
  const t = withBalance(t0, "mpesa", 50_000);
  assert.equal(shortfall(t, "mpesa", 50_000), null);
  assert.equal(shortfall(t, "cash", 100_000), null);
  const why = shortfall(t, "mpesa", 80_000);
  assert.match(why ?? "", /Not enough money in M-Pesa: it has TZS 50,000 and this needs TZS 80,000/);
  assert.match(shortfall(t, "airtel", 1) ?? "", /Airtel Money: it has TZS 0/);
  assert.ok(shortfall(withBalance(t0, "bank", -5), "bank", 1));
});

test("the account of a record: the one it names, else cash or bank from the old method", () => {
  assert.equal(accountOf({ account: "halotel", payment_method: "bank" }), "halotel");
  assert.equal(accountOf({ payment_method: "bank" }), "bank");
  assert.equal(accountOf({ method: "cash" }), "cash");
  assert.equal(accountOf({ paid_from: "bank" }), "bank");
  assert.equal(accountOf({}), "cash");
  assert.equal(accountOf({ account: "nonsense" as never, payment_method: "bank" }), "bank");
  assert.deepEqual(ACCOUNT_IDS.map(methodOf), ["cash", "bank", "bank", "bank", "bank", "bank", "bank"]);
});

test("customer money lands in cash, the named network, the bank for card, or other mobile money", () => {
  assert.equal(accountForReceipt("cash", "M-Pesa"), "cash");
  assert.equal(accountForReceipt(undefined), "cash");
  assert.equal(accountForReceipt("mobile", "M-Pesa"), "mpesa");
  assert.equal(accountForReceipt("mobile", "Mpesa"), "mpesa");
  assert.equal(accountForReceipt("mobile", "Mixx by Yas (Tigo Pesa)"), "mixx");
  assert.equal(accountForReceipt("mobile", "Airtel Money"), "airtel");
  assert.equal(accountForReceipt("mobile", "HaloPesa (Halotel)"), "halotel");
  assert.equal(accountForReceipt("mobile", "Bank / card"), "bank");
  assert.equal(accountForReceipt("mobile", "TTCL Pesa"), "mobile_other");
  assert.equal(accountForReceipt("mobile", undefined), "mobile_other");
  assert.equal(accountForReceipt("mobile", "Mobile money"), "mobile_other");
  // The same names the shift report uses.
  for (const [raw, id] of [["M-Pesa", "mpesa"], ["Mixx by Yas", "mixx"], ["Airtel Money", "airtel"], ["HaloPesa (Halotel)", "halotel"], ["Bank / card", "bank"], ["", "mobile_other"]] as const) {
    assert.equal(accountForReceipt("mobile", channelLabel(raw)), id, raw);
  }
});

test("transfers: old rows move between cash and bank; bank to a network is internal and leaves the drawer and the books alone", () => {
  assert.deepEqual(transferSides({ from: "cash" }), { from: "cash", to: "bank" });
  assert.deepEqual(transferSides({ from: "bank" }), { from: "bank", to: "cash" });
  assert.equal(isInternalTransfer({ from: "cash" }), false);
  assert.equal(isInternalTransfer({ from: "bank", from_account: "bank", to_account: "mpesa", to: "bank" }), true);
  assert.equal(isInternalTransfer({ from: "bank", from_account: "airtel", to_account: "cash", to: "cash" }), false);
  assert.equal(isInternalTransfer({ from: "cash", from_account: "cash", to_account: "halotel", to: "bank" }), false);
});

test("setting a balance records who, when, why and the change; nothing changes without a real change", () => {
  let n = 0;
  const base = { store_id: "s1", by_id: "u1", by_name: "Gwamaka", now: 1_800_000_000_000, newId: () => `adj-${++n}` };
  const ok = planBalanceSet(t0, { ...base, account: "mpesa", amount: 300_000, reason: "M-Pesa app balance" });
  assert.ok(ok.ok);
  assert.equal(balanceOf(ok.treasury, "mpesa"), 300_000);
  assert.equal(balanceOf(ok.treasury, "bank"), 400_000);
  assert.deepEqual(ok.row, { id: "adj-1", store_id: "s1", account: "mpesa", before: 0, after: 300_000, reason: "M-Pesa app balance", by_id: "u1", by_name: "Gwamaka", created_at: 1_800_000_000_000 });

  const neg = planBalanceSet({ ...t0, bank: -250_000 }, { ...base, account: "bank", amount: 120_000, reason: "Bank statement" });
  assert.ok(neg.ok);
  assert.equal(neg.row.before, -250_000);
  assert.deepEqual(negativeAccounts({ ...t0, bank: -250_000 }).map((a) => a.id), ["bank"]);

  for (const bad of [
    { amount: -1, reason: "x ok" }, { amount: 1.5, reason: "fine" }, { amount: Number.NaN, reason: "fine" },
    { amount: 5, reason: "  " }, { amount: 5, reason: "ab" }, { amount: 100_000, reason: "same as now" },
  ]) assert.equal(planBalanceSet(t0, { ...base, account: "cash", ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(planBalanceSet(t0, { ...base, account: "paypal" as never, amount: 5, reason: "nope" }).ok, false);
});

test("every payment channel the till offers lands in the right account", () => {
  const want: Record<string, string> = { "M-Pesa": "mpesa", "Mixx by Yas (Tigo Pesa)": "mixx", "Airtel Money": "airtel", "HaloPesa": "halotel", "TTCL Pesa": "mobile_other", "Bank": "bank", "Bank / card": "bank" };
  for (const [channel, account] of Object.entries(want)) assert.equal(accountForReceipt("mobile", channel), account, channel);
  assert.equal(accountForReceipt("mobile", undefined), "mobile_other");
  assert.equal(accountForReceipt("cash", "M-Pesa"), "cash");
});
