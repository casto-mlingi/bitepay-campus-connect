/**
 * VAT report for a month: output VAT on sales (from orders, VAT-inclusive
 * prices), input VAT on supplier invoices (GRN VAT rows, account 1300) and the
 * amount the business pays TRA through its VAT return by the 20th of the next
 * month. Pure: no device or server state. Fiscal receipts (EFD/VFD) only report
 * sales to TRA; paying is the return (see settings TaxPaymentNote).
 */

/** TRA tax codes used on fiscal receipts: A standard 18%; B–E carry no VAT. */
export type TaxCode = "A" | "B" | "C" | "D" | "E";
export const TAX_CODES: { code: TaxCode; label: string; rate: number }[] = [
  { code: "A", label: "Standard rate 18%", rate: 18 },
  { code: "B", label: "Special rate", rate: 0 },
  { code: "C", label: "Zero-rated", rate: 0 },
  { code: "D", label: "Special relief", rate: 0 },
  { code: "E", label: "Exempt", rate: 0 },
];
export const VAT_STANDARD = 18;
const RATE: Record<TaxCode, number> = { A: 18, B: 0, C: 0, D: 0, E: 0 };
export const validTaxCode = (c: unknown): c is TaxCode => typeof c === "string" && c in RATE;

/** VAT inside a VAT-inclusive amount (signed: refunds give negative VAT). */
export function vatInside(amount: number, rate: number): number {
  if (!rate) return 0;
  const v = Math.round((Math.abs(amount) * rate) / (100 + rate));
  return amount < 0 ? -v : v;
}

/* ---------- Store tax settings ---------- */

/** Owner's VAT policy (Settings → Tax). Unset fields keep the old behaviour: VAT counted inside prices when the store has a VRN. */
export type TaxSettings = {
  /** false = VAT off even with a VRN. */
  enabled?: boolean;
  /** inclusive: shelf price already holds VAT. exclusive: VAT 18% is added at the till. */
  mode?: "inclusive" | "exclusive";
  /** Print the VAT line on receipts (default on). */
  show_on_receipt?: boolean;
  /** Tax code given to new items (default A). */
  default_code?: TaxCode;
};
type TaxStore = { vrn_number?: string; tax?: TaxSettings } | null | undefined;

/** VAT applies only to a VAT-registered store (VRN) that has not switched it off. */
export const vatActive = (store: TaxStore) => !!store?.vrn_number?.trim() && store?.tax?.enabled !== false;
export const taxMode = (store: TaxStore): "none" | "inclusive" | "exclusive" => (vatActive(store) ? (store?.tax?.mode === "exclusive" ? "exclusive" : "inclusive") : "none");

/** VAT of one line: inside an inclusive amount, or on top of an exclusive one. Signed. */
export function lineVat(amount: number, code: TaxCode, mode: "inclusive" | "exclusive"): number {
  const rate = RATE[code] ?? 0;
  if (!rate) return 0;
  if (mode === "inclusive") return vatInside(amount, rate);
  const v = Math.round((Math.abs(amount) * rate) / 100);
  return amount < 0 ? -v : v;
}

type SaleItem = { product_id: string; price: number; qty: number; tax_code?: TaxCode };

/**
 * One rule for every till, the online shop and the server: subtotal, VAT and
 * what the customer pays. Exclusive mode adds VAT per line; inclusive mode only
 * shows the VAT already inside the prices.
 */
export function saleTax<T extends SaleItem>(items: T[], store: TaxStore, codeOf: (productId: string) => TaxCode | undefined) {
  const mode = taxMode(store);
  const fallback = validTaxCode(store?.tax?.default_code) ? store!.tax!.default_code! : "A";
  const lines: (T & { tax_code?: TaxCode })[] = items.map((i) => (mode === "none" ? i : { ...i, tax_code: validTaxCode(i.tax_code) ? i.tax_code : codeOf(i.product_id) ?? fallback }));
  const subtotal = Math.round(items.reduce((s, i) => s + i.price * i.qty, 0));
  const vat = mode === "none" ? 0 : lines.reduce((s, i) => s + lineVat(Math.round(i.price * i.qty), (i.tax_code ?? "A") as TaxCode, mode), 0);
  return { mode, lines, subtotal, vat, total: mode === "exclusive" ? subtotal + vat : subtotal };
}

/** Order fields to store with a sale so reports, receipts and refunds never depend on later setting changes. */
export const orderTaxFields = (t: ReturnType<typeof saleTax>) => (t.mode === "none" ? {} : { vat_mode: t.mode, vat_amount: t.vat });

/* ---------- Monthly VAT report ---------- */

type OrderLike = { id: string; created_at: number; total_amount: number; delivery_fee?: number; vat_mode?: "inclusive" | "exclusive"; items: { product_id: string; price: number; qty: number; tax_code?: TaxCode }[] };
type PurchaseLike = { date: number; total_cost: number; vat_line?: boolean };
type ProductLike = { id: string; tax_code?: TaxCode };

export type VatLine = { code: TaxCode; gross: number; vat: number; net: number };
export type VatDay = { day: string; gross: number; vat: number };
export type VatReport = {
  registered: boolean;
  month: string;
  byCode: VatLine[];
  sales: number;
  outputVat: number;
  inputVat: number;
  /** Positive: pay TRA. Negative: credit to carry forward / claim. */
  payable: number;
  days: VatDay[];
  receipts: number;
  dueDate: string;
};

export const monthKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const dayKey = (t: number) => { const d = new Date(t); return `${monthKey(t)}-${String(d.getDate()).padStart(2, "0")}`; };

/** The 20th of the next month, moved past a weekend (public holidays are not known here). */
export function vatDueDate(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m, 20); // month index m = next month
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Sales stamped with a VAT mode count as charged then, whatever the setting is now.
 * Older sales (no stamp) count VAT inside the price only while the store is VAT registered.
 */
export function vatReport(input: { month: string; vatRegistered: boolean; orders: OrderLike[]; purchases: PurchaseLike[]; products: ProductLike[] }): VatReport {
  const codeOf = new Map(input.products.map((p) => [p.id, validTaxCode(p.tax_code) ? p.tax_code : "A" as TaxCode]));
  const codes = new Map<TaxCode, { gross: number; vat: number }>();
  const days = new Map<string, VatDay>();
  let receipts = 0, anyVat = false;
  const add = (code: TaxCode, gross: number, vat: number, day: string) => {
    if (!gross && !vat) return;
    const c = codes.get(code) ?? { gross: 0, vat: 0 };
    c.gross += gross; c.vat += vat; codes.set(code, c);
    const d = days.get(day) ?? { day, gross: 0, vat: 0 };
    d.gross += gross; d.vat += vat; days.set(day, d);
  };
  for (const o of input.orders) {
    if (monthKey(o.created_at) !== input.month) continue;
    receipts += o.total_amount < 0 ? 0 : 1;
    const charged = !!o.vat_mode || input.vatRegistered;
    const mode = o.vat_mode ?? "inclusive";
    if (o.vat_mode) anyVat = true;
    const day = dayKey(o.created_at);
    let linesGross = 0;
    for (const i of o.items) {
      const code = validTaxCode(i.tax_code) ? i.tax_code : codeOf.get(i.product_id) ?? "A";
      const amt = Math.round(i.price * i.qty);
      const vat = charged ? lineVat(amt, code, mode) : 0;
      const gross = mode === "exclusive" ? amt + vat : amt;
      linesGross += gross;
      add(code, gross, vat, day);
    }
    // Delivery fees and service charges are standard-rated and charged as priced (VAT inside).
    const rest = Math.round(o.total_amount - linesGross);
    add("A", rest, charged ? lineVat(rest, "A", "inclusive") : 0, day);
  }
  const reg = input.vatRegistered || anyVat;
  const byCode: VatLine[] = TAX_CODES.map(({ code }) => {
    const c = codes.get(code) ?? { gross: 0, vat: 0 };
    return { code, gross: c.gross, vat: c.vat, net: c.gross - c.vat };
  }).filter((l) => l.gross !== 0);
  const outputVat = byCode.reduce((s, l) => s + l.vat, 0);
  const inputVat = input.vatRegistered ? input.purchases.filter((p) => p.vat_line && monthKey(p.date) === input.month).reduce((s, p) => s + Math.round(p.total_cost), 0) : 0;
  const sales = byCode.reduce((s, l) => s + l.gross, 0);
  return { registered: reg, month: input.month, byCode, sales, outputVat, inputVat, payable: outputVat - inputVat, days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)), receipts, dueDate: vatDueDate(input.month) };
}
