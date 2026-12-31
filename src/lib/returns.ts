import type { Order } from "./store";

/** One line of a return. A line can carry its own reason and its own "held for inspection" choice; the call's values are the default. */
export type ReturnLine = { index: number; qty: number; reason?: string; held?: boolean };

/** One text for the whole credit note: the reason if every item has the same one, otherwise the distinct reasons together. */
export function reasonSummary(lines: ReturnLine[], reason = ""): string {
  const all = lines.map((l) => (l.reason ?? reason).trim()).filter(Boolean);
  return [...new Set(all)].join(", ");
}

/** Quantity of each sold line that has not come back yet. */
export function returnable(order: Order, orders: Order[]): number[] {
  const back = new Map<string, number>();
  for (const o of orders) if (o.reversal_of === order.id) for (const i of o.items) back.set(i.product_id, (back.get(i.product_id) ?? 0) - i.qty);
  return order.items.map((i) => {
    const used = Math.min(i.qty, back.get(i.product_id) ?? 0);
    back.set(i.product_id, (back.get(i.product_id) ?? 0) - used);
    return i.qty - used;
  });
}

/**
 * Negative lines and the share of the money paid that goes back.
 * `held`: the goods go to the GRN manager for inspection instead of straight back on the shelf.
 * Every line keeps the reason and the cost per unit, so a later loss can be valued.
 */
export function buildReturn(order: Order, orders: Order[], lines: ReturnLine[], held: boolean, reason = "", unitCost: (productId: string) => number = () => 0) {
  const left = returnable(order, orders);
  if (!lines.length || new Set(lines.map((l) => l.index)).size !== lines.length || lines.some((l) => !(l.qty > 0) || l.qty > (left[l.index] ?? 0))) return null;
  const gross = order.items.reduce((n, i) => n + i.price * i.qty, 0);
  const back = lines.reduce((n, l) => n + order.items[l.index].price * l.qty, 0);
  const ratio = gross > 0 ? back / gross : 0;
  return {
    items: lines.map((l) => {
      const { damaged: _legacy, held: _h, unit_cost: _u, return_reason: _r, ...item } = order.items[l.index];
      const why = (l.reason ?? reason).trim();
      return { ...item, qty: -l.qty, ...((l.held ?? held) ? { held: true } : {}), unit_cost: Math.round(unitCost(item.product_id) * 100) / 100, ...(why ? { return_reason: why } : {}) };
    }),
    ratio,
    amount: Math.round((order.total_amount - (order.delivery_fee ?? 0)) * ratio),
  };
}

/** What the receipt's QR code holds: just the receipt number, so any scanner (phone camera or USB gun) can read it. */
export const receiptScanText = (receiptNo: string) => receiptNo.trim();

/** The receipt number out of whatever a scanner read: spaces and new lines are dropped, and so is a "Receipt:" label. Dashes belong to the number. */
export function receiptFromScan(text: string): string {
  return text.replace(/[\r\n\t]+/g, " ").trim().replace(/^(receipt|rcpt)\s*[:#]\s*/i, "").trim();
}

/**
 * The credit note for a customer return: negative lines, the share of the money that goes back, and who approved it.
 * Cash or mobile money goes back the way the sale was paid. Goods held for inspection stay in inventory value until the
 * GRN manager decides, but the sale's cost always comes back off the cost of sales.
 * `cashier` is the person whose shift the money comes out of, which is not always the person who approved it.
 */
export function creditNoteFor(a: {
  original: Order; orders: Order[]; lines: ReturnLine[]; reason: string; held: boolean;
  unitCost: (productId: string) => number; id: string; receipt_no: string; now: number;
  shift_id?: string; cashier: { id: string; name: string };
  approved_by?: { id: string; name: string }; request_id?: string;
}) {
  const { original, lines } = a;
  const back = buildReturn(original, a.orders, lines, a.held, a.reason, a.unitCost);
  if (!back) return null;
  const why = reasonSummary(lines, a.reason);
  const mobile = original.tender === "mobile";
  const share = (v?: number) => (v == null ? undefined : -Math.round(v * back.ratio));
  const credit: Order = {
    ...original, id: a.id, receipt_no: a.receipt_no,
    items: back.items, total_amount: -back.amount, cash_paid: -back.amount, wallet_paid: 0,
    cost_amount: share(original.cost_amount), vat_amount: share(original.vat_amount),
    cash_delta: mobile ? 0 : -back.amount, bank_delta: mobile ? -back.amount : 0,
    loyalty_earned: 0, delivery_fee: 0, amount_received: undefined, change_returned: undefined, change_debt_settled: undefined, wallet_charge: undefined, debt_added: undefined, payments: [],
    created_at: a.now, status: "completed", shift_id: a.shift_id, cashier_id: a.cashier.id, cashier_name: a.cashier.name,
    is_reversal: true, reversal_of: original.id, cancel_reason: why,
    ...(a.approved_by ? { return_approved_by: a.approved_by.name, return_approved_by_id: a.approved_by.id } : {}),
    ...(a.request_id ? { return_request_id: a.request_id } : {}),
  };
  return { credit, amount: back.amount, why, mobile, anyHeld: lines.some((l) => l.held ?? a.held), heldItems: back.items.filter((i) => i.held) };
}
