/**
 * BitePay commercial rules: one system, two price catalogs (Tanzania and international).
 * Pure: the admin console edits a CommercialConfig, and quotes, billing records and
 * revenue reports are all derived from it here.
 *  - The catalog follows the account's registered billing country, or the admin's override; never an IP address.
 *  - A billing record keeps its own prices, currency, tax and rate, so later catalog edits never change it.
 *  - Transaction volume is carried beside revenue and never added to it.
 */
import { PLAN_PRICE, type SubscriptionPlan } from "./subscription-rules";

export type Region = "local" | "international";
export const REGIONS: Region[] = ["local", "international"];
export const REGION_LABEL: Record<Region, string> = { local: "Tanzania", international: "International" };
export type Currency = "TZS" | "USD" | "EUR" | "GBP";
export const CURRENCIES: Currency[] = ["TZS", "USD", "EUR", "GBP"];
const DECIMALS: Record<Currency, number> = { TZS: 0, USD: 2, EUR: 2, GBP: 2 };
const SYMBOL: Record<Currency, string> = { TZS: "TZS ", USD: "$", EUR: "€", GBP: "£" };
export function roundMoney(n: number, c: Currency): number {
  const f = 10 ** DECIMALS[c];
  return Math.round((n + Number.EPSILON) * f) / f;
}
export function formatMoney(n: number, c: Currency): string {
  const whole = Number.isInteger(n);
  return `${n < 0 ? "-" : ""}${SYMBOL[c]}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : DECIMALS[c], maximumFractionDigits: DECIMALS[c] })}`;
}

export type ItemKind = "plan" | "addon" | "service" | "sms";
export const ITEM_KINDS: ItemKind[] = ["plan", "addon", "service", "sms"];
export const KIND_LABEL: Record<ItemKind, string> = { plan: "Subscription plans", addon: "Add-ons", service: "Services", sms: "SMS packages" };
export type ItemPer = "month" | "once" | "session" | "day" | "pack";
export type CatalogItem = {
  id: string; kind: ItemKind; name: string; price: number; per: ItemPer; active: boolean;
  /** "From" prices are a minimum; the final amount is agreed on the quotation. */
  from?: boolean;
  /** Which existing package's tools and store limit a plan unlocks. */
  entitlement?: SubscriptionPlan;
};
export type Channel = "card" | "mobile_money" | "bank" | "cash" | "manual";
export const CHANNELS: Channel[] = ["card", "mobile_money", "bank", "cash", "manual"];
export const CHANNEL_LABEL: Record<Channel, string> = { card: "Card payments", mobile_money: "Mobile money", bank: "Bank integrations", cash: "Normal cash POS sales", manual: "Manually recorded payments" };
export type Catalog = { currency: Currency; annual_months: number; items: CatalogItem[]; fees: Record<Channel, number> };
/** What a payment processor charges BitePay; kept apart from BitePay's own service fees. */
export type ProcessorCost = { id: string; name: string; channel: Channel; percent: number; fixed: number; currency: Currency };
export type TaxRule = { country: string; name: string; percent: number };
export type Promo = { id: string; code: string; name: string; percent: number; region: Region | "all"; kinds: ItemKind[]; ends_at?: number; active: boolean };
export type AccountBilling = { country?: string; region?: Region };
export type CommercialConfig = {
  id: "commercial"; updated_at: number; local_country: string;
  catalogs: Record<Region, Catalog>;
  currencies: Record<Currency, boolean>;
  /** Units of each currency for 1 USD. Empty until the administrator sets them. */
  rates: Partial<Record<Currency, number>>;
  processor_costs: ProcessorCost[]; taxes: TaxRule[]; promos: Promo[];
  accounts: Record<string, AccountBilling>;
};

const plan = (id: string, name: string, price: number, entitlement: SubscriptionPlan): CatalogItem => ({ id, kind: "plan", name, price, per: "month", active: true, entitlement });
const item = (kind: ItemKind, id: string, name: string, price: number, per: ItemPer, from = false): CatalogItem => ({ id, kind, name, price, per, active: true, ...(from ? { from: true } : {}) });

export function defaultCommercial(): CommercialConfig {
  return {
    id: "commercial", updated_at: 0, local_country: "TZ",
    catalogs: {
      local: {
        currency: "TZS", annual_months: 12, fees: { card: 0, mobile_money: 0, bank: 0, cash: 0, manual: 0 },
        items: [
          plan("starter", "BitePay Starter", PLAN_PRICE.starter, "starter"), plan("growth", "BitePay Growth", PLAN_PRICE.growth, "growth"),
          plan("pro", "BitePay Business Pro", PLAN_PRICE.pro, "pro"), plan("enterprise", "BitePay Enterprise", PLAN_PRICE.enterprise, "enterprise"),
          plan("hotel", "BitePay Hotel Edition", 100000, "pro"),
          item("addon", "branch", "Additional Branch", 10000, "month"), item("addon", "register", "Additional POS Register", 5000, "month"),
          item("addon", "kds", "Kitchen Display Screen", 10000, "month"), item("addon", "hotel_desk", "Hotel Front Desk Module", 50000, "month"),
          item("addon", "accounting", "Accounting & Tax Export", 15000, "month"),
          item("service", "onboarding", "Onboarding & Menu Setup", 100000, "once", true), item("service", "training_onsite", "On-site Training", 150000, "day"),
          item("sms", "sms_500", "500 SMS", 15000, "pack"), item("sms", "sms_2000", "2,000 SMS", 50000, "pack"),
        ],
      },
      international: {
        currency: "USD", annual_months: 10, fees: { card: 0.5, mobile_money: 0.3, bank: 0.3, cash: 0, manual: 0 },
        items: [
          plan("starter", "BitePay Starter", 19, "starter"), plan("growth", "BitePay Growth", 39, "growth"),
          plan("pro", "BitePay Business Pro", 79, "pro"), plan("enterprise", "BitePay Enterprise", 149, "enterprise"),
          plan("hotel", "BitePay Hotel Edition", 129, "pro"),
          item("addon", "branch", "Additional Branch", 5, "month"), item("addon", "register", "Additional POS Register", 5, "month"),
          item("addon", "kds", "Kitchen Display Screen", 9, "month"), item("addon", "hotel_desk", "Hotel Front Desk Module", 29, "month"),
          item("addon", "accounting", "Accounting & Tax Export", 15, "month"), item("addon", "api", "API Integration", 49, "month", true),
          item("service", "onboarding_standard", "Standard Onboarding", 99, "once"), item("service", "onboarding_advanced", "Advanced Onboarding", 199, "once"),
          item("service", "onboarding_enterprise", "Enterprise Onboarding", 399, "once", true), item("service", "training_remote", "Remote Training", 79, "session"),
          item("service", "training_onsite", "On-site Training", 199, "day", true), item("service", "migration", "Data Migration", 99, "once", true),
          item("sms", "sms_500", "500 SMS", 8, "pack"), item("sms", "sms_1000", "1,000 SMS", 14, "pack"), item("sms", "sms_2500", "2,500 SMS", 30, "pack"),
          item("sms", "sms_5000", "5,000 SMS", 55, "pack"), item("sms", "sms_10000", "10,000 SMS", 99, "pack"),
        ],
      },
    },
    currencies: { TZS: true, USD: true, EUR: true, GBP: true },
    rates: {}, processor_costs: [], taxes: [], promos: [], accounts: {},
  };
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
/** Fills anything missing from a saved configuration with the defaults; saved values always win. */
export function normalizeCommercial(raw: unknown): CommercialConfig {
  const d = defaultCommercial();
  const r = obj(raw);
  if (r["id"] !== "commercial") return d;
  const cats = obj(r["catalogs"]);
  const cat = (region: Region): Catalog => {
    const c = obj(cats[region]); const base = d.catalogs[region];
    const months = Number(c["annual_months"]);
    return {
      currency: CURRENCIES.includes(c["currency"] as Currency) ? (c["currency"] as Currency) : base.currency,
      annual_months: months > 0 && months <= 12 ? months : base.annual_months,
      items: Array.isArray(c["items"]) ? (c["items"] as CatalogItem[]) : base.items,
      fees: { ...base.fees, ...(obj(c["fees"]) as Partial<Record<Channel, number>>) },
    };
  };
  return {
    id: "commercial", updated_at: Number(r["updated_at"]) || 0, local_country: typeof r["local_country"] === "string" ? r["local_country"] : d.local_country,
    catalogs: { local: cat("local"), international: cat("international") },
    currencies: { ...d.currencies, ...(obj(r["currencies"]) as Partial<Record<Currency, boolean>>) },
    rates: obj(r["rates"]) as Partial<Record<Currency, number>>,
    processor_costs: Array.isArray(r["processor_costs"]) ? (r["processor_costs"] as ProcessorCost[]) : [],
    taxes: Array.isArray(r["taxes"]) ? (r["taxes"] as TaxRule[]) : [],
    promos: Array.isArray(r["promos"]) ? (r["promos"] as Promo[]) : [],
    accounts: obj(r["accounts"]) as Record<string, AccountBilling>,
  };
}

/** The admin's override first, then the registered billing country; accounts with no country stay on the Tanzania catalog. */
export function regionFor(cfg: CommercialConfig, orgId: string): Region {
  const a = cfg.accounts[orgId];
  if (a?.region) return a.region;
  const country = a?.country?.trim().toUpperCase();
  if (!country) return "local";
  return country === cfg.local_country.toUpperCase() ? "local" : "international";
}
export const regionOfCountry = (cfg: CommercialConfig, country: string): Region => (country.trim().toUpperCase() === cfg.local_country.toUpperCase() ? "local" : "international");

export type Cycle = "monthly" | "annual";
/** Annual prices charge the catalog's number of months (10 for international) for a full year. */
export function cyclePrice(cat: Catalog, it: CatalogItem, cycle: Cycle): number {
  return it.per === "month" && cycle === "annual" ? roundMoney(it.price * cat.annual_months, cat.currency) : it.price;
}
export const findItem = (cat: Catalog, id: string): CatalogItem | undefined => cat.items.find((i) => i.id === id);

/** Converts with the administrator's rates; null when a needed rate has not been set. */
export function convert(cfg: CommercialConfig, amount: number, from: Currency, to: Currency): number | null {
  if (from === to) return amount;
  const rate = (c: Currency) => (c === "USD" ? 1 : cfg.rates[c]);
  const rf = rate(from); const rt = rate(to);
  if (!Number.isFinite(amount) || (rf != null && !Number.isFinite(rf)) || (rt != null && !Number.isFinite(rt))) return null;
  if (!rf || !rt || rf <= 0 || rt <= 0) return null;
  return roundMoney((amount / rf) * rt, to);
}
export const taxFor = (cfg: CommercialConfig, country: string | undefined): TaxRule | undefined =>
  country ? cfg.taxes.find((t) => t.country.trim().toUpperCase() === country.trim().toUpperCase() && t.percent > 0) : undefined;
export function promoFor(cfg: CommercialConfig, code: string | undefined, region: Region, now: number): Promo | undefined {
  const c = code?.trim().toUpperCase();
  if (!c) return undefined;
  return cfg.promos.find((p) => p.active && p.code.trim().toUpperCase() === c && (p.region === "all" || p.region === region) && (!p.ends_at || p.ends_at >= now) && p.percent > 0 && p.percent <= 100);
}

export type RevenueKind = ItemKind | "fee";
export type QuoteLine = { item_id: string; name: string; kind: RevenueKind; qty: number; cycle?: Cycle; unit_price: number; total: number; discount: number; net: number; entitlement?: SubscriptionPlan };
export type Quote = { region: Region; country?: string; currency: Currency; lines: QuoteLine[]; subtotal: number; discount: number; promo_code?: string; tax_name?: string; tax_percent?: number; tax: number; total: number };
export type QuoteInput = { region: Region; country?: string; promo_code?: string; now?: number; lines: { item_id: string; qty: number; cycle?: Cycle; unit_price?: number }[] };

export function buildQuote(cfg: CommercialConfig, input: QuoteInput): { ok: true; quote: Quote } | { ok: false; reason: string } {
  const cat = cfg.catalogs[input.region];
  if (!cfg.currencies[cat.currency]) return { ok: false, reason: "This catalog currency is disabled." };
  if (input.lines.filter((l) => findItem(cat, l.item_id)?.kind === "plan").length > 1) return { ok: false, reason: "Choose one subscription plan per quotation." };
  if (input.lines.length === 0) return { ok: false, reason: "Add at least one item." };
  const promo = promoFor(cfg, input.promo_code, input.region, input.now ?? Date.now());
  if (input.promo_code?.trim() && !promo) return { ok: false, reason: "That offer code is not valid for this catalog." };
  const lines: QuoteLine[] = [];
  for (const l of input.lines) {
    const it = findItem(cat, l.item_id);
    if (!it || !it.active) return { ok: false, reason: "An item is not in this catalog." };
    if (!Number.isInteger(l.qty) || l.qty < 1) return { ok: false, reason: `Enter a quantity for ${it.name}.` };
    const cycle: Cycle | undefined = it.per === "month" ? (l.cycle ?? "monthly") : undefined;
    const listed = cyclePrice(cat, it, cycle ?? "monthly");
    let unit = listed;
    if (l.unit_price != null && l.unit_price !== listed) {
      if (!it.from) return { ok: false, reason: `${it.name} has a fixed price.` };
      if (!(l.unit_price >= listed)) return { ok: false, reason: `${it.name} starts from ${formatMoney(listed, cat.currency)}.` };
      unit = roundMoney(l.unit_price, cat.currency);
    }
    const total = roundMoney(unit * l.qty, cat.currency);
    const discount = promo && (promo.kinds.length === 0 || promo.kinds.includes(it.kind)) ? roundMoney((total * promo.percent) / 100, cat.currency) : 0;
    lines.push({ item_id: it.id, name: it.name, kind: it.kind, qty: l.qty, ...(cycle ? { cycle } : {}), unit_price: unit, total, discount, net: roundMoney(total - discount, cat.currency), ...(it.entitlement ? { entitlement: it.entitlement } : {}) });
  }
  return { ok: true, quote: totals(cfg, input.region, input.country, cat.currency, lines, promo?.code) };
}
function totals(cfg: CommercialConfig, region: Region, country: string | undefined, currency: Currency, lines: QuoteLine[], promoCode?: string): Quote {
  const sum = (f: (l: QuoteLine) => number) => roundMoney(lines.reduce((a, l) => a + f(l), 0), currency);
  const subtotal = sum((l) => l.total); const discount = sum((l) => l.discount);
  const rule = taxFor(cfg, country);
  const tax = rule ? roundMoney(((subtotal - discount) * rule.percent) / 100, currency) : 0;
  return { region, ...(country ? { country: country.trim().toUpperCase() } : {}), currency, lines, subtotal, discount, ...(promoCode && discount > 0 ? { promo_code: promoCode } : {}),
    ...(rule ? { tax_name: rule.name, tax_percent: rule.percent } : {}), tax, total: roundMoney(subtotal - discount + tax, currency) };
}
/** BitePay's own service fee on a customer's processed volume. The volume itself is not revenue. */
export function feeQuote(cfg: CommercialConfig, region: Region, channel: Channel, volume: number, country?: string): { ok: true; quote: Quote; percent: number } | { ok: false; reason: string } {
  const cat = cfg.catalogs[region];
  const percent = cat.fees[channel] ?? 0;
  if (!(volume > 0)) return { ok: false, reason: "Enter the processed amount." };
  if (!(percent > 0)) return { ok: false, reason: `${CHANNEL_LABEL[channel]} carry no BitePay fee in this catalog.` };
  const fee = roundMoney((volume * percent) / 100, cat.currency);
  const line: QuoteLine = { item_id: `fee_${channel}`, name: `Service fee ${percent}% · ${CHANNEL_LABEL[channel]}`, kind: "fee", qty: 1, unit_price: fee, total: fee, discount: 0, net: fee };
  return { ok: true, percent, quote: totals(cfg, region, country, cat.currency, [line]) };
}
/** Estimated processor charge in the paid currency; the fixed part is skipped when no rate is set for it. */
export function processorCostOf(cfg: CommercialConfig, p: ProcessorCost, amount: number, currency: Currency): number {
  const fixed = p.fixed > 0 ? convert(cfg, p.fixed, p.currency, currency) ?? 0 : 0;
  return roundMoney((amount * p.percent) / 100 + fixed, currency);
}

export type BillingRecord = Quote & {
  id: string; number: string; org_id: string; customer_name: string; status: "paid" | "void"; created_at: number; updated_at: number;
  method: Channel; reference: string; note?: string;
  /** Customer volume a service fee was charged on; reported separately, never as revenue. */
  volume?: number;
  /** What BitePay actually received, in the currency it was received in, before processor costs. */
  settlement_currency: Currency; settlement_amount: number;
  /** Settlement units for one unit of the invoice currency, fixed when the record was made. */
  rate_used?: number;
  processor_name?: string; processor_cost: number;
};
export type BillingInput = {
  id: string; number: string; org_id: string; customer_name: string; quote: Quote; method: Channel; reference: string; now: number; note?: string; volume?: number;
  settlement_currency?: Currency; settlement_amount?: number; processor_name?: string; processor_cost?: number;
};
export function makeBilling(cfg: CommercialConfig, i: BillingInput): { ok: true; record: BillingRecord } | { ok: false; reason: string } {
  if (!i.org_id || !i.customer_name.trim()) return { ok: false, reason: "Choose the customer." };
  const sc = i.settlement_currency ?? i.quote.currency;
  if (!cfg.currencies[sc]) return { ok: false, reason: "The settlement currency is disabled." };
  const same = sc === i.quote.currency;
  const rate = same ? null : convert(cfg, 1_000_000, i.quote.currency, sc);
  const settled = i.settlement_amount ?? (same ? i.quote.total : null);
  if (settled == null || !(settled >= 0)) return { ok: false, reason: `Enter the amount received in ${sc}.` };
  const cost = i.processor_cost ?? 0;
  if (!Number.isFinite(cost) || !(cost >= 0)) return { ok: false, reason: "Processing cost cannot be negative." };
  return { ok: true, record: {
    ...i.quote, id: i.id, number: i.number, org_id: i.org_id, customer_name: i.customer_name.trim(), status: "paid", created_at: i.now, updated_at: i.now,
    method: i.method, reference: i.reference.trim(), ...(i.note?.trim() ? { note: i.note.trim() } : {}), ...(i.volume != null ? { volume: i.volume } : {}),
    settlement_currency: sc, settlement_amount: roundMoney(settled, sc), ...(rate != null ? { rate_used: rate / 1_000_000 } : {}),
    ...(i.processor_name?.trim() ? { processor_name: i.processor_name.trim() } : {}), processor_cost: roundMoney(cost, sc),
  } };
}

type SubLike = { plan: SubscriptionPlan; status: string; expires_at: number; monthly_price?: number; started_at?: number };
/** A paid plan line activates that package for its paid period and keeps the price it was sold at. */
export function subscriptionAfterBilling<T extends SubLike>(sub: T, rec: BillingRecord, now: number): T {
  const line = rec.lines.find((l) => l.kind === "plan" && l.entitlement);
  if (!line?.entitlement || rec.status !== "paid") return sub;
  const days = (line.cycle === "annual" ? 365 : 30) * line.qty;
  return { ...sub, plan: line.entitlement, status: sub.status === "suspended" ? "suspended" : "active", expires_at: Math.max(sub.expires_at, now) + days * 86400000,
    product: line.name, currency: rec.currency, price: line.unit_price, cycle: line.cycle ?? "monthly", catalog: rec.region,
    ...(rec.currency === "TZS" ? { monthly_price: line.cycle === "annual" ? Math.round(line.unit_price / 12) : line.unit_price } : {}) };
}

export type Money = Partial<Record<Currency, number>>;
const add = (m: Money, c: Currency, n: number) => { if (n) m[c] = roundMoney((m[c] ?? 0) + n, c); };
export type RevenueGroup = "subscription" | "addon" | "fee" | "service" | "sms";
export const REVENUE_GROUPS: RevenueGroup[] = ["subscription", "fee", "addon", "service", "sms"];
export const GROUP_LABEL: Record<RevenueGroup, string> = { subscription: "subscription revenue", fee: "transaction fee revenue", addon: "add-on revenue", service: "services revenue", sms: "SMS package revenue" };
const groupOf = (k: RevenueKind): RevenueGroup => (k === "plan" ? "subscription" : k);
export type RevenueReport = {
  revenue: Record<Region, Record<RevenueGroup, Money>>;
  /** Customer money that passed through; shown for context and never part of revenue. */
  volume: Record<Region, Money>;
  tax: Money; gateway_costs: Money; fx: Money; records: number;
};
export type LegacyPayment = { amount: number; at: number };
/** Recognised BitePay revenue (after discounts, before tax), each amount kept in its own currency. */
export function revenueReport(records: BillingRecord[], legacyLocal: LegacyPayment[], from = 0, to = Number.MAX_SAFE_INTEGER): RevenueReport {
  const blank = (): Record<RevenueGroup, Money> => ({ subscription: {}, addon: {}, fee: {}, service: {}, sms: {} });
  const out: RevenueReport = { revenue: { local: blank(), international: blank() }, volume: { local: {}, international: {} }, tax: {}, gateway_costs: {}, fx: {}, records: 0 };
  for (const r of records) {
    if (r.status !== "paid" || r.created_at < from || r.created_at > to) continue;
    out.records++;
    for (const l of r.lines) add(out.revenue[r.region][groupOf(l.kind)], r.currency, l.net);
    if (r.volume) add(out.volume[r.region], r.currency, r.volume);
    add(out.tax, r.currency, r.tax);
    add(out.gateway_costs, r.settlement_currency, r.processor_cost);
    if (r.settlement_currency !== r.currency && r.rate_used) add(out.fx, r.settlement_currency, r.settlement_amount - roundMoney(r.total * r.rate_used, r.settlement_currency));
  }
  for (const p of legacyLocal) {
    if (p.at < from || p.at > to) continue;
    out.records++;
    add(out.revenue.local.subscription, "TZS", p.amount);
  }
  return out;
}

/** Reject malformed commercial data at the same locked boundary that protects subscriptions. */
export function validateCommercial(value: unknown): CommercialConfig {
  const cfg = normalizeCommercial(value);
  const finite = (n: number, max = Number.MAX_SAFE_INTEGER) => Number.isFinite(n) && n >= 0 && n <= max;
  if (!/^[A-Z]{2}$/.test(cfg.local_country)) throw new Error("Enter a two-letter local country code.");
  for (const region of REGIONS) {
    const cat = cfg.catalogs[region];
    if (cat.currency !== (region === "local" ? "TZS" : "USD")) throw new Error("The Tanzania catalog uses TZS and the international catalog uses USD.");
    if (!Number.isInteger(cat.annual_months) || cat.annual_months < 1 || cat.annual_months > 12) throw new Error("A yearly price must charge between one and twelve months.");
    const ids = new Set<string>();
    for (const it of cat.items) {
      if (!it.id || ids.has(it.id) || !it.name?.trim() || !ITEM_KINDS.includes(it.kind) || !finite(it.price) || typeof it.active !== "boolean") throw new Error("Each catalog item needs a unique ID, name and valid price.");
      ids.add(it.id);
      if (!["month", "once", "session", "day", "pack"].includes(it.per)) throw new Error("Invalid charging period.");
      if (it.kind === "plan" && (it.per !== "month" || !["starter", "growth", "pro", "enterprise"].includes(String(it.entitlement)))) throw new Error("Choose an existing package entitlement for each plan.");
    }
    for (const c of CHANNELS) if (!finite(cat.fees[c], 100)) throw new Error("Service fees must be between 0 and 100 percent.");
    if (cat.fees.cash !== 0 || cat.fees.manual !== 0) throw new Error("Normal cash and manually recorded payments carry no BitePay fee.");
  }
  for (const c of CURRENCIES) {
    if (typeof cfg.currencies[c] !== "boolean") throw new Error("Invalid currency setting.");
    const rate = cfg.rates[c];
    if (rate != null && (!finite(rate) || rate === 0)) throw new Error("Exchange rates must be positive.");
  }
  const countries = new Set<string>();
  for (const tax of cfg.taxes) {
    if (!/^[A-Z]{2}$/.test(tax.country) || !tax.name?.trim() || !finite(tax.percent, 100) || countries.has(tax.country)) throw new Error("Each country needs a unique two-letter code, tax name and valid percentage.");
    countries.add(tax.country);
  }
  for (const a of Object.values(cfg.accounts)) {
    if ((a.country && !/^[A-Z]{2}$/.test(a.country)) || (a.region && !REGIONS.includes(a.region))) throw new Error("Enter a valid billing country and pricing region.");
  }
  const codes = new Set<string>();
  for (const p of cfg.promos) {
    if (!p.code?.trim() || !p.name?.trim() || !finite(p.percent, 100) || codes.has(p.code.toUpperCase()) || ![...REGIONS, "all"].includes(p.region) || !p.kinds.every((k) => ITEM_KINDS.includes(k))) throw new Error("Each offer needs a unique code, name and valid percentage.");
    codes.add(p.code.toUpperCase());
  }
  for (const p of cfg.processor_costs) if (!p.name?.trim() || !CHANNELS.includes(p.channel) || !finite(p.percent, 100) || !finite(p.fixed) || !CURRENCIES.includes(p.currency)) throw new Error("Enter a processor name, channel and valid costs.");
  return cfg;
}

/** A saved invoice is evidence, not editable price data. Only cancellation fields may change. */
export function mergeBillingRecord(previous: BillingRecord, incoming: BillingRecord): BillingRecord {
  if (previous.status === "void") return previous;
  if (incoming.status !== "void") return previous;
  if (!incoming.note?.trim()) throw new Error("Cancelling a billing record requires a reason.");
  return { ...previous, status: "void", note: incoming.note.trim(), updated_at: incoming.updated_at };
}

/** Validate the monetary evidence separately from the catalog: past prices remain legitimate after an edit. */
export function validateBillingRecord(r: BillingRecord): void {
  const valid = (n: number) => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;
  if (!r.id || !r.org_id || !r.customer_name?.trim() || !r.number || !REGIONS.includes(r.region) || !CURRENCIES.includes(r.currency) || !CURRENCIES.includes(r.settlement_currency) || !CHANNELS.includes(r.method) || r.status !== "paid") throw new Error("Invalid billing record.");
  if (!r.reference?.trim()) throw new Error("Enter the verified payment reference.");
  if (r.region === "international" && !/^[A-Z]{2}$/.test(r.country ?? "")) throw new Error("Confirm the customer's registered billing country before recording payment.");
  if (!r.lines.length || ![r.total, r.subtotal, r.discount, r.tax, r.processor_cost, r.settlement_amount].every(valid)) throw new Error("Invalid billing amounts.");
  const sum = (f: (l: QuoteLine) => number) => roundMoney(r.lines.reduce((a, l) => a + f(l), 0), r.currency);
  for (const l of r.lines) {
    if (![...ITEM_KINDS, "fee"].includes(l.kind) || !Number.isInteger(l.qty) || l.qty < 1 || ![l.unit_price, l.total, l.discount, l.net].every(valid) || l.total !== roundMoney(l.qty * l.unit_price, r.currency) || l.net !== roundMoney(l.total - l.discount, r.currency)) throw new Error("Invoice line totals do not balance.");
  }
  if (r.subtotal !== sum((l) => l.total) || r.discount !== sum((l) => l.discount) || r.total !== roundMoney(r.subtotal - r.discount + r.tax, r.currency)) throw new Error("Invoice totals do not balance.");
  if (r.currency === r.settlement_currency && r.settlement_amount !== r.total) throw new Error("The payment must cover the invoice total.");
  if (r.lines.filter((l) => l.kind === "plan").length > 1) throw new Error("An account can purchase only one subscription plan on an invoice.");
}
