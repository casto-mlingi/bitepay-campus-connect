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
