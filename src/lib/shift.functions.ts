import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { secretMatches } from "./secret-hash";
import { shiftTotals, validHandover, transferTotals, shiftEvidence, type FundTransfer } from "./shift-controls";
import { settlementCash, type ReturnRecord } from "./return-cases";
import type { Profile, Shift, Order, Transaction, Purchase, Expense, VendorPayment } from "./store";
export const confirmHandover = createServerFn({ method: "POST" }).inputValidator(z.object({ shift_id: z.string(), evidence: z.string().max(1000000), counted_cash: z.number(), counted_mobile: z.number(), retained_float: z.number(), cash_drop: z.number(), witness_id: z.string(), witness_pin: z.string(), notes: z.string().max(1000).optional() })).handler(async ({ data }) => {
  const { readSessionCookie } = await import("./auth/session.server");
  const session = readSessionCookie();
  if (!session || session.role !== "staff") throw new Error("Sign in to confirm handover");
  if (!validHandover(data.counted_cash, data.retained_float, data.cash_drop, data.counted_mobile)) throw new Error("Cash retained plus cash handed over must equal your count");
  const { getSql } = await import("./db.server");
  return getSql().begin(async (tx) => {
    const [row] = await tx`select payload, revision from app_snapshots where key='global' for update`;
    if (!row) throw new Error("Store data unavailable");
    const snap = JSON.parse(String(row.payload)) as { profiles: Profile[]; shifts: Shift[]; orders: Order[]; transactions: Transaction[]; purchases: Purchase[]; expenses: Expense[]; vendorPayments?: VendorPayment[]; fundTransfers?: FundTransfer[]; riderHandovers?: { id: string; shift_id?: string; amount: number }[]; returnRecords?: ReturnRecord[] };
    const shift = snap.shifts.find((s) => s.id === data.shift_id);
    if (!shift || shift.cashier_id !== session.uid || shift.closed_at) throw new Error("Shift unavailable or already closed");
    const actor = snap.profiles.find((p) => p.id === session.uid && !p.disabled);
    if (!actor || !(actor.store_id === shift.store_id || actor.memberships?.some((m) => m.store_id === shift.store_id))) throw new Error("Shift account unavailable");
    const evidence = shiftEvidence(shift.id, [...snap.orders, ...snap.transactions, ...snap.purchases, ...snap.expenses, ...(snap.vendorPayments ?? []), ...(snap.fundTransfers ?? []), ...(snap.riderHandovers ?? []), ...settlementCash(snap.returnRecords ?? [])]);
    if (evidence !== data.evidence) throw new Error("Some shift records are still syncing; wait and confirm again");
    const witness = snap.profiles.find((p) => p.id === data.witness_id && !p.disabled && p.role === "staff");
    const role = witness?.memberships?.find((m) => m.store_id === shift.store_id)?.staff_role ?? (witness?.store_id === shift.store_id ? witness.staff_role : undefined);
    if (!witness || witness.id === session.uid || !role || role === "waiter" || !secretMatches(witness.staff_pin, data.witness_pin, witness.id, "staff_pin")) throw new Error("A different cashier or manager must confirm with their own PIN");
    const outflows = [...snap.purchases.filter((p) => !p.on_credit).map((p) => ({ shift_id: p.shift_id, amount: p.total_cost, method: p.payment_method })), ...snap.expenses.map((p) => ({ shift_id: p.shift_id, amount: p.amount, method: p.payment_method })), ...(snap.vendorPayments ?? [])];
    // Rider cash handed to this cashier is drawer cash of this shift.
    const handovers = (snap.riderHandovers ?? []).map((h) => ({ shift_id: h.shift_id, cash_delta: h.amount, bank_delta: 0 }));
    const totals = shiftTotals(shift.id, shift.opening_float, [...snap.orders, ...handovers, ...settlementCash(snap.returnRecords ?? [])], snap.transactions, outflows);
    const transfers = transferTotals(shift.id, snap.fundTransfers ?? []);
    totals.expected_cash += transfers.cash; totals.expected_mobile += transfers.mobile;
    const now = Date.now();
    const closed: Shift = { ...shift, ...totals, counted_cash: data.counted_cash, counted_mobile: data.counted_mobile, retained_float: data.retained_float, cash_drop: data.cash_drop, witness_id: witness.id, witness_name: witness.full_name, closed_at: now, updated_at: now, cash_variance: data.counted_cash - totals.expected_cash, mobile_variance: data.counted_mobile - totals.expected_mobile, notes: data.notes };
    snap.shifts = snap.shifts.map((s) => s.id === shift.id ? closed : s);
    await tx`update app_snapshots set payload=${JSON.stringify(snap)}, revision=${Number(row.revision) + 1}, updated_at=now() where key='global'`;
    return closed;
  });
});