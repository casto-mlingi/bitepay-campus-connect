/**
 * The supermarket Home tab (route /staff): one light page of cards for the chosen day or period.
 *
 * Light on purpose: nothing is fetched (everything is already on the device), the figures come from one memoised pass
 * (ops-dashboard), the period starts on Today, and the only chart is loaded on demand. Who sees what:
 *  - owner and supervisor (finance.view): everything, for all cashiers or one chosen cashier, with profit;
 *  - everyone else who sells: only their own day ("My performance"), no profit and nothing about colleagues.
 */
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, CheckCircle2, FileText, Table2 } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { useBranch } from "@/lib/use-finance-books";
import { booksOf } from "@/lib/store-finance";
import { useExpiry } from "@/lib/use-expiry";
import { storeFeatures } from "@/lib/store-modules";
import { riderBooks } from "@/lib/delivery";
import { ShiftReportModal } from "@/components/retail-shift";
import { LossClearButton } from "@/components/loss-clear-dialog";
import {
  buildDashboard, changePct, customPeriod, dashPeriod, DASH_PRESETS, expiryBlock, MAX_CUSTOM_DAYS,
  type Dashboard, type DashData, type DashKey, type DashPeriod,
} from "@/lib/ops-dashboard";

const SalesChart = lazy(() => import("@/components/sales-chart"));

const localIso = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayTime = (t: number) => `${new Date(t).toLocaleDateString([], { day: "2-digit", month: "short" })} ${hhmm(t)}`;

/* ---------- Small building blocks ---------- */

function Card({ title, note, action, children, className = "" }: { title: string; note?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border bg-surface p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold leading-tight">{title}</h3>
          {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, sub, change, good = "up", tone }: { label: string; value: string; sub?: string; change?: number | null; good?: "up" | "down"; tone?: "bad" }) {
  const better = change === null || change === undefined ? null : good === "up" ? change >= 0 : change <= 0;
  return (
    <div className="min-w-0 rounded-2xl border bg-surface p-3.5 sm:p-4">
      <div className="text-xs font-semibold text-muted-foreground">{label}</div>
      <div className={`mt-1 truncate font-mono text-xl font-bold sm:text-2xl ${tone === "bad" ? "text-destructive" : ""}`}>{value}</div>
      <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-xs">
        {change !== null && change !== undefined && change !== 0 && (
          <span className={`inline-flex items-center gap-0.5 font-semibold ${better ? "text-success" : "text-destructive"}`}>
            {change > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{Math.abs(change)}%
          </span>
        )}
        {sub && <span className="text-muted-foreground">{sub}</span>}
      </div>
    </div>
  );
}

function Rows({ rows, empty }: { rows: { label: string; value: string; sub?: string; tone?: "bad" | "good" }[]; empty: string }) {
  if (!rows.length) return <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y">
      {rows.map((r) => (
        <li key={r.label + (r.sub ?? "")} className="flex items-baseline justify-between gap-3 py-2 text-sm">
          <span className="min-w-0 truncate" title={r.label}>{r.label}{r.sub && <span className="ml-1.5 text-xs text-muted-foreground">{r.sub}</span>}</span>
          <span className={`shrink-0 font-mono text-xs font-semibold ${r.tone === "bad" ? "text-destructive" : r.tone === "good" ? "text-success" : ""}`}>{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** One thin bar per row, scaled to the biggest: how the till was paid. */
function Split({ rows, empty }: { rows: { label: string; value: number; color: string }[]; empty: string }) {
  const total = rows.reduce((n, r) => n + Math.max(0, r.value), 0);
  if (total <= 0) return <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.filter((r) => r.value > 0).map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />{r.label}</span>
            <span className="shrink-0 font-mono text-xs font-semibold">{formatTZS(r.value)} <span className="font-normal text-muted-foreground">· {Math.round((r.value / total) * 100)}%</span></span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / total) * 100)}%`, background: r.color }} /></div>
        </li>
      ))}
    </ul>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold ${active ? "border-primary bg-primary text-primary-foreground" : "bg-surface hover:bg-muted"}`}>
      {children}
    </button>
  );
}

const SHIFTS_SHOWN = 10;
const varText = (v: number | undefined, t: (s: string) => string) =>
  v === undefined ? "–" : v === 0 ? t("OK") : v < 0 ? `${t("Short")} ${formatTZS(-v)}` : `${t("Over")} ${formatTZS(v)}`;
const varTone = (v: number | undefined): "bad" | "good" | undefined => (v === undefined ? undefined : v < 0 ? "bad" : v === 0 ? "good" : undefined);

/* ---------- Page ---------- */

export function SalesDashboard({ onOpenCollections }: { onOpenCollections?: () => void }) {
  const { t } = useT();
  const { currentUser, can, store, profiles, vendors, riderHandovers } = useStore();
  const branch = useBranch();
  const books = booksOf(branch);
  const expiry = useExpiry();
  const features = storeFeatures(store);

  const me = currentUser?.id ?? "";
  const full = can("finance.view");
  const keeper = can("grn.receive") || full;

  const [key, setKey] = useState<DashKey>("today");
  const [from, setFrom] = useState(() => localIso(Date.now()));
  const [to, setTo] = useState(() => localIso(Date.now()));
  const [cashier, setCashier] = useState("");
  const [asTable, setAsTable] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [allShifts, setAllShifts] = useState(false);

  const dayStamp = new Date().toDateString();
  const custom = useMemo(() => (key === "custom" ? customPeriod(from, to) : null), [key, from, to, dayStamp]);
  const period: DashPeriod = useMemo(() => (key === "custom" ? custom?.period ?? dashPeriod("today") : dashPeriod(key)), [key, custom, dayStamp]);
  const who = full ? cashier || null : me;

  const names = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of profiles) m[p.id] = p.full_name;
    for (const s of branch.shifts) m[s.cashier_id] ??= s.cashier_name;
    for (const v of vendors) m[v.id] = v.name;
    return m;
  }, [profiles, vendors, branch.shifts]);

  const data = useMemo<DashData>(() => ({
    orders: branch.orders, shifts: branch.shifts, expenses: branch.expenses, purchases: branch.purchases, vendorPayments: branch.vendorPayments,
    staffDebtPayments: branch.staffDebtPayments ?? [], costEntries: books.costEntries, wasteEntries: books.wasteEntries, products: branch.products, names,
  }) as unknown as DashData, [branch, books, names]);

  const d: Dashboard = useMemo(() => buildDashboard(data, period, { cashierId: who }), [data, period, who]);
  // A supervisor or owner who also sells gets their own day as a card of its own, when they are looking at everyone.
  const mineToo = full && !who && can("pos.sell");
  const mineRaw: Dashboard | null = useMemo(() => (mineToo ? buildDashboard(data, period, { cashierId: me }) : null), [mineToo, data, period, me]);
  const mine = mineRaw && mineRaw.head.receipts + mineRaw.prev.receipts + mineRaw.head.refundCount + mineRaw.voids.count + mineRaw.shifts.rows.length > 0 ? mineRaw : null;

  const cashiers = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of branch.shifts) seen.set(s.cashier_id, names[s.cashier_id] ?? s.cashier_name);
    for (const o of branch.orders) if (o.cashier_id && !seen.has(o.cashier_id)) seen.set(o.cashier_id, names[o.cashier_id] ?? o.cashier_name ?? o.cashier_id);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]));
  }, [branch.shifts, branch.orders, names]);

  const stock = useMemo(() => {
    if (!keeper) return null;
    const pos = new Map([...expiry].map(([id, v]) => [id, { name: v.name, expired: v.expired, soon: v.soon, next: v.next ?? "" }]));
    return expiryBlock(pos, books.retailBook.cost);
  }, [keeper, expiry, books.retailBook.cost]);

  const owed = useMemo(() => {
    if (!full) return null;
    const customers = branch.receivableOrders.reduce((n, o) => n + (o.outstanding > 0 ? o.outstanding : 0), 0);
    const riders = features.onlineOrders ? riderBooks(branch.orders as never, (riderHandovers ?? []) as never) : { held: 0, debt: 0 };
    return { customers, riderHeld: riders.held, riderDebt: riders.debt };
  }, [full, branch.receivableOrders, branch.orders, riderHandovers, features.onlineOrders]);

  const prevLabel = t(d.previous.label);
  const vsNote = (n: number) => `${t("vs")} ${prevLabel.toLowerCase()} ${formatTZS(n)}`;
  const oneDay = d.chart.kind === "hour";
  const shiftToOpen = report ? branch.shifts.find((s) => s.id === report) : undefined;

  const alerts: string[] = [];
  if (full) {
    if (d.shifts.longOpen > 0) alerts.push(`${d.shifts.longOpen} ${t("shift(s) open for more than 14 hours")}`);
    if (d.shifts.short > 0) alerts.push(`${t("Cash or mobile money short")}: ${formatTZS(d.shifts.short)}`);
    if (stock && stock.expiredItems > 0) alerts.push(`${stock.expiredItems} ${t("item(s) past their date")}`);
    if (d.credit.owed > 0) alerts.push(`${t("Staff owe")} ${formatTZS(d.credit.owed)}`);
  }

  return (
    <div className="fin-viz space-y-4">
      {/* Filters */}
      <div className="space-y-3 rounded-2xl border bg-surface p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t("Period")}>
            {DASH_PRESETS.map((p) => <Chip key={p.key} active={key === p.key} onClick={() => setKey(p.key)}>{t(p.label)}</Chip>)}
            <Chip active={key === "custom"} onClick={() => setKey("custom")}>{t("Choose dates")}</Chip>
          </div>
          {full && (
            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              {t("Cashier")}
              <select value={cashier} onChange={(e) => setCashier(e.target.value)} className="h-9 min-w-40 rounded-lg border bg-background px-2 text-sm font-normal text-foreground">
                <option value="">{t("All cashiers")}</option>
                {cashiers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          )}
        </div>
        {key === "custom" && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-semibold text-muted-foreground">{t("From")}
              <input type="date" value={from} max={localIso(Date.now())} onChange={(e) => setFrom(e.target.value)} className="mt-1 block h-10 rounded-lg border bg-background px-2 text-sm font-normal text-foreground" />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">{t("To")}
              <input type="date" value={to} max={localIso(Date.now())} onChange={(e) => setTo(e.target.value)} className="mt-1 block h-10 rounded-lg border bg-background px-2 text-sm font-normal text-foreground" />
            </label>
            {!custom && <p className="pb-2 text-xs text-destructive">{t("Pick a start date that is not after the end date.")}</p>}
            {custom?.clamped && <p className="pb-2 text-xs text-muted-foreground">{t("Showing the last")} {MAX_CUSTOM_DAYS} {t("days up to the end date.")}</p>}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{t(period.label)}</span>
          {full && who ? <> · {names[who] ?? t("Cashier")}</> : null}
          {" · "}{t("compared with")} {prevLabel.toLowerCase()}
          {!full && <> · {t("Your own sales only")}</>}
        </p>
      </div>

      {alerts.length > 0 && (
        <div className="flex flex-wrap gap-2" role="status">
          {alerts.map((a) => (
            <span key={a} className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs font-semibold"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{a}</span>
          ))}
        </div>
      )}

      {/* Headline */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={t("Net sales")} value={formatTZS(d.head.net)} change={changePct(d.head.net, d.prev.net)} sub={vsNote(d.prev.net)} />
        {full
          ? <Tile label={t("Gross profit")} value={formatTZS(d.head.profit)} change={changePct(d.head.profit, d.prev.profit)} sub={d.head.revenue > 0 ? `${Math.round((d.head.profit / d.head.revenue) * 100)}% ${t("margin")}` : undefined} />
          : <Tile label={t("Refunds")} value={formatTZS(d.head.refunds)} sub={`${d.head.refundCount} ${t("refund(s)")}`} good="down" />}
        <Tile label={t("Receipts")} value={String(d.head.receipts)} change={changePct(d.head.receipts, d.prev.receipts)} sub={full && d.head.refundCount > 0 ? `${d.head.refundCount} ${t("refund(s)")}` : undefined} />
        <Tile label={t("Average basket")} value={formatTZS(d.head.avgBasket)} change={changePct(d.head.avgBasket, d.prev.avgBasket)} />
      </div>

      {/* Chart + how customers paid */}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={oneDay ? t("Sales through the day") : t("Sales by day")} note={t("Without VAT")}
          action={
            <div className="flex shrink-0 rounded-lg border p-0.5" role="group" aria-label={t("Chart or table")}>
              {([[t("Chart"), false, BarChart3], [t("Table"), true, Table2]] as const).map(([label, value, Icon]) => (
                <button key={label} type="button" aria-pressed={asTable === value} onClick={() => setAsTable(value)}
                  className={`flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold ${asTable === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
              ))}
            </div>
          }>
          {d.chart.points.length === 0 || d.chart.points.every((p) => p.sales === 0 && !p.profit)
            ? <p className="flex h-40 items-center justify-center text-sm text-muted-foreground">{t("No sales in this period.")}</p>
            : asTable
              ? (
                <div className="max-h-60 overflow-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left font-semibold">{oneDay ? t("Hour") : t("Day")}</th><th className="px-3 py-2 text-right font-semibold">{t("Sales")}</th>{full && <th className="px-3 py-2 text-right font-semibold">{t("Gross profit")}</th>}</tr></thead>
                    <tbody className="divide-y">{d.chart.points.map((p) => <tr key={p.label}><td className="px-3 py-1.5">{p.label}</td><td className="px-3 py-1.5 text-right font-mono">{formatTZS(p.sales)}</td>{full && <td className="px-3 py-1.5 text-right font-mono">{p.profit === undefined ? "–" : formatTZS(p.profit)}</td>}</tr>)}</tbody>
                  </table>
                </div>
              )
              : (
                <>
                  <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--v1)" }} />{t("Sales")}</li>
                    {full && !oneDay && <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--v2)" }} />{t("Gross profit")}</li>}
                  </ul>
                  <Suspense fallback={<div className="h-56 animate-pulse rounded-lg bg-muted/50" />}>
                    <SalesChart points={d.chart.points} salesLabel={t("Sales")} profitLabel={full && !oneDay ? t("Gross profit") : undefined} />
                  </Suspense>
                </>
              )}
        </Card>

        <Card title={t("Payments received")} note={t("How customers paid, VAT included")}>
          <Split empty={t("No payments yet.")} rows={[
            { label: t("Cash"), value: d.paid.cash, color: "var(--v1)" },
            { label: t("Mobile money"), value: d.paid.mobile, color: "var(--v2)" },
            ...(features.prepaidWallet ? [{ label: t("Customer wallet"), value: d.paid.wallet, color: "var(--v3)" }] : []),
            { label: t("On credit"), value: d.paid.credit, color: "var(--axis)" },
          ]} />
        </Card>
      </div>

      {/* Payments out + shifts */}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card title={t("Payments made")} note={t("Expenses, purchases and supplier payments")}>
          {d.payouts.total > 0 && (
            <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span><span className="text-xs text-muted-foreground">{t("Cash")}</span> <span className="font-mono font-semibold">{formatTZS(d.payouts.cash)}</span></span>
              <span><span className="text-xs text-muted-foreground">{t("Mobile money")}</span> <span className="font-mono font-semibold">{formatTZS(d.payouts.mobile)}</span></span>
              <span><span className="text-xs text-muted-foreground">{t("Total")}</span> <span className="font-mono font-semibold">{formatTZS(d.payouts.total)}</span></span>
            </div>
          )}
          <Rows empty={t("Nothing paid out in this period.")} rows={d.payouts.byKind.map((k) => ({ label: t(k.label), value: formatTZS(k.amount) }))} />
          {d.payouts.rows.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-xs font-semibold text-primary">{t("See each payment")}</summary>
              <Rows empty="" rows={d.payouts.rows.slice(0, 8).map((r) => ({ label: r.label, sub: `${hhmm(r.date)} · ${r.method === "bank" ? t("mobile") : t("cash")}`, value: formatTZS(r.amount) }))} />
            </details>
          )}
        </Card>

        <Card className="lg:col-span-2" title={t("Shifts and shortages")}
          note={`${d.shifts.closed} ${t("closed")} · ${d.shifts.open} ${t("open")}${d.shifts.short > 0 ? ` · ${t("Short")} ${formatTZS(d.shifts.short)}` : ""}${d.shifts.over > 0 ? ` · ${t("Over")} ${formatTZS(d.shifts.over)}` : ""}`}>
          {d.shifts.rows.length === 0
            ? <p className="py-4 text-center text-sm text-muted-foreground">{t("No shifts in this period.")}</p>
            : (
              <>
                <ul className="space-y-2 sm:hidden">
                  {(allShifts ? d.shifts.rows : d.shifts.rows.slice(0, SHIFTS_SHOWN)).map((r) => (
                    <li key={r.id} className="rounded-xl border p-3 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {full && <div className="font-semibold">{r.cashier_name}</div>}
                          <div className="text-xs">{dayTime(r.opened_at)}{r.closed_at ? ` – ${hhmm(r.closed_at)}` : ""}</div>
                          <div className="text-xs text-muted-foreground">{r.open ? <span className={r.hoursOpen && r.hoursOpen > 14 ? "font-semibold text-destructive" : "font-semibold text-warning-foreground"}>{t("Open")} · {r.hoursOpen}h</span> : r.opened_on ?? ""}</div>
                        </div>
                        <div className="shrink-0 text-right"><div className="whitespace-nowrap font-mono text-xs font-semibold">{formatTZS(r.sales)}</div><div className="text-xs text-muted-foreground">{r.receipts} {r.receipts === 1 ? t("receipt") : t("receipts")}</div></div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                          {!r.open && <span className={varTone(r.cashVariance) === "bad" ? "font-semibold text-destructive" : varTone(r.cashVariance) === "good" ? "text-success" : ""}>{t("Cash")}: {r.notCounted ? t("Not counted") : varText(r.cashVariance, t)}</span>}
                          {!r.open && r.mobileVariance !== undefined && <span className={varTone(r.mobileVariance) === "bad" ? "font-semibold text-destructive" : varTone(r.mobileVariance) === "good" ? "text-success" : ""}>{t("Mobile money")}: {varText(r.mobileVariance, t)}</span>}
                        </div>
                        <Button type="button" size="sm" variant="outline" className="h-9 shrink-0 px-2.5" onClick={() => setReport(r.id)}><FileText className="mr-1 h-3.5 w-3.5" />{r.open ? t("X report") : t("Z report")}</Button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[32rem] text-sm">
                  <thead className="text-xs text-muted-foreground"><tr>
                    {full && <th scope="col" className="py-2 pr-3 text-left font-semibold">{t("Cashier")}</th>}
                    <th scope="col" className="py-2 pr-3 text-left font-semibold">{t("Shift")}</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">{t("Net sales")}</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">{t("Cash")}</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">{t("Mobile money")}</th>
                    <th scope="col" className="py-2 text-right font-semibold"><span className="sr-only">{t("Report")}</span></th>
                  </tr></thead>
                  <tbody className="divide-y">
                    {(allShifts ? d.shifts.rows : d.shifts.rows.slice(0, SHIFTS_SHOWN)).map((r) => (
                      <tr key={r.id}>
                        {full && <td className="py-2 pr-3">{r.cashier_name}</td>}
                        <td className="py-2 pr-3 text-xs">
                          <div>{dayTime(r.opened_at)}{r.closed_at ? ` – ${hhmm(r.closed_at)}` : ""}</div>
                          <div className="text-muted-foreground">{r.open ? <span className={r.hoursOpen && r.hoursOpen > 14 ? "font-semibold text-destructive" : "font-semibold text-warning-foreground"}>{t("Open")} · {r.hoursOpen}h</span> : r.opened_on ?? ""}</div>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3 text-right font-mono text-xs">{formatTZS(r.sales)}<div className="font-sans text-muted-foreground">{r.receipts} {r.receipts === 1 ? t("receipt") : t("receipts")}</div></td>
                        <td className={`py-2 pr-3 text-right font-mono text-xs ${varTone(r.cashVariance) === "bad" ? "font-semibold text-destructive" : varTone(r.cashVariance) === "good" ? "text-success" : ""}`}>{r.notCounted ? t("Not counted") : varText(r.cashVariance, t)}</td>
                        <td className={`py-2 pr-3 text-right font-mono text-xs ${varTone(r.mobileVariance) === "bad" ? "font-semibold text-destructive" : varTone(r.mobileVariance) === "good" ? "text-success" : ""}`}>{varText(r.mobileVariance, t)}</td>
                        <td className="py-2 text-right"><Button type="button" size="sm" variant="outline" className="h-8 px-2" onClick={() => setReport(r.id)}><FileText className="mr-1 h-3.5 w-3.5" />{r.open ? t("X report") : t("Z report")}</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {d.shifts.rows.length > SHIFTS_SHOWN && (
                  <button type="button" className="mt-2 text-xs font-semibold text-primary" onClick={() => setAllShifts((v) => !v)}>
                    {allShifts ? t("Show fewer shifts") : `${t("Show all shifts")} (${d.shifts.rows.length})`}
                  </button>
                )}
              </>
            )}
        </Card>
      </div>

      {/* Losses, expiry, staff credit */}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {full && <Card title={who ? t("Charged to this cashier") : t("Losses")} note={who ? t("Stock shortages charged at shift close") : t("Shortages, wastage and returned goods")} action={who ? undefined : <LossClearButton />}>
          {d.losses.total !== 0 || d.losses.parts.length > 0 ? (
            <>
              <div className={`mb-2 font-mono text-xl font-bold ${d.losses.total > 0 ? "text-destructive" : ""}`}>{formatTZS(d.losses.total)}</div>
              <Rows empty="" rows={d.losses.parts.map((p) => ({ label: t(p.label), sub: `${p.count}×`, value: formatTZS(p.amount), tone: p.amount < 0 ? "good" : undefined }))} />
              {d.losses.recent.length > 0 && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-xs font-semibold text-primary">{t("Latest entries")}</summary>
                  <Rows empty="" rows={d.losses.recent.map((r) => ({ label: r.memo, sub: dayTime(r.date), value: formatTZS(r.amount) }))} />
                </details>
              )}
            </>
          ) : <p className="flex items-center justify-center gap-1.5 py-4 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-success" />{t("No losses in this period.")}</p>}
        </Card>}

        {stock && (
          <Card title={t("Expired and expiring items")} note={t("Items received with a date. Expiring means within 7 days.")}>
            {stock.rows.length === 0
              ? <p className="flex items-center justify-center gap-1.5 py-4 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-success" />{t("Nothing expired or expiring soon.")}</p>
              : (
                <>
                  <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span><span className="text-xs text-muted-foreground">{t("Expired")}</span> <span className="font-mono font-semibold text-destructive">{stock.expiredPieces}</span> <span className="text-xs text-muted-foreground">({formatTZS(stock.expiredValue)})</span></span>
                    <span><span className="text-xs text-muted-foreground">{t("Expiring soon")}</span> <span className="font-mono font-semibold">{stock.soonPieces}</span></span>
                  </div>
                  <Rows empty="" rows={stock.rows.map((r) => ({ label: r.name, sub: r.expired > 0 ? `${r.expired} ${t("expired")}${r.soon > 0 ? ` · ${r.soon} ${t("soon")}` : ""}` : `${r.soon} ${t("soon")} · ${r.next}`, value: r.value > 0 ? formatTZS(r.value) : "", tone: r.expired > 0 ? "bad" : undefined }))} />
                </>
              )}
          </Card>
        )}

        {full && <Card title={who ? t("Staff credit balance") : t("Staff credit")} note={t("Cash short, stock charged and goods taken on staff credit")}>
          <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span className={`font-mono text-xl font-bold ${d.credit.owed > 0 ? "text-destructive" : ""}`}>{formatTZS(d.credit.owed)}</span>
            <span className="text-xs text-muted-foreground">{who ? t("owed") : `${d.credit.people} ${d.credit.people === 1 ? t("person owes") : t("people owe")}`}</span>
          </div>
          <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{t("New in period")} <span className="font-mono font-semibold text-foreground">{formatTZS(d.credit.newCharges)}</span></span>
            <span>{t("Repaid in period")} <span className="font-mono font-semibold text-foreground">{formatTZS(d.credit.repaid)}</span></span>
          </div>
          {!who && <Rows empty={t("Nobody owes the store.")} rows={d.credit.top.map((p) => ({ label: p.name, value: formatTZS(p.balance), tone: "bad" as const }))} />}
        </Card>}
      </div>

      {/* Money owed to the store (owner and supervisor) */}
      {owed && (owed.customers > 0 || owed.riderHeld > 0 || owed.riderDebt > 0) && (
        <Card title={t("Money still to collect")} note={t("Right now, not only this period")}
          action={onOpenCollections && <button type="button" className="shrink-0 text-xs font-semibold text-primary" onClick={onOpenCollections}>{t("Open Collections")}</button>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tile label={t("Customers owe")} value={formatTZS(owed.customers)} />
            {features.onlineOrders && <Tile label={t("Riders hold")} value={formatTZS(owed.riderHeld)} />}
            {features.onlineOrders && owed.riderDebt > 0 && <Tile label={t("Rider shortages")} value={formatTZS(owed.riderDebt)} tone="bad" />}
          </div>
        </Card>
      )}

      {/* My performance */}
      {(!full || mine) && (
        <MyPerformance d={mine ?? d} full={full} />
      )}

      {shiftToOpen && <ShiftReportModal shift={shiftToOpen} onClose={() => setReport(null)} />}
    </div>
  );
}

/** Your own numbers for the period, compared with the one before. Never ranked against anyone else. */
function MyPerformance({ d, full }: { d: Dashboard; full: boolean }) {
  const { t } = useT();
  return (
    <Card title={t("My performance")} note={full ? t("Your own sales as a cashier") : t("Only you can see this. It is not compared with other staff.")}>
      {full && (
        <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label={t("My sales")} value={formatTZS(d.head.net)} change={changePct(d.head.net, d.prev.net)} />
          <Tile label={t("Receipts")} value={String(d.head.receipts)} change={changePct(d.head.receipts, d.prev.receipts)} />
          <Tile label={t("Average basket")} value={formatTZS(d.head.avgBasket)} change={changePct(d.head.avgBasket, d.prev.avgBasket)} />
          <Tile label={t("Refunds and voids")} value={String(d.head.refundCount + d.voids.count)} sub={formatTZS(d.head.refunds + d.voids.value)} good="down" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!full && <Tile label={t("Voided items")} value={String(d.voids.count)} sub={formatTZS(d.voids.value)} good="down" />}
        <Tile label={t("Charged to me this period")} value={formatTZS(d.losses.total)} tone={d.losses.total > 0 ? "bad" : undefined} good="down" />
        <Tile label={t("Cash and mobile money short")} value={formatTZS(d.shifts.short)} tone={d.shifts.short > 0 ? "bad" : undefined} good="down" sub={d.shifts.over > 0 ? `${t("Over")} ${formatTZS(d.shifts.over)}` : undefined} />
        <Tile label={t("My staff credit balance")} value={formatTZS(d.credit.owed)} tone={d.credit.owed > 0 ? "bad" : undefined} good="down" sub={d.credit.repaid > 0 ? `${t("Repaid in period")} ${formatTZS(d.credit.repaid)}` : undefined} />
      </div>
    </Card>
  );
}

export default SalesDashboard;
