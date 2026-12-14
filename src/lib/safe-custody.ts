// Supervisor safe custody: cash dropped from closed shifts minus every recorded way it left the safe.
// Handing cash to the owner moves custody only; it is not an expense or revenue.
export type SafeMovement = {
  id: string; store_id: string; kind: "owner" | "bank"; amount: number;
  reference?: string; note?: string; recorded_by: string; confirmed_by?: string; created_at: number;
};
type ShiftLike = { closed_at?: number; cash_drop?: number };
type ExpenseLike = { shift_id?: string; amount: number; payment_method: string };

export function safeBalance(shifts: ShiftLike[], expenses: ExpenseLike[], movements: SafeMovement[], purchases: { paid_from?: string; on_credit?: boolean; total_cost: number }[] = []) {
  const drops = shifts.filter((s) => s.closed_at).reduce((n, s) => n + Math.max(0, s.cash_drop ?? 0), 0);
  // Supplier goods paid from the safe (GRN "safe"); returns refunded to the safe are negative rows.
  const safePurchases = purchases.filter((p) => p.paid_from === "safe" && !p.on_credit).reduce((n, p) => n + p.total_cost, 0);
  const safeExpenses = expenses.filter((e) => !e.shift_id && e.payment_method === "cash").reduce((n, e) => n + e.amount, 0) + safePurchases;
  const deposits = movements.filter((m) => m.kind === "bank").reduce((n, m) => n + m.amount, 0);
  const toOwner = movements.filter((m) => m.kind === "owner").reduce((n, m) => n + m.amount, 0);
  return { drops, safeExpenses, deposits, toOwner, expected: drops - safeExpenses - deposits - toOwner };
}

export function validMovement(amount: number, kind: SafeMovement["kind"], reference: string | undefined, available: number): string | null {
  if (!Number.isSafeInteger(amount) || amount <= 0) return "Enter a valid amount";
  if (amount > available) return "Amount is more than the cash expected in the safe";
  if (kind === "bank" && !reference?.trim()) return "Enter the deposit slip or reference number";
  return null;
}
