import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { secretMatches } from "./secret-hash";
import { shiftTotals, validHandover, transferTotals, shiftEvidence, closeFigures, countFigures, mayCountShift, validCount, type FundTransfer } from "./shift-controls";
import { settlementCash, type ReturnRecord } from "./return-cases";
import type { Profile, Shift, Order, Transaction, Purchase, Expense, VendorPayment } from "./store";
export const confirmHandover = createServerFn({ method: "POST" }).inputValidator(z.object({ shift_id: z.string(), evidence: z.string().max(1000000), counted_cash: z.number().optional(), counted_mobile: z.number().optional(), retained_float: z.number().optional(), cash_drop: z.number().optional(), witness_id: z.string().optional(), witness_pin: z.string().optional(), notes: z.string().max(1000).optional() })).handler(async ({ data }) => {
  const { readSessionCookie } = await import("./auth/session.server");
  const session = readSessionCookie();
  if (!session || session.role !== "staff") throw new Error("Sign in to confirm handover");
  // With a receiver the older witnessed close applies (restaurants, hotels). Without one it is the simple close: no money is typed.
  const witnessed = data.witness_id != null;
  if (witnessed && !validHandover(data.counted_cash ?? NaN, data.retained_float ?? NaN, data.cash_drop ?? NaN, data.counted_mobile ?? NaN)) throw new Error("Cash retained plus cash handed over must equal your count");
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
    const witness = witnessed ? snap.profiles.find((p) => p.id === data.witness_id && !p.disabled && p.role === "staff") : undefined;
    const role = witness?.memberships?.find((m) => m.store_id === shift.store_id)?.staff_role ?? (witness?.store_id === shift.store_id ? witness.staff_role : undefined);
    if (witnessed && (!witness || witness.id === session.uid || !role || role === "waiter" || !secretMatches(witness.staff_pin, data.witness_pin ?? "", witness.id, "staff_pin"))) throw new Error("A different cashier or manager must confirm with their own PIN");
    const outflows = [...snap.purchases.filter((p) => !p.on_credit).map((p) => ({ shift_id: p.shift_id, amount: p.total_cost, method: p.payment_method })), ...snap.expenses.map((p) => ({ shift_id: p.shift_id, amount: p.amount, method: p.payment_method })), ...(snap.vendorPayments ?? [])];
    // Rider cash handed to this cashier is drawer cash of this shift.
    const handovers = (snap.riderHandovers ?? []).map((h) => ({ shift_id: h.shift_id, cash_delta: h.amount, bank_delta: 0 }));
    const totals = shiftTotals(shift.id, shift.opening_float, [...snap.orders, ...handovers, ...settlementCash(snap.returnRecords ?? [])], snap.transactions, outflows);
    const transfers = transferTotals(shift.id, snap.fundTransfers ?? []);
    totals.expected_cash += transfers.cash; totals.expected_mobile += transfers.mobile;
    const now = Date.now();
    const closed: Shift = witness
      ? { ...shift, ...totals, counted_cash: data.counted_cash, counted_mobile: data.counted_mobile, retained_float: data.retained_float, cash_drop: data.cash_drop, witness_id: witness.id, witness_name: witness.full_name, closed_at: now, updated_at: now, cash_variance: (data.counted_cash ?? 0) - totals.expected_cash, mobile_variance: (data.counted_mobile ?? 0) - totals.expected_mobile, notes: data.notes }
      : { ...shift, ...totals, ...closeFigures(shift.opening_float, totals.expected_cash), verified_close: true, closed_at: now, updated_at: now, notes: data.notes };
    snap.shifts = snap.shifts.map((s) => s.id === shift.id ? closed : s);
    await tx`update app_snapshots set payload=${JSON.stringify(snap)}, revision=${Number(row.revision) + 1}, updated_at=now() where key='global'`;
    return closed;
  });
});
/** After the cashier closed, a manager or the owner records the cash really in the drawer. The server works out the difference. */
export const confirmShiftCount = createServerFn({ method: "POST" }).inputValidator(z.object({ shift_id: z.string(), counted_cash: z.number(), note: z.string().max(500).optional() })).handler(async ({ data }) => {
  const { readSessionCookie } = await import("./auth/session.server");
  const session = readSessionCookie();
  if (!session || session.role !== "staff") throw new Error("Sign in to count the cash");
  if (!validCount(data.counted_cash)) throw new Error("Enter the cash as a whole number, 0 or more");
  const { getSql } = await import("./db.server");
  return getSql().begin(async (tx) => {
    const [row] = await tx`select payload, revision from app_snapshots where key='global' for update`;
    if (!row) throw new Error("Store data unavailable");
    const snap = JSON.parse(String(row.payload)) as { profiles: Profile[]; shifts: Shift[] };
    const shift = snap.shifts.find((s) => s.id === data.shift_id);
    if (!shift) throw new Error("Shift not found");
    const actor = snap.profiles.find((p) => p.id === session.uid && !p.disabled && p.role === "staff");
    const role = actor?.memberships?.find((m) => m.store_id === shift.store_id)?.staff_role ?? (actor?.store_id === shift.store_id ? actor.staff_role : undefined);
    if (!actor || !role) throw new Error("Shift account unavailable");
    const allowed = mayCountShift(role, actor.id, shift);
    if (!allowed.ok) throw new Error(allowed.reason);
    const now = Date.now();
    const history = [...(shift.count_history ?? []), ...(shift.counted_at ? [{ counted_cash: shift.counted_cash ?? 0, by_name: shift.counted_by_name ?? "", at: shift.counted_at }] : [])];
    const counted: Shift = { ...shift, ...countFigures(shift.opening_float, shift.expected_cash ?? 0, data.counted_cash), counted_cash: data.counted_cash, counted_at: now, counted_by_id: actor.id, counted_by_name: actor.full_name, count_note: data.note?.trim() || undefined, count_history: history.length ? history : undefined, updated_at: now };
    snap.shifts = snap.shifts.map((s) => s.id === shift.id ? counted : s);
    await tx`update app_snapshots set payload=${JSON.stringify(snap)}, revision=${Number(row.revision) + 1}, updated_at=now() where key='global'`;
    return counted;
  });
});
