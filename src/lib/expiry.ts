export type Batch = { item_id: string; expiry: string; pieces: number };

/** Typical shelf life in days by category, used until the item has its own history. */
const DEFAULTS: [RegExp, number][] = [[/veg|green|mboga/i, 4], [/fruit|matunda/i, 7], [/bak|bread|mkate/i, 3], [/meat|fish|nyama|samaki/i, 3], [/dairy|milk|yog|maziwa/i, 14], [/egg|mayai/i, 21]];

const iso = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

/** Last shelf life received for this item, else the category default, else blank. */
export function defaultExpiry(itemId: string, category: string, receipts: { received_at: number; lines: { item_id: string; expiry_date?: string }[] }[], now = Date.now()): string {
  for (const g of [...receipts].sort((a, b) => b.received_at - a.received_at)) {
    const line = g.lines.find((l) => l.item_id === itemId && l.expiry_date);
    if (line) { const days = Math.round((Date.parse(line.expiry_date!) - g.received_at) / 86_400_000); if (days > 0) return iso(now + days * 86_400_000); }
  }
  const match = DEFAULTS.find(([re]) => re.test(category));
  return match ? iso(now + match[1] * 86_400_000) : "";
}

/** First expired, first out: what is still on hand belongs to the latest-expiring batches. */
export function onHand(stock: number, batches: Batch[], today = iso(Date.now())) {
  let left = stock, expired = 0, next = "";
  for (const b of [...batches].sort((a, z) => z.expiry.localeCompare(a.expiry))) {
    const held = Math.min(left, b.pieces);
    if (held <= 0) break;
    left -= held;
    if (b.expiry < today) expired += held; else next = b.expiry;
  }
  return { expired, sellable: stock - expired, next };
}

/** The date `n` days after an ISO day (yyyy-mm-dd), in the device's calendar. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return iso(new Date(y, m - 1, d + n).getTime());
}

/** Pieces still on hand that go off within `days` days (same first-expired-first-out rule as onHand). */
export function expiringSoon(stock: number, batches: Batch[], today = iso(Date.now()), days = 7): number {
  const limit = addDays(today, days);
  let left = stock, soon = 0;
  for (const b of [...batches].sort((a, z) => z.expiry.localeCompare(a.expiry))) {
    const held = Math.min(left, b.pieces);
    if (held <= 0) break;
    left -= held;
    if (b.expiry >= today && b.expiry <= limit) soon += held;
  }
  return soon;
}
