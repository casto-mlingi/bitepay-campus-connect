/**
 * The accounts a store keeps its money in: cash, a bank, and one account for each mobile money network.
 *
 * The treasury stores one number per account. Books and reports still see two lines, as before:
 * cash, and "bank and mobile money" (bank plus every network added together), so nothing in the ledger changes.
 * Records keep their `payment_method` ("cash" or "bank"); the new `account` field says which account exactly.
 * Whole shillings everywhere.
 */

export const MOBILE_IDS = ["mpesa", "mixx", "airtel", "halotel", "mobile_other"] as const;
export type MobileId = (typeof MOBILE_IDS)[number];
export type AccountId = "cash" | "bank" | MobileId;
export const ACCOUNT_IDS: readonly AccountId[] = ["cash", "bank", ...MOBILE_IDS];

export const ACCOUNT_LABEL: Record<AccountId, string> = {
  cash: "Cash on hand",
  bank: "Bank",
  mpesa: "M-Pesa",
  mixx: "Mixx by Yas",
  airtel: "Airtel Money",
  halotel: "HaloPesa (Halotel)",
  mobile_other: "Other mobile money",
};

/** Short names for narrow table columns. */
export const ACCOUNT_SHORT: Record<AccountId, string> = { cash: "Cash", bank: "Bank", mpesa: "M-Pesa", mixx: "Mixx", airtel: "Airtel", halotel: "Halotel", mobile_other: "Mobile" };

/** The older two-way choice kept on records. A network is "bank" there: it sits with bank in the books. */
export type Method = "cash" | "bank";
export type Treasury = { cash: number; bank: number; mobile?: Partial<Record<MobileId, number>> };

export const isAccountId = (v: unknown): v is AccountId => typeof v === "string" && (ACCOUNT_IDS as readonly string[]).includes(v);
export const isMobile = (id: AccountId): id is MobileId => id !== "cash" && id !== "bank";
export const methodOf = (id: AccountId): Method => (id === "cash" ? "cash" : "bank");

const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 0);

export const balanceOf = (t: Treasury | undefined, id: AccountId): number => (!t ? 0 : id === "cash" ? whole(t.cash) : id === "bank" ? whole(t.bank) : whole(t.mobile?.[id]));
export const mobileTotal = (t: Treasury | undefined): number => MOBILE_IDS.reduce((n, id) => n + balanceOf(t, id), 0);
/** What books and reports call "bank": the bank account and every mobile money account together. */
export const bankAndMobile = (t: Treasury | undefined): number => balanceOf(t, "bank") + mobileTotal(t);

/** A new treasury with `delta` (negative to spend) applied to one account. Other fields are kept as they are. */
export function applyDelta(t: Treasury | undefined, id: AccountId, delta: number): Treasury {
  return withBalance(t, id, balanceOf(t, id) + whole(delta));
}
export function withBalance(t: Treasury | undefined, id: AccountId, amount: number): Treasury {
  const cur: Treasury = { ...(t ?? { cash: 0, bank: 0 }), cash: balanceOf(t, "cash"), bank: balanceOf(t, "bank") };
  if (id === "cash" || id === "bank") return { ...cur, [id]: whole(amount) };
  return { ...cur, mobile: { ...(t?.mobile ?? {}), [id]: whole(amount) } };
}

/** The treasury back from the list screens get from the store (`accounts`). */
export function treasuryOf(rows: { id: AccountId; balance: number }[]): Treasury {
  return rows.reduce<Treasury>((t, r) => withBalance(t, r.id, r.balance), { cash: 0, bank: 0 });
}

/** The accounts as a list for screens: every account, in a fixed order, with its balance. */
export function accountRows(t: Treasury | undefined): { id: AccountId; label: string; balance: number }[] {
  return ACCOUNT_IDS.map((id) => ({ id, label: ACCOUNT_LABEL[id], balance: balanceOf(t, id) }));
}

/** Why a payment cannot be made from this account, or null when the money is there. Used by every payment that takes money out. */
export function shortfall(t: Treasury | undefined, id: AccountId, amount: number): string | null {
  const need = whole(amount), have = balanceOf(t, id);
  if (need <= have) return null;
  return `Not enough money in ${ACCOUNT_LABEL[id]}: it has TZS ${have.toLocaleString("en-US")} and this needs TZS ${need.toLocaleString("en-US")}. A supervisor or the owner can set the real balance (Finance, Treasury), or pay from another account.`;
}

/** Which account a record used: the one it names, else cash or the bank for older records that only know "cash" or "bank". */
export function accountOf(row: { account?: AccountId; payment_method?: Method; method?: Method; paid_from?: string }): AccountId {
  if (isAccountId(row.account)) return row.account;
  const m = row.payment_method ?? row.method ?? row.paid_from;
  return m === "bank" ? "bank" : "cash";
}

/**
 * Where money paid by a customer lands. Cash goes to cash. Mobile money goes to the network the cashier chose
 * ("Bank / card" goes to the bank); with no network named it goes to "Other mobile money".
 */
export function accountForReceipt(tender: "cash" | "mobile" | undefined, channel?: string | null): AccountId {
  if (tender !== "mobile") return "cash";
  const s = (channel ?? "").trim().toLowerCase();
  if (!s || s === "mobile money") return "mobile_other";
  if (/\bm-?pesa\b|vodacom/.test(s)) return "mpesa";
  if (/mixx|tigo|\byas\b/.test(s)) return "mixx";
  if (/airtel/.test(s)) return "airtel";
  if (/halo/.test(s)) return "halotel";
  if (/bank|card/.test(s)) return "bank";
  return "mobile_other";
}

/** A move between two accounts. Old rows only say where the money left from ("cash" or "bank") and went to the other. */
export type TransferLike = { from: Method; to?: Method; from_account?: AccountId; to_account?: AccountId };
export function transferSides(t: TransferLike): { from: AccountId; to: AccountId } {
  const from = t.from_account ?? t.from;
  const to = t.to_account ?? t.to ?? (t.from === "cash" ? "bank" : "cash");
  return { from, to };
}
/** Bank to a mobile network (or the reverse) changes neither the cash drawer nor the books: both sit in "bank and mobile money". */
export const isInternalTransfer = (t: TransferLike): boolean => { const s = transferSides(t); return methodOf(s.from) === methodOf(s.to); };

/** A balance somebody with the right to do so set by hand, kept for ever with who, when, and why. */
export type BalanceAdjustment = {
  id: string; store_id: string; account: AccountId;
  before: number; after: number;
  reason: string; by_id: string; by_name: string; created_at: number;
};

/** Checks and builds one balance setting. The change is `after - before` and must not be zero. */
export function planBalanceSet(
  t: Treasury | undefined,
  input: { store_id: string; account: AccountId; amount: number; reason: string; by_id: string; by_name: string; now: number; newId: () => string },
): { ok: true; treasury: Treasury; row: BalanceAdjustment } | { ok: false; reason: string } {
  const amount = input.amount;
  if (!isAccountId(input.account)) return { ok: false, reason: "Choose an account" };
  if (!Number.isSafeInteger(amount) || amount < 0) return { ok: false, reason: "Enter the balance as a whole amount, zero or more" };
  const reason = input.reason.trim();
  if (reason.length < 3) return { ok: false, reason: "Say why the balance is being set" };
  const before = balanceOf(t, input.account);
  if (amount === before) return { ok: false, reason: "That is already the balance" };
  return {
    ok: true,
    treasury: withBalance(t, input.account, amount),
    row: { id: input.newId(), store_id: input.store_id, account: input.account, before, after: amount, reason: reason.slice(0, 200), by_id: input.by_id, by_name: input.by_name, created_at: input.now },
  };
}

/** Accounts that are below zero right now (balances kept before every payment checked them). */
export const negativeAccounts = (t: Treasury | undefined) => accountRows(t).filter((a) => a.balance < 0);
