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

type OrderLike = { id: string; created_at: number; total_amount: number; delivery_fee?: number; items: { product_id: string; price: number; qty: number }[] };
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

export function vatReport(input: { month: string; vatRegistered: boolean; orders: OrderLike[]; purchases: PurchaseLike[]; products: ProductLike[] }): VatReport {
  const codeOf = new Map(input.products.map((p) => [p.id, validTaxCode(p.tax_code) ? p.tax_code : "A" as TaxCode]));
  const gross = new Map<TaxCode, number>();
  const days = new Map<string, VatDay>();
  let receipts = 0;
  const add = (code: TaxCode, amount: number, day: string) => {
    if (!amount) return;
    gross.set(code, (gross.get(code) ?? 0) + amount);
    const d = days.get(day) ?? { day, gross: 0, vat: 0 };
    d.gross += amount;
    days.set(day, d);
  };
  for (const o of input.orders) {
    if (monthKey(o.created_at) !== input.month) continue;
    receipts += o.total_amount < 0 ? 0 : 1;
    const day = dayKey(o.created_at);
    let itemsTotal = 0;
    for (const i of o.items) {
      const amt = Math.round(i.price * i.qty);
      itemsTotal += amt;
      add(codeOf.get(i.product_id) ?? "A", amt, day);
    }
    // Delivery fee and any service charge are standard-rated services.
    add("A", Math.round(o.total_amount - itemsTotal), day);
  }
  const reg = input.vatRegistered;
  const byCode: VatLine[] = TAX_CODES.map(({ code }) => {
    const g = gross.get(code) ?? 0;
    const vat = reg ? vatInside(g, RATE[code]) : 0;
    return { code, gross: g, vat, net: g - vat };
  }).filter((l) => l.gross !== 0);
  const outputVat = byCode.reduce((s, l) => s + l.vat, 0);
  const inputVat = reg ? input.purchases.filter((p) => p.vat_line && monthKey(p.date) === input.month).reduce((s, p) => s + Math.round(p.total_cost), 0) : 0;
  const dayList = [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ ...d, vat: reg ? vatInside(d.gross, VAT_STANDARD) : 0 }));
  // Daily VAT is shown at the standard rate only when every sale is code A; otherwise spread the month's VAT by share.
  const mixed = byCode.some((l) => l.code !== "A");
  const sales = byCode.reduce((s, l) => s + l.gross, 0);
  const daysOut = mixed && sales ? dayList.map((d) => ({ ...d, vat: Math.round((outputVat * d.gross) / sales) })) : dayList;
  return { registered: reg, month: input.month, byCode, sales, outputVat, inputVat, payable: outputVat - inputVat, days: daysOut, receipts, dueDate: vatDueDate(input.month) };
}
