/**
 * The shift report, one shape for X (shift still open, nothing closes) and Z (shift closed).
 *
 * Every figure of "expected cash" is listed, so a shortage can be explained line by line. The lines use the same
 * sources as shiftTotals (shift-controls.ts), and any difference to the drawer total that this module does not
 * explain is shown as "Other adjustments", never hidden, so the lines always add up to the expected cash.
 *
 * Switched-off features stay off the paper: rider cash only when delivery is on, wallet lines only when
 * wallets are on, VAT only for VAT stores. A line with money in it always shows, whatever the switches say.
 */
import { shiftTotals, transferTotals, salesOutsideShift, STALE_SHIFT_MS, type FundTransfer } from "./shift-controls";
import { settlementCash, type ReturnRecord } from "./return-cases";
import type { Shift, ShiftStockLine, Order, Transaction, Purchase, Expense } from "./store";

export type ReportLine = { label: string; amount?: number; text?: string; strong?: boolean; tone?: "bad" | "good" };
export type ReportSection = { title: string; lines: ReportLine[] };
export type ShiftReport = {
  kind: "X" | "Z";
  shiftId: string;
  cashier: string;
  receiver?: string;
  /** A manager's count of the drawer, once made. */
  countedBy?: string;
  openedAt: number;
  closedAt?: number;
  openedOn?: string;
  sections: ReportSection[];
  expectedCash: number;
  expectedMobile: number;
  notes?: string;
  /** An open shift only: how long it has been open, e.g. "5 h 20 min" or "8 days 23 h". */
  openFor?: string;
  /** Things that make the figures incomplete or suspicious. Each is printed and shown on screen. */
  warnings: ReportWarning[];
};
export type ReportWarning = { kind: "stale" | "outside" | "queued" | "aside"; text: string; count?: number; amount?: number; days?: number };

type Outflow = { shift_id?: string; amount: number; method?: string };
export type ReportData = {
  orders: Order[];
  transactions: Transaction[];
  purchases: Purchase[];
  expenses: Expense[];
  vendorPayments: Outflow[];
  fundTransfers: FundTransfer[];
  riderHandovers: { shift_id?: string; amount: number }[];
  returnRecords: ReturnRecord[];
};
export type ReportFeatures = { delivery: boolean; wallets: boolean; vat: boolean };
export type ReportOptions = {
  describeLoss?: (l: ShiftStockLine) => string;
  /** For tests: the time the report is made at. */
  now?: number;
  /** Sales rung offline on this device and not sent yet: they are in no report until they are. */
  queuedSales?: { count: number; amount: number };
  /** Waiting sales a person gave up sending. Shown on the X and the Z report so the manager sees the money that is not in the totals. */
  asideSales?: { count: number; amount: number; reasons: string[] };
};

/** The networks every report lists, even with nothing on them, so the cashier sees where each shilling came in. */
export const MOBILE_NETWORKS = ["M-Pesa", "Mixx by Yas", "Airtel Money", "HaloPesa (Halotel)"] as const;
export const BANK_LABEL = "Bank / card";
export const OTHER_MOBILE = "Other mobile money";

/** One name per network, whatever the till stored ("Mixx by Yas (Tigo Pesa)", "Mpesa", nothing at all). */
export function channelLabel(raw?: string | null): string {
  const name = (raw ?? "").trim(), s = name.toLowerCase();
  if (!s || s === "mobile money") return OTHER_MOBILE;
  if (/\bm-?pesa\b|vodacom/.test(s)) return "M-Pesa";
  if (/mixx|tigo|\byas\b/.test(s)) return "Mixx by Yas";
  if (/airtel/.test(s)) return "Airtel Money";
  if (/halo/.test(s)) return "HaloPesa (Halotel)";
  if (/ttcl/.test(s)) return "TTCL Pesa";
  if (/bank|card/.test(s)) return BANK_LABEL;
  return name;
}

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** "5 h 20 min", "3 h", "8 days 23 h". */
export function openForText(ms: number): string {
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60_000);
  if (d >= 1) return `${d} day${d === 1 ? "" : "s"} ${h} h`;
  return h >= 1 ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);
const round = (n: number) => Math.round(n);

export function buildShiftReport(shift: Shift, data: ReportData, features: ReportFeatures, options: ReportOptions = {}): ShiftReport {
  const id = shift.id;
  const mine = data.orders.filter((o) => o.shift_id === id);
  const sales = mine.filter((o) => !o.is_reversal);
  const credits = mine.filter((o) => o.is_reversal);
  const cashOf = (o: Order) => o.cash_delta ?? (o.tender === "cash" ? o.cash_paid ?? 0 : 0);
  const mobOf = (o: Order) => o.bank_delta ?? (o.tender === "mobile" ? o.cash_paid ?? 0 : 0);

  const gross = sum(sales.map((o) => o.total_amount));
  const refunded = -sum(credits.map((o) => o.total_amount));
  const vat = sum(mine.map((o) => o.vat_amount ?? 0));
  const numbers = [...sales].sort((a, b) => a.created_at - b.created_at).map((o) => o.receipt_no).filter((n): n is string => !!n);

  const cashSales = sum(sales.map(cashOf)), cashRefunds = sum(credits.map(cashOf));
  const mobileByChannel = sales.reduce<Record<string, number>>((m, o) => { const v = mobOf(o); if (v) { const k = channelLabel(o.pay_channel); m[k] = (m[k] ?? 0) + v; } return m; }, {});
  const mobileSales = sum(Object.values(mobileByChannel));
  const bankSales = mobileByChannel[BANK_LABEL] ?? 0;
  const walletSales = sum(sales.map((o) => o.wallet_paid ?? o.wallet_charge ?? 0));
  const payLater = sum(sales.map((o) => o.debt_added ?? 0));

  const tx = data.transactions.filter((t) => t.shift_id === id && !t.order_id);
  const walletPayout = sum(tx.filter((t) => t.wallet_payout).map((t) => t.amount));
  const topCash = sum(tx.filter((t) => !t.wallet_payout && t.type === "topup" && t.tender === "cash").map((t) => t.amount));
  const rider = sum(data.riderHandovers.filter((h) => h.shift_id === id).map((h) => h.amount));
  const supplierCredit = sum(settlementCash(data.returnRecords).filter((s) => s.shift_id === id).map((s) => s.cash_delta));

  const outflows = {
    purchases: data.purchases.filter((p) => p.shift_id === id && !p.on_credit).map((p) => ({ amount: p.total_cost, method: p.payment_method })),
    expenses: data.expenses.filter((e) => e.shift_id === id).map((e) => ({ amount: e.amount, method: e.payment_method })),
    suppliers: data.vendorPayments.filter((v) => v.shift_id === id).map((v) => ({ amount: v.amount, method: v.method })),
  };
  const out = (rows: { amount: number; method?: string }[], bank: boolean) => sum(rows.filter((r) => (r.method === "bank") === bank).map((r) => r.amount));
  const transfers = transferTotals(id, data.fundTransfers);

  // What the drawer should hold: the lines above, checked against the shared drawer rule.
  const lineCash = shift.opening_float + cashSales + cashRefunds - walletPayout + topCash + rider + supplierCredit
    - out(outflows.purchases, false) - out(outflows.expenses, false) - out(outflows.suppliers, false) + transfers.cash;
  const canon = shiftTotals(id, shift.opening_float,
    [...data.orders, ...data.riderHandovers.map((h) => ({ shift_id: h.shift_id, cash_delta: h.amount, bank_delta: 0 })), ...settlementCash(data.returnRecords)], data.transactions,
    [...outflows.purchases, ...outflows.expenses, ...outflows.suppliers].map((r) => ({ shift_id: id, amount: r.amount, method: r.method ?? "cash" })));
  const expectedCash = shift.closed_at && shift.expected_cash != null ? shift.expected_cash : canon.expected_cash + transfers.cash;
  const expectedMobile = shift.closed_at && shift.expected_mobile != null ? shift.expected_mobile : canon.expected_mobile + transfers.mobile;
  const cashOther = round(expectedCash - lineCash);

  const closed = !!shift.closed_at;
  const show = (on: boolean, amount: number) => on || round(amount) !== 0;
  const money = (label: string, amount: number, extra: Partial<ReportLine> = {}): ReportLine => ({ label, amount: round(amount), ...extra });
  const sections: ReportSection[] = [];

  // Sales
  const salesLines: ReportLine[] = [
    { label: "Receipts", text: `${sales.length} sale${sales.length === 1 ? "" : "s"}${credits.length ? ` · ${credits.length} refund${credits.length === 1 ? "" : "s"}` : ""}` },
    ...(numbers.length ? [{ label: "Receipt numbers", text: numbers.length === 1 ? numbers[0] : `${numbers[0]} to ${numbers[numbers.length - 1]}` }] : []),
    money("Gross sales", gross), money("Returns and refunds", -refunded), money("Net sales", gross - refunded, { strong: true }),
    ...(show(features.vat, vat) ? [money("VAT included in net sales", vat)] : []),
  ];
  sections.push({ title: "Sales", lines: salesLines });

  // How customers paid
  // Cash, bank and every network are always listed (zero if unused); a network outside the usual ones shows once it has money.
  const listed = new Set<string>([BANK_LABEL, ...MOBILE_NETWORKS, OTHER_MOBILE]);
  const extraNetworks = Object.entries(mobileByChannel).filter(([k, v]) => !listed.has(k) && round(v) !== 0);
  const takenLines: ReportLine[] = [money("Cash", cashSales), money(BANK_LABEL, bankSales), ...MOBILE_NETWORKS.map((n) => money(n, mobileByChannel[n] ?? 0)),
    ...extraNetworks.map(([k, v]) => money(k, v)), money(OTHER_MOBILE, mobileByChannel[OTHER_MOBILE] ?? 0)];
  if (show(features.wallets, walletSales)) takenLines.push(money("Customer wallet", walletSales));
  if (round(payLater) !== 0) takenLines.push(money("Pay later (not paid yet)", payLater));
  takenLines.push(money("Total received", cashSales + mobileSales, { strong: true }));
  sections.push({ title: "Paid by customers", lines: takenLines });

  // Each payment made out of this shift, with how it was paid.
  const payments = data.expenses.filter((e) => e.shift_id === id);
  if (payments.length) sections.push({ title: "Payments made", lines: [
    ...payments.map((e) => money(`${[e.category, e.description].filter(Boolean).join(": ") || "Payment"}${e.payment_method === "bank" ? " (mobile money)" : " (cash)"}`, -e.amount)),
    money("Total paid out", -sum(payments.map((e) => e.amount)), { strong: true }),
  ] });

  // The drawer, line by line
  const cash: ReportLine[] = [money("Starting float", shift.opening_float), money("Cash sales", cashSales)];
  if (round(cashRefunds) !== 0) cash.push(money("Cash refunds", cashRefunds));
  if (show(features.wallets, topCash)) cash.push(money("Wallet top-ups in cash", topCash));
  if (round(walletPayout) !== 0) cash.push(money("Wallet balance paid out in cash", -walletPayout));
  if (show(features.delivery, rider)) cash.push(money("Rider cash handed in", rider));
  if (round(supplierCredit) !== 0) cash.push(money("Supplier credits taken in cash", supplierCredit));
  for (const [label, rows] of [["Paid from drawer: expenses", outflows.expenses], ["Paid from drawer: purchases", outflows.purchases], ["Paid from drawer: supplier payments", outflows.suppliers]] as const) {
    const v = out(rows, false);
    if (round(v) !== 0) cash.push(money(label, -v));
  }
  if (round(transfers.cash) !== 0) cash.push(money(transfers.cash > 0 ? "Moved from bank to drawer" : "Moved from drawer to bank", transfers.cash));
  if (cashOther !== 0) cash.push(money("Other adjustments", cashOther));
  cash.push(money("Expected cash", expectedCash, { strong: true }));
  if (closed) {
    if (shift.counted_cash == null) {
      // The simple close: the cashier typed no money. The manager counts later and the count is added here.
      cash.push({ label: "Cash count", text: "Manager counts it" });
    } else {
      const diff = shift.cash_variance ?? shift.counted_cash - expectedCash;
      cash.push(money("Counted cash", shift.counted_cash), money(diff < 0 ? "Shortage" : diff > 0 ? "Surplus" : "Difference", diff, { strong: true, tone: diff < 0 ? "bad" : diff > 0 ? "good" : undefined }));
      if (!shift.counted_by_id) cash.push(money("Float left in drawer", shift.retained_float ?? 0), money("Handed to manager / safe", shift.cash_drop ?? 0));
    }
  }
  sections.push({ title: "Cash in drawer", lines: cash });

  const voids = shift.voids ?? [];
  if (voids.length) sections.push({ title: "Voided items", lines: [money("Total value", sum(voids.map((v) => v.price * v.qty)), { strong: true }), ...voids.map((v) => ({ label: `${v.name} × ${v.qty}`, amount: round(v.price * v.qty) }))] });

  const stock = shift.stock_counts ?? [];
  if (stock.length) sections.push({ title: "Stock count", lines: stock.map((l) => {
    const diff = l.counted - l.expected;
    const note = `${l.is_autofilled ? " [autofilled, not counted]" : ""}${l.disposition && options.describeLoss ? ` · ${options.describeLoss(l)}` : ""}`;
    return { label: l.name, text: `${l.counted}/${l.expected} (${diff > 0 ? "+" : ""}${diff})${note}`, tone: diff < 0 ? "bad" as const : undefined };
  }) });

  const now = options.now ?? Date.now();
  const openMs = closed ? 0 : Math.max(0, now - shift.opened_at);
  const openFor = closed ? undefined : openForText(openMs);
  const warnings: ReportWarning[] = [];
  if (!closed && openMs >= STALE_SHIFT_MS) warnings.push({ kind: "stale", days: Math.floor(openMs / DAY), text: `This shift has been open for ${openFor}. Close it and open a new shift each day.` });
  const outside = salesOutsideShift(shift, data.orders, now);
  if (outside.count > 0) warnings.push({ kind: "outside", count: outside.count, amount: outside.amount, text: `${outside.count} sale${outside.count === 1 ? "" : "s"} (TZS ${outside.amount.toLocaleString("en-US")}) by ${shift.cashier_name} during these hours ${outside.count === 1 ? "is" : "are"} not on this shift${outside.withoutShift ? ", some on no shift at all" : ""}. They are missing from this report.` });
  if (!closed && options.queuedSales && options.queuedSales.count > 0) warnings.push({ kind: "queued", count: options.queuedSales.count, amount: options.queuedSales.amount, text: `${options.queuedSales.count} sale${options.queuedSales.count === 1 ? "" : "s"} (TZS ${Math.round(options.queuedSales.amount).toLocaleString("en-US")}) rung offline ${options.queuedSales.count === 1 ? "is" : "are"} waiting to be sent from this device. Not in this report yet.` });
  const aside = options.asideSales;
  if (aside && aside.count > 0) warnings.push({ kind: "aside", count: aside.count, amount: aside.amount, text: `${aside.count} sale${aside.count === 1 ? "" : "s"} (TZS ${Math.round(aside.amount).toLocaleString("en-US")}) could not be sent and ${aside.count === 1 ? "was" : "were"} set aside by the cashier${aside.reasons.length ? `: ${aside.reasons.slice(0, 2).join("; ")}` : ""}. Not in these totals. The manager must check.` });
  return { kind: closed ? "Z" : "X", shiftId: id, cashier: shift.cashier_name, receiver: shift.witness_name, countedBy: shift.counted_by_name, openedAt: shift.opened_at, closedAt: shift.closed_at, openedOn: shift.opened_on, sections, expectedCash, expectedMobile, notes: shift.notes?.trim() || undefined, openFor, warnings };
}

export const reportMoney = (n: number) => `${n < 0 ? "-" : ""}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const when = (t: number) => `${new Date(t).toLocaleDateString("en-GB")} ${new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

/** The report as 80mm / 58mm till paper, laid out like a receipt (receipt.ts styles). */
export function shiftReportHtml(r: ShiftReport, o: { storeName?: string; copy?: boolean } = {}): string {
  const h: string[] = [];
  if (o.storeName) h.push(`<div class="c name">${esc(o.storeName)}</div>`);
  h.push(`<div class="c b big">${r.kind} REPORT${o.copy ? " · COPY" : ""}</div><div class="c">${r.kind === "X" ? "Shift still open · nothing closed" : "Shift closed"}</div><div class="c">Sales of this shift only</div><hr class="solid">`);
  const info: [string, string][] = [["Shift", r.shiftId], ["Cashier", r.cashier], ["Opened", `${when(r.openedAt)}${r.openedOn ? ` · ${r.openedOn}` : ""}`]];
  if (r.closedAt) { info.push(["Closed", when(r.closedAt)]); if (r.receiver) info.push(["Received by", r.receiver]); if (r.countedBy) info.push(["Counted by", r.countedBy]); } else info.push(["Open for", r.openFor ?? ""], ["Printed", when(Date.now())]);
  for (const [k, v] of info) h.push(`<div class="row"><span>${esc(k)}</span><span>${esc(v)}</span></div>`);
  if (r.warnings.length) h.push(`<hr><div class="c b">!! WARNING !!</div>${r.warnings.map((w) => `<div class="c b" style="margin-top:3px">${esc(w.text)}</div>`).join("")}`);
  for (const s of r.sections) {
    h.push(`<hr><div class="b sec">${esc(s.title)}</div>`);
    for (const l of s.lines) h.push(`<div class="row${l.strong ? " b" : ""}"><span>${esc(l.label)}</span><span>${l.text != null ? esc(l.text) : reportMoney(l.amount ?? 0)}</span></div>`);
  }
  if (r.notes) h.push(`<hr><div>${esc(r.notes)}</div>`);
  if (r.kind === "Z") h.push(`<hr class="solid"><div class="sig">Cashier: ${esc(r.cashier)}</div><div class="sig">${r.receiver ? `Receiver: ${esc(r.receiver)}` : "Manager:"}</div>`);
  else h.push(`<hr class="solid"><div class="c foot">X report: a check only. The shift stays open.</div><div class="c foot">The Z report is the final one. It prints when you close the shift (Shift page, Close shift &amp; print Z report).</div>`);
  return h.join("");
}

export const SHIFT_REPORT_CSS = `.sec{text-transform:uppercase;margin:4px 0 2px}.sig{margin-top:22px;border-top:1px solid #000;padding-top:2px;font-size:11px}.row span:first-child{padding-right:6px}`;
