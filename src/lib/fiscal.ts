/**
 * Fiscal machines (EFD): the rules BytePay uses to describe a machine, build the receipt it must
 * print, and read the bridge program's answers. Pure: no database, no network, no screen.
 *
 * How it works: a small bridge program on a computer in the shop (same network as the machine)
 * asks BytePay "is there a receipt for my machine?" every few seconds, prints it on the machine
 * in the machine's own language (its "driver"), and reports the fiscal receipt number back.
 * BytePay never opens a connection into the shop, and a sale is called fiscal only after the
 * machine has answered with a receipt number.
 */
import { newTrackingCode, formatTrackingCode, normalizeTrackingCode } from "./tracking";
import { lineVat, validTaxCode, TAX_CODES, type TaxCode } from "./vat";

/** Version of the pull/result protocol the bridge speaks. */
export const FISCAL_PROTOCOL = 1;
export const FISCAL_PULL_PATH = "/api/public/fiscal/pull";
export const FISCAL_RESULT_PATH = "/api/public/fiscal/result";

/** A bridge that asked for work this recently counts as online (it asks every 3-10 seconds). */
export const BRIDGE_ONLINE_MS = 45_000;
/** A receipt handed to a bridge is offered again after this long without an answer. */
export const JOB_LEASE_MS = 90_000;
/** After this many failed tries a receipt stops retrying by itself and waits for a person. */
export const MAX_ATTEMPTS = 5;
/** Jobs a bridge may take at once. One machine prints one receipt at a time. */
export const PULL_BATCH = 3;
export const MAX_FIELDS = 20;
export const MAX_DEVICES_PER_STORE = 12;

/* ---------- Keys: the pairing key reuses the tracking code format (20 symbols, 100 bits) ---------- */

export const newBridgeKey = newTrackingCode;
export const formatBridgeKey = formatTrackingCode;
export const normalizeBridgeKey = normalizeTrackingCode;

/* ---------- Describing a machine ---------- */

export type FiscalMode = "bridge" | "manual";
export const PAY_KINDS = ["cash", "mobile", "wallet", "credit"] as const;
export type PayKind = (typeof PAY_KINDS)[number];
export const PAY_LABEL: Record<PayKind, string> = { cash: "Cash", mobile: "Mobile money (Lipa Namba)", wallet: "Customer wallet", credit: "Pay later (customer debt)" };

/** One setting the machine's manual asks for (COM port, baud rate, operator number...). */
export type FiscalField = { name: string; value: string; secret?: boolean };

export type FiscalConfig = {
  /** Where the bridge finds the machine on the shop network, e.g. 192.168.1.50 (or a COM port in a field). */
  host: string;
  port: number | null;
  /** Name of the bridge driver that speaks this machine's language (see docs/efd-devices.md). */
  driver: string;
  fields: FiscalField[];
  /** BytePay tax code -> the name or number the machine uses for that tax group. */
  tax_map: Record<TaxCode, string>;
  /** BytePay payment kind -> the name or number the machine uses for that payment type. */
  pay_map: Record<PayKind, string>;
};

export const defaultTaxMap = (): Record<TaxCode, string> => ({ A: "A", B: "B", C: "C", D: "D", E: "E" });
export const defaultPayMap = (): Record<PayKind, string> => ({ cash: "CASH", mobile: "EMONEY", wallet: "EMONEY", credit: "INVOICE" });
export const defaultConfig = (): FiscalConfig => ({ host: "", port: null, driver: "simulator", fields: [], tax_map: defaultTaxMap(), pay_map: defaultPayMap() });

export type FiscalDeviceInput = {
  label: string;
  brand: string;
  model: string;
  serial: string;
  mode: FiscalMode;
  enabled: boolean;
  config: FiscalConfig;
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const HOST_RE = /^[A-Za-z0-9._:\-/\\]+$/; // names, IPv4/IPv6, COM3, /dev/ttyUSB0
const DRIVER_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const MAP_RE = /^[A-Za-z0-9 ._/+-]{1,20}$/;

type Cleaned<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Checks what the owner typed on the machine screen. `previous` is the saved config when editing:
 * a hidden (secret) field left empty keeps its old value, so the owner never has to see it again.
 */
export function cleanDeviceInput(raw: unknown, previous?: FiscalConfig | null): Cleaned<FiscalDeviceInput> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const label = text(r.label, 60);
  if (!label) return { ok: false, error: "Give the machine a name, for example Till 1 EFD." };
  const mode: FiscalMode = r.mode === "manual" ? "manual" : "bridge";
  const c = (r.config ?? {}) as Record<string, unknown>;

  const host = text(c.host, 120);
  if (host && !HOST_RE.test(host)) return { ok: false, error: "The address can hold letters, numbers and . : - only (for example 192.168.1.50)." };
  let port: number | null = null;
  if (c.port !== null && c.port !== undefined && c.port !== "") {
    const n = Number(c.port);
    if (!Number.isInteger(n) || n < 1 || n > 65535) return { ok: false, error: "The port is a whole number from 1 to 65535." };
    port = n;
  }
  const driver = text(c.driver, 40).toLowerCase() || "simulator";
  if (!DRIVER_RE.test(driver)) return { ok: false, error: "The driver name can hold lower-case letters, numbers and . _ - only." };

  const rawFields = Array.isArray(c.fields) ? c.fields : [];
  if (rawFields.length > MAX_FIELDS) return { ok: false, error: `At most ${MAX_FIELDS} extra settings.` };
  const fields: FiscalField[] = [];
  const seen = new Set<string>();
  for (const f of rawFields) {
    const fr = (f ?? {}) as Record<string, unknown>;
    const name = text(fr.name, 40);
    if (!name && !text(fr.value, 200)) continue; // an empty row is just ignored
    if (!name) return { ok: false, error: "Every extra setting needs a name." };
    const key = name.toLowerCase();
    if (seen.has(key)) return { ok: false, error: `The setting "${name}" is listed twice.` };
    seen.add(key);
    const secret = fr.secret === true;
    let value = typeof fr.value === "string" ? fr.value.trim().slice(0, 200) : "";
    if (secret && !value) value = previous?.fields.find((p) => p.secret && p.name.toLowerCase() === key)?.value ?? "";
    fields.push({ name, value, ...(secret ? { secret: true } : {}) });
  }

  const tax_map = defaultTaxMap();
  const tm = (c.tax_map ?? {}) as Record<string, unknown>;
  for (const t of TAX_CODES) {
    const v = typeof tm[t.code] === "string" ? (tm[t.code] as string).trim() : tax_map[t.code];
    if (!MAP_RE.test(v)) return { ok: false, error: `Tax code ${t.code}: type the name or number the machine uses (letters and numbers, up to 20).` };
    tax_map[t.code] = v;
  }
  const pay_map = defaultPayMap();
  const pm = (c.pay_map ?? {}) as Record<string, unknown>;
  for (const k of PAY_KINDS) {
    const v = typeof pm[k] === "string" ? (pm[k] as string).trim() : pay_map[k];
    if (!MAP_RE.test(v)) return { ok: false, error: `${PAY_LABEL[k]}: type the payment name or number the machine uses (letters and numbers, up to 20).` };
    pay_map[k] = v;
  }

  if (mode === "bridge" && !host && !fields.length && driver !== "simulator") return { ok: false, error: "Add the machine's address, or at least one connection setting from its manual." };

  return {
    ok: true,
    value: { label, brand: text(r.brand, 60), model: text(r.model, 60), serial: text(r.serial, 60), mode, enabled: r.enabled !== false, config: { host, port, driver, fields, tax_map, pay_map } },
  };
}

/** The config as the Settings screen may see it: secret values are replaced by a flag. */
export type PublicField = { name: string; value: string; secret: boolean; has_value: boolean };
export function publicFields(fields: FiscalField[]): PublicField[] {
  return fields.map((f) => ({ name: f.name, value: f.secret ? "" : f.value, secret: !!f.secret, has_value: !!f.value }));
}

/* ---------- Health of a machine's bridge ---------- */

export type Health = "manual" | "online" | "offline" | "never";
export function bridgeHealth(d: { mode: FiscalMode; last_seen: number | null }, now: number): Health {
  if (d.mode === "manual") return "manual";
  if (d.last_seen == null) return "never";
  return now - d.last_seen <= BRIDGE_ONLINE_MS ? "online" : "offline";
}

/* ---------- The receipt the machine must print ---------- */

export type FiscalKind = "sale" | "refund" | "test";
export type FiscalLine = { name: string; qty: number; price: number; tax_code: TaxCode; tax_name: string; vat: number; total: number };
export type FiscalPayment = { kind: PayKind; name: string; amount: number; tendered?: number; change?: number };
export type FiscalPayload = {
  protocol: number;
  kind: FiscalKind;
  /** The BytePay order id. The machine must never print the same ref twice. */
  ref: string;
  receipt_no: string | null;
  at: number;
  cashier: string | null;
  customer: string | null;
  currency: "TZS";
  /** true: line prices already hold VAT (supermarket style). false: VAT is added on top of the line price. */
  prices_include_vat: boolean;
  lines: FiscalLine[];
  payments: FiscalPayment[];
  vat_total: number;
  /** What the customer pays (or gets back, for a refund). Always positive. */
  total: number;
  /** For a refund: the sale it undoes, and its fiscal number when known (the server fills that in). */
  refund_of: { ref: string; fiscal_no: string | null } | null;
};

export type OrderLike = {
  id: string;
  receipt_no?: string;
  created_at: number;
  items: { name: string; price: number; qty: number; tax_code?: TaxCode }[];
  total_amount: number;
  vat_mode?: "inclusive" | "exclusive";
  vat_amount?: number;
  tender?: "cash" | "mobile";
  wallet_paid?: number;
  debt_added?: number;
  amount_received?: number;
  change_returned?: number;
  customer_name?: string;
  customer_id?: string;
  is_reversal?: boolean;
  reversal_of?: string;
  cashier_name?: string;
};

export type Built = { ok: true; payload: FiscalPayload } | { ok: false; error: string };

/**
 * The receipt for one finished sale or credit note, in the words of the machine's tax and payment
 * names. Refuses (never guesses) when the lines, VAT or payments do not add up to the total, so a
 * wrong figure can never reach a fiscal receipt.
 */
export function buildFiscalPayload(order: OrderLike, cfg: Pick<FiscalConfig, "tax_map" | "pay_map">): Built {
  const refund = order.is_reversal === true;
  const sign = refund ? -1 : 1;
  if (!order.items.length) return { ok: false, error: "The sale has no items." };
  const mode = order.vat_mode === "exclusive" ? "exclusive" : order.vat_mode === "inclusive" ? "inclusive" : null;
  const lines: FiscalLine[] = [];
  for (const i of order.items) {
    const qty = Math.abs(i.qty), price = i.price;
    if (!i.name?.trim() || !(qty > 0) || !Number.isFinite(qty) || !(price >= 0) || !Number.isFinite(price)) return { ok: false, error: `The item "${i.name || "?"}" has no valid quantity or price.` };
    const code: TaxCode = validTaxCode(i.tax_code) ? i.tax_code : "A";
    const amount = Math.round(price * qty);
    const vat = mode ? lineVat(amount, code, mode) : 0;
    lines.push({ name: i.name.trim().slice(0, 60), qty, price, tax_code: code, tax_name: cfg.tax_map[code], vat, total: mode === "exclusive" ? amount + vat : amount });
  }
  const total = Math.abs(order.total_amount);
  const sum = lines.reduce((n, l) => n + l.total, 0);
  if (sum !== total) return { ok: false, error: `The items add up to ${sum} but the sale total is ${total}. A charge that is not an item (delivery or service fee) cannot go on a fiscal receipt yet.` };
  const vatTotal = lines.reduce((n, l) => n + l.vat, 0);
  if (order.vat_amount != null && Math.abs(order.vat_amount) !== vatTotal) return { ok: false, error: `VAT on the receipt (${vatTotal}) differs from VAT on the sale (${Math.abs(order.vat_amount)}).` };

  const wallet = Math.max(0, Math.abs(order.wallet_paid ?? 0)), debt = Math.max(0, Math.abs(order.debt_added ?? 0));
  const rest = total - wallet - debt;
  if (rest < 0) return { ok: false, error: "The payments are more than the sale total." };
  const payments: FiscalPayment[] = [];
  if (rest > 0) {
    const kind: PayKind = order.tender === "mobile" ? "mobile" : "cash";
    const p: FiscalPayment = { kind, name: cfg.pay_map[kind], amount: rest };
    if (!refund && kind === "cash" && order.amount_received != null && order.amount_received >= rest) { p.tendered = order.amount_received; p.change = Math.max(0, order.change_returned ?? 0); }
    payments.push(p);
  }
  if (wallet > 0) payments.push({ kind: "wallet", name: cfg.pay_map.wallet, amount: wallet });
  if (debt > 0) payments.push({ kind: "credit", name: cfg.pay_map.credit, amount: debt });
  if (payments.reduce((n, p) => n + p.amount, 0) !== total) return { ok: false, error: "The payments do not add up to the sale total." };

  return {
    ok: true,
    payload: {
      protocol: FISCAL_PROTOCOL,
      kind: refund ? "refund" : "sale",
      ref: order.id,
      receipt_no: order.receipt_no ?? null,
      at: order.created_at,
      cashier: order.cashier_name?.trim().slice(0, 60) || null,
      customer: order.customer_id && order.customer_id !== "walkin" ? order.customer_name?.trim().slice(0, 60) || null : null,
      currency: "TZS",
      prices_include_vat: mode !== "exclusive",
      lines,
      payments,
      vat_total: vatTotal,
      total,
      refund_of: refund && order.reversal_of ? { ref: order.reversal_of, fiscal_no: null } : null,
    },
  };
  // `sign` documents that a credit note carries negative quantities; the receipt always shows positive ones.
  void sign;
}

/** The server puts the machine's own tax and payment names on a receipt, so a till can never choose them. */
export function applyMaps(p: FiscalPayload, cfg: Pick<FiscalConfig, "tax_map" | "pay_map">): FiscalPayload {
  return {
    ...p,
    lines: p.lines.map((l) => ({ ...l, tax_name: cfg.tax_map[l.tax_code] ?? l.tax_code })),
    payments: p.payments.map((x) => ({ ...x, name: cfg.pay_map[x.kind] ?? x.kind })),
  };
}

/* ---------- Jobs ---------- */

export type JobStatus = "queued" | "sending" | "done" | "failed" | "needs_check" | "cancelled";
export const jobIsOpen = (s: JobStatus) => s === "queued" || s === "sending";
/** Needs a person: the machine may or may not have printed. */
export const jobNeedsPerson = (s: JobStatus) => s === "failed" || s === "needs_check";

export const JOB_LABEL: Record<JobStatus, string> = {
  queued: "Waiting for the machine",
  sending: "Printing on the machine",
  done: "Fiscal receipt printed",
  failed: "Machine could not print",
  needs_check: "Check the machine",
  cancelled: "Skipped",
};

/** A fiscal receipt number as printed on the machine's slip (typed by hand or sent by a bridge). */
export function cleanFiscalNo(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const s = String(raw).trim().replace(/\s+/g, "");
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/.test(s) ? s : null;
}

export type BridgeResult =
  | { ok: true; job_id: string; outcome: "done"; fiscal_no: string; fiscal_code: string | null; verify_url: string | null; device_serial: string | null; z_no: string | null }
  | { ok: true; job_id: string; outcome: "failed"; error: string; retry: boolean }
  | { ok: true; job_id: string; outcome: "unknown"; error: string }
  | { ok: false; error: string };

/** Reads what the bridge posts after it tried a job. Loose about extras, strict about the number. */
export function parseBridgeResult(raw: unknown): BridgeResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const job_id = typeof r.job_id === "string" && /^[A-Za-z0-9_-]{6,60}$/.test(r.job_id) ? r.job_id : null;
  if (!job_id) return { ok: false, error: "job_id is missing" };
  const err = typeof r.error === "string" ? r.error.trim().slice(0, 300) : "";
  if (r.outcome === "unknown") return { ok: true, job_id, outcome: "unknown", error: err || "The bridge could not tell whether the machine printed." };
  if (r.ok === true || r.outcome === "done") {
    const fiscal_no = cleanFiscalNo(r.fiscal_no);
    if (!fiscal_no) return { ok: false, error: "A finished receipt needs fiscal_no (letters, numbers and . _ / - only)." };
    const opt = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
    const url = opt(r.verify_url, 300);
    return { ok: true, job_id, outcome: "done", fiscal_no, fiscal_code: opt(r.fiscal_code, 80), verify_url: url && /^https:\/\//i.test(url) ? url : null, device_serial: opt(r.device_serial, 60), z_no: opt(r.z_no, 20) };
  }
  return { ok: true, job_id, outcome: "failed", error: err || "The machine did not accept the receipt.", retry: r.retry === true };
}

/** What happens to a job after the bridge says it failed. */
export function afterFailure(attempts: number, retry: boolean): "queued" | "failed" {
  return retry && attempts < MAX_ATTEMPTS ? "queued" : "failed";
}

/**
 * How long a receipt waits before the bridge gets it again after a soft failure (paper out,
 * cable loose). Without a pause all the tries would be used up in a couple of seconds, long
 * before anyone could fix the machine: 15 s, 30 s, 60 s, 120 s.
 */
export function retryDelayMs(attempts: number): number {
  const n = Math.max(1, Math.min(Math.floor(attempts) || 1, 6));
  return Math.min(5 * 60_000, 15_000 * 2 ** (n - 1));
}

/** Positive whole-shilling check used by the staff functions before they store a payload. */
export function payloadError(p: unknown): string | null {
  const x = p as Partial<FiscalPayload> | null;
  if (!x || typeof x !== "object") return "No receipt data.";
  if (x.protocol !== FISCAL_PROTOCOL) return "Unknown receipt format.";
  if (x.kind !== "sale" && x.kind !== "refund") return "Unknown receipt kind.";
  if (typeof x.ref !== "string" || !x.ref || x.ref.length > 80) return "Missing sale reference.";
  if (!Array.isArray(x.lines) || !x.lines.length || x.lines.length > 200) return "A receipt needs 1 to 200 lines.";
  if (!Array.isArray(x.payments) || !x.payments.length || x.payments.length > 6) return "A receipt needs its payments.";
  if (!Number.isFinite(x.total) || (x.total as number) <= 0) return "The total must be above zero.";
  const sum = x.lines.reduce((n, l) => n + (Number(l?.total) || 0), 0);
  if (sum !== x.total) return "The lines do not add up to the total.";
  const paid = x.payments.reduce((n, p) => n + (Number(p?.amount) || 0), 0);
  if (paid !== x.total) return "The payments do not add up to the total.";
  for (const l of x.lines) {
    if (typeof l?.name !== "string" || !l.name.trim() || !(l.qty > 0) || !(l.price >= 0) || !validTaxCode(l.tax_code)) return "A line is not valid.";
  }
  for (const pay of x.payments) {
    if (!PAY_KINDS.includes(pay?.kind as PayKind) || !(Number(pay.amount) > 0)) return "A payment is not valid.";
  }
  return null;
}
