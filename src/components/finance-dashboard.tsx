import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Info, OctagonAlert, Table2, BarChart3 } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { useFinanceBooks, useFinanceLedger } from "@/lib/use-finance-books";
import { useReceivableItems } from "@/lib/use-receivable-items";
import { BUCKETS, agingTotals } from "@/lib/receivables";
import { payableTotals } from "@/lib/payables";
import { balances } from "@/lib/accounting";
import { PeriodPicker, downloadCsv } from "@/components/period-picker";
import {
  financeAlerts, financeMetrics, metricsCsv, pctChange, presetPeriod, previousPeriod,
  type Alert, type Bucket, type Metrics, type PeriodKey,
} from "@/lib/finance-metrics";

export type DashboardTarget = "payables" | "receivables" | "expenses";

/** 1.2M, 450k, 980: short enough for a chart axis on a phone. */
export function compact(n: number) {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (a >= 1e3) return `${s}${Math.round(a / 1e3)}k`;
  return `${n}`;
}

/* ---------- Small building blocks ---------- */

function Card({ title, note, action, children, className = "" }: { title: string; note?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border bg-surface p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold leading-tight">{title}</h3>
          {note && <p className="mt-0.5 text-xs text-[var(--ink2)]">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ViewToggle({ table, onChange }: { table: boolean; onChange: (t: boolean) => void }) {
  return (
    <div className="flex shrink-0 rounded-lg border p-0.5" role="group" aria-label="Chart or table">
      {([["Chart", false, BarChart3], ["Table", true, Table2]] as const).map(([label, value, Icon]) => (
        <button key={label} type="button" aria-pressed={table === value} onClick={() => onChange(value)}
          className={`flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold ${table === value ? "bg-primary text-primary-foreground" : "text-[var(--ink2)]"}`}>
          <Icon className="h-3.5 w-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className={i.line ? "h-0.5 w-4 rounded" : "h-2.5 w-2.5 rounded-sm"} style={{ background: i.color }} />
          <span>{i.label}</span>
        </li>
      ))}
    </ul>
  );
}

type TipRow = { dataKey?: string | number; name?: string; value?: number; color?: string };
function Tip({ active, payload, label }: { active?: boolean; payload?: TipRow[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-surface px-3 py-2 text-xs shadow-md">
      <div className="mb-1 text-[11px] text-[var(--ink2)]">{label}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
          <span className="font-mono font-semibold">{formatTZS(p.value ?? 0)}</span>
          <span className="text-[var(--ink2)]">{p.name}</span>
        </div>
      ))}
    </div>
  );
}

const axisProps = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: "var(--ink2)" } } as const;

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="max-h-72 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted/60 text-xs text-[var(--ink2)]">
          <tr>{head.map((h, i) => <th key={h} scope="col" className={`px-3 py-2 font-semibold ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={`px-3 py-1.5 ${j ? "text-right font-mono" : ""}`}>{typeof c === "number" ? formatTZS(c) : c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="flex h-40 items-center justify-center text-center text-sm text-[var(--ink2)]">{text}</p>;
}

/** One ranked horizontal bar per row: the label and amount on top, a thin bar under them. */
function Ranked({ rows, of, color = "var(--v1)", empty }: { rows: { name: string; value: number; sub?: string }[]; of?: number; color?: string; empty: string }) {
  if (!rows.length) return <Empty text={empty} />;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate" title={r.name}>{r.name}{r.sub && <span className="ml-1.5 text-xs text-[var(--ink2)]">{r.sub}</span>}</span>
            <span className="shrink-0 font-mono text-xs font-semibold">
              {formatTZS(r.value)}{of ? <span className="ml-1.5 font-sans font-normal text-[var(--ink2)]">{Math.round((r.value / of) * 100)}%</span> : null}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Delta({ now, before, label }: { now: number; before: number | null; label: string }) {
  if (before === null) return null; // "All time" has nothing to compare with
  const p = pctChange(now, before);
  if (p === null) return <span className="text-xs text-[var(--ink2)]">{now === 0 ? "–" : "New"} <span className="ml-0.5">vs {label.toLowerCase()}</span></span>;
  const up = p >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-0.5 text-xs font-semibold" style={{ color: up ? "var(--good)" : "var(--bad)" }}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span className="sr-only">{up ? "Up" : "Down"}</span>{Math.abs(p)}%
      <span className="ml-1 font-normal text-[var(--ink2)]">vs {label.toLowerCase()}</span>
    </span>
  );
}

function Tile({ label, value, hint, children, wide }: { label: string; value: string; hint?: string; children?: ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 rounded-2xl border bg-surface p-4 ${wide ? "col-span-2" : ""}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--ink2)]">{label}</div>
      <div className={`mt-1 truncate font-mono font-bold ${wide ? "text-2xl sm:text-3xl" : "text-xl"}`} title={value}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-[var(--ink2)]">{hint}</div>}
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

/* ---------- Charts ---------- */

function TrendChart({ buckets, unit }: { buckets: Bucket[]; unit: Metrics["bucketUnit"] }) {
  const [table, setTable] = useState(false);
  const data = buckets.map((b) => ({ label: b.label, sales: b.revenue, gross: b.grossProfit }));
  const last = data.length - 1;
  const endDot = (color: string) => (p: { cx?: number; cy?: number; index?: number; key?: string }) =>
    p.index === last && p.cx != null && p.cy != null
      ? <circle key={`${color}-${p.index}`} cx={p.cx} cy={p.cy} r={4.5} fill={color} stroke="var(--surface)" strokeWidth={2} />
      : <g key={`${color}-${p.index}`} />;
  return (
    <Card title="Sales and gross profit" note={`Without VAT, by ${unit}. Refunds are taken off.`} action={<ViewToggle table={table} onChange={setTable} />}>
      {data.length < 2 ? <Empty text="One day or less in this period. See Sales by hour below." /> : table
        ? <DataTable head={[unit[0].toUpperCase() + unit.slice(1), "Sales", "Gross profit"]} rows={data.map((d) => [d.label, d.sales, d.gross])} />
        : (
          <>
            <Legend items={[{ label: "Sales", color: "var(--v1)", line: true }, { label: "Gross profit", color: "var(--v2)", line: true }]} />
            <div className="h-64" role="img" aria-label={`Line chart of sales and gross profit by ${unit}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={28} interval="preserveStartEnd" />
                  <YAxis {...axisProps} width={44} tickFormatter={compact} />
                  <Tooltip content={<Tip />} cursor={{ stroke: "var(--axis)", strokeWidth: 1 }} />
                  <Line type="monotone" dataKey="sales" name="Sales" stroke="var(--v1)" strokeWidth={2} dot={endDot("var(--v1)")} activeDot={{ r: 4.5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
                  <Line type="monotone" dataKey="gross" name="Gross profit" stroke="var(--v2)" strokeWidth={2} dot={endDot("var(--v2)")} activeDot={{ r: 4.5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
    </Card>
  );
}

function MoneyChart({ buckets, unit }: { buckets: Bucket[]; unit: Metrics["bucketUnit"] }) {
  const [table, setTable] = useState(false);
  const data = buckets.map((b) => ({ label: b.label, in: b.cashIn, out: b.cashOut }));
  return (
    <Card title="Money in and out" note={`Cash, bank and mobile money, by ${unit}. Moving money between cash and bank is left out.`} action={<ViewToggle table={table} onChange={setTable} />}>
      {data.length < 1 || data.every((d) => !d.in && !d.out) ? <Empty text="No money moved in this period." /> : table
        ? <DataTable head={[unit[0].toUpperCase() + unit.slice(1), "Money in", "Money out"]} rows={data.map((d) => [d.label, d.in, d.out])} />
        : (
          <>
            <Legend items={[{ label: "Money in", color: "var(--v1)" }, { label: "Money out", color: "var(--v2)" }]} />
            <div className="h-64" role="img" aria-label={`Column chart of money in and money out by ${unit}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={28} interval="preserveStartEnd" />
                  <YAxis {...axisProps} width={44} tickFormatter={compact} />
                  <Tooltip content={<Tip />} cursor={{ fill: "var(--grid)", opacity: 0.5 }} />
                  <Bar dataKey="in" name="Money in" fill="var(--v1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                  <Bar dataKey="out" name="Money out" fill="var(--v2)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
    </Card>
  );
}

function HourChart({ hourly }: { hourly: number[] }) {
  const [table, setTable] = useState(false);
  const first = hourly.findIndex((v) => v > 0);
  const lastIdx = hourly.length - 1 - [...hourly].reverse().findIndex((v) => v > 0);
  const data = first < 0 ? [] : hourly.slice(first, lastIdx + 1).map((v, i) => ({ label: `${String(first + i).padStart(2, "0")}:00`, sales: v }));
  return (
    <Card title="Sales by hour" note="When customers buy. Without VAT." action={<ViewToggle table={table} onChange={setTable} />}>
      {!data.length ? <Empty text="No sales in this period." /> : table
        ? <DataTable head={["Hour", "Sales"]} rows={data.map((d) => [d.label, d.sales])} />
        : (
          <div className="h-56" role="img" aria-label="Column chart of sales by hour of the day">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="var(--grid)" strokeWidth={1} />
                <XAxis dataKey="label" {...axisProps} minTickGap={20} interval="preserveStartEnd" />
                <YAxis {...axisProps} width={44} tickFormatter={compact} />
                <Tooltip content={<Tip />} cursor={{ fill: "var(--grid)", opacity: 0.5 }} />
                <Bar dataKey="sales" name="Sales" fill="var(--v1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
    </Card>
  );
}

/* ---------- Alerts ---------- */

function Alerts({ alerts, onOpen, inventoryTab }: { alerts: Alert[]; onOpen: (t: DashboardTarget) => void; inventoryTab: string }) {
  if (!alerts.length) return <p className="flex items-center gap-2 rounded-2xl border bg-surface px-4 py-3 text-sm text-[var(--ink2)]"><Info className="h-4 w-4" /> Nothing needs your attention right now.</p>;
  const icon = (l: Alert["level"]) => l === "danger" ? <OctagonAlert className="h-4 w-4 shrink-0" style={{ color: "var(--bad)" }} /> : l === "warn" ? <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" /> : <Info className="h-4 w-4 shrink-0 text-[var(--ink2)]" />;
  const go = (a: Alert) => {
    const cls = "ml-auto shrink-0 text-xs font-semibold text-primary hover:underline";
    if (a.to === "payables" || a.to === "receivables" || a.to === "expenses") return <button type="button" className={cls} onClick={() => onOpen(a.to as DashboardTarget)}>Open</button>;
    if (a.to === "inventory") return <Link to="/inventory" search={{ tab: inventoryTab, production: "recipes", pots: "active" }} className={cls}>Open</Link>;
    if (a.to === "shift") return <Link to="/shift" className={cls}>Open</Link>;
    return null;
  };
  return (
    <ul className="divide-y rounded-2xl border bg-surface" aria-label="Needs attention">
      {alerts.map((a, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">{icon(a.level)}<span className="min-w-0">{a.text}</span>{go(a)}</li>
      ))}
    </ul>
  );
}

/* ---------- The dashboard ---------- */

export default function FinanceDashboard({ onOpen }: { onOpen: (t: DashboardTarget) => void }) {
  const { orders, purchases, expenses, vendorPayments, products, rawMaterials, shifts, store, cash, bank } = useStore();
  const books = useFinanceBooks();
  const ledger = useFinanceLedger(books);
  const receivableItems = useReceivableItems();
  const [periodKey, setPeriodKey] = useState<PeriodKey>("30d");

  const period = useMemo(() => presetPeriod(periodKey), [periodKey]);
  const prevPeriod = useMemo(() => previousPeriod(period), [period]);

  const input = useMemo(() => ({
    orders, costEntries: books.costEntries, wasteEntries: books.wasteEntries, ledger,
    expenses: expenses.map((e) => ({ id: e.id, date: e.date, category: e.category, amount: e.amount })),
    purchases: purchases.map((p) => ({ date: p.date, total_cost: p.total_cost, vat_line: p.vat_line })),
    products: products.map((p) => ({ id: p.id, category: p.category })),
  }), [orders, books.costEntries, books.wasteEntries, ledger, expenses, purchases, products]);

  const m = useMemo(() => financeMetrics(input as never, period), [input, period]);
  const pm = useMemo(() => prevPeriod ? financeMetrics(input as never, prevPeriod, m.bucketUnit) : null, [input, prevPeriod, m.bucketUnit]);

  const ar = useMemo(() => agingTotals(receivableItems), [receivableItems]);
  const ap = useMemo(() => payableTotals(purchases as never, vendorPayments as never), [purchases, vendorPayments]);
  const bal = useMemo(() => balances(ledger), [ledger]);
  const g = (c: keyof typeof bal) => bal[c] ?? 0;
  const owe = (c: keyof typeof bal) => 0 - g(c); // liabilities are credit balances; 0 - 0 stays 0 (never "-0")

  const lateItems = receivableItems.filter((i) => i.daysLate > 0);
  const closedShifts = shifts.filter((s) => s.closed_at && s.closed_at >= period.from && s.closed_at <= period.to);
  const shiftDiffs = closedShifts.filter((s) => (s.cash_variance ?? 0) + (s.mobile_variance ?? 0) !== 0);
  const shiftVariance = shiftDiffs.reduce((s, x) => s + (x.cash_variance ?? 0) + (x.mobile_variance ?? 0), 0);
  const hospitalityLow = books.retail ? 0 : rawMaterials.filter((r) => r.stock > 0 && r.stock <= r.low_threshold).length;
  const hospitalityOut = books.retail ? 0 : rawMaterials.filter((r) => r.stock <= 0).length;
  // Waiting for a Lipa Namba payment. Pay-on-delivery orders are shown under what customers owe.
  const unpaidOnline = orders.filter((o) => o.channel === "online" && o.payment_method === "lipa" && o.payment_status !== "paid" && !o.reversed && !o.is_reversal).length;

  const alerts = useMemo(() => financeAlerts({
    overdueBills: ap.overdue, overdueBillCount: ap.overdueCount,
    lateReceivables: lateItems.reduce((s, i) => s + i.amount, 0), lateReceivableCount: lateItems.length,
    lowStock: books.retail ? books.retailBook.low : hospitalityLow, outOfStock: books.retail ? books.retailBook.out : hospitalityOut,
    netProfit: m.netProfit, revenue: m.revenue, shiftVariance, shiftVarianceCount: shiftDiffs.length, unpaidOnline, format: formatTZS,
  }), [ap, lateItems, books.retail, books.retailBook.low, books.retailBook.out, hospitalityLow, hospitalityOut, m.netProfit, m.revenue, shiftVariance, shiftDiffs.length, unpaidOnline]);

  const exportCsv = () => downloadCsv(`finance-${period.key}-${new Date().toISOString().slice(0, 10)}.csv`, metricsCsv(m, `${store?.name ?? "Store"} · ${period.label}`));

  const prevLabel = prevPeriod?.label ?? "";
  const vsPrev = (now: number, key: (x: Metrics) => number) => <Delta now={now} before={pm ? key(pm) : null} label={prevLabel} />;
  const vatToPay = m.vatCollected - m.inputVat;

  const assets = [
    { name: "Cash on hand", value: g("1000") }, { name: "Bank and mobile money", value: g("1010") },
    { name: "Owed by customers", value: g("1100") }, { name: "Stock at cost", value: g("1200") }, { name: "VAT you can claim back", value: g("1300") },
  ];
  const owed = [
    { name: "Customer wallet balances", value: owe("2000") }, { name: "Supplier bills", value: owe("2100") }, { name: "VAT owed to TRA", value: owe("2200") },
  ];
  const totalAssets = assets.reduce((s, a) => s + a.value, 0), totalOwed = owed.reduce((s, a) => s + a.value, 0);
  const arColors = ["var(--ar1)", "var(--ar2)", "var(--ar3)", "var(--ar4)", "var(--ar5)"];
  const arMax = Math.max(...BUCKETS.map((b) => ar[b.key]), 1);

  const paymentRows = [
    { name: "Cash", value: m.paid.cash }, { name: "Mobile money and bank", value: m.paid.mobile },
    { name: "Customer wallet", value: m.paid.wallet }, { name: "On credit (unpaid)", value: m.paid.credit },
  ].filter((r) => r.value > 0);
  const payTotal = paymentRows.reduce((s, r) => s + r.value, 0);

  const costRows = [{ name: "Cost of goods sold", value: m.cogs }, ...m.opexParts.map((p) => ({ name: p.name, value: p.amount }))].filter((r) => r.value > 0).sort((a, b) => b.value - a.value);

  const summary: { label: string; now: number; prev: number | null; bold?: boolean; hint?: string }[] = [
    { label: "Sales (without VAT)", now: m.revenue, prev: pm?.revenue ?? null },
    { label: "Cost of goods sold", now: m.cogs, prev: pm?.cogs ?? null },
    { label: "Gross profit", now: m.grossProfit, prev: pm?.grossProfit ?? null, bold: true, hint: m.marginPct === null ? undefined : `${m.marginPct}% margin` },
    { label: "Operating costs", now: m.opex, prev: pm?.opex ?? null },
    { label: "Net profit", now: m.netProfit, prev: pm?.netProfit ?? null, bold: true },
  ];

  return (
    <div className="fin-viz space-y-5">
      <PeriodPicker value={periodKey} onChange={setPeriodKey} onExport={exportCsv} />
      <p className="-mt-2 text-xs text-[var(--ink2)]">
        {store?.name ? `${store.name} · ` : ""}{period.label}{prevPeriod ? ` · compared with ${prevPeriod.label.toLowerCase()}` : ""}. Sales are without VAT; refunds are taken off.
      </p>

      <Alerts alerts={alerts} onOpen={onOpen} inventoryTab={books.retail ? "menu" : "raw"} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile wide label="Sales" value={formatTZS(m.revenue)} hint={m.vatCollected ? `${formatTZS(m.salesIncVat)} with VAT` : undefined}>{vsPrev(m.revenue, (x) => x.revenue)}</Tile>
        <Tile label="Gross profit" value={formatTZS(m.grossProfit)} hint={m.marginPct === null ? undefined : `${m.marginPct}% margin`}>{vsPrev(m.grossProfit, (x) => x.grossProfit)}</Tile>
        <Tile label="Net profit" value={formatTZS(m.netProfit)} hint="After operating costs">{vsPrev(m.netProfit, (x) => x.netProfit)}</Tile>
        <Tile label="Money in minus out" value={formatTZS(m.cashIn - m.cashOut)} hint={`In ${compact(m.cashIn)} · Out ${compact(m.cashOut)}`}>{vsPrev(m.cashIn - m.cashOut, (x) => x.cashIn - x.cashOut)}</Tile>
        <Tile label="Orders" value={String(m.tickets)} hint={m.refunds ? `${formatTZS(m.refunds)} refunded` : undefined}>{vsPrev(m.tickets, (x) => x.tickets)}</Tile>
        <Tile label="Average order" value={formatTZS(m.avgTicket)}>{vsPrev(m.avgTicket, (x) => x.avgTicket)}</Tile>
        {(m.vatCollected !== 0 || m.inputVat !== 0) && <Tile label="VAT to pay TRA" value={formatTZS(vatToPay)} hint={`Collected ${compact(m.vatCollected)} · Claimable ${compact(m.inputVat)}`} />}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <TrendChart buckets={m.buckets} unit={m.bucketUnit} />
        <MoneyChart buckets={m.buckets} unit={m.bucketUnit} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <HourChart hourly={m.hourly} />
        <Card title="How customers paid" note="How this period's sales were settled.">
          <Ranked rows={paymentRows} of={payTotal} empty="No payments in this period." />
        </Card>
        <Card title="Where the money goes" note="Costs as a share of sales." className="lg:col-span-2 xl:col-span-1">
          <Ranked rows={costRows} of={m.revenue || undefined} color="var(--v2)" empty="No costs recorded in this period." />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Top items" note="By sales value at shelf price, refunds taken off.">
          <Ranked rows={m.topItems.map((i) => ({ name: i.name, value: i.value, sub: `${Math.round(i.qty * 100) / 100} sold` }))} empty="No items sold in this period." />
        </Card>
        <Card title="Sales by category" note="At shelf price.">
          <Ranked rows={m.categories.slice(0, 8)} of={m.categories.reduce((s, c) => s + c.value, 0)} empty="No sales in this period." />
        </Card>
      </div>

      <Card title="Profit summary" note={pm ? `${period.label} (this period) against ${prevLabel.toLowerCase()} (before).` : "All time."}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-[var(--ink2)]">
              <tr><th scope="col" className="py-2 text-left font-semibold">&nbsp;</th><th scope="col" className="py-2 text-right font-semibold">This period</th>{pm && <><th scope="col" className="py-2 pl-3 text-right font-semibold">Before</th><th scope="col" className="py-2 pl-3 text-right font-semibold">Change</th></>}</tr>
            </thead>
            <tbody className="divide-y">
              {summary.map((r) => {
                const ch = r.prev === null ? null : pctChange(r.now, r.prev);
                return (
                  <tr key={r.label} className={r.bold ? "font-bold" : ""}>
                    <th scope="row" className="py-2 pr-3 text-left font-[inherit]">{r.label}{r.hint && <span className="ml-2 text-xs font-normal text-[var(--ink2)]">{r.hint}</span>}</th>
                    <td className="whitespace-nowrap py-2 pl-3 text-right font-mono">{formatTZS(r.now)}</td>
                    {pm && <><td className="whitespace-nowrap py-2 pl-3 text-right font-mono text-[var(--ink2)]">{formatTZS(r.prev ?? 0)}</td><td className="whitespace-nowrap py-2 pl-3 text-right font-mono text-xs">{ch === null ? "–" : `${ch > 0 ? "+" : ""}${ch}%`}</td></>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="What you own and owe" note="Right now, from the books. Same figures as Books and Balance Sheet.">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink2)]">You own</div>
              <ul className="space-y-1.5 text-sm">{assets.map((a) => <li key={a.name} className="flex justify-between gap-2"><span>{a.name}</span><span className="font-mono">{formatTZS(a.value)}</span></li>)}</ul>
              <div className="mt-2 flex justify-between border-t pt-2 text-sm font-bold"><span>Total</span><span className="font-mono">{formatTZS(totalAssets)}</span></div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink2)]">You owe</div>
              <ul className="space-y-1.5 text-sm">{owed.map((a) => <li key={a.name} className="flex justify-between gap-2"><span>{a.name}</span><span className="font-mono">{formatTZS(a.value)}</span></li>)}</ul>
              <div className="mt-2 flex justify-between border-t pt-2 text-sm font-bold"><span>Total</span><span className="font-mono">{formatTZS(totalOwed)}</span></div>
            </div>
          </div>
          <div className="mt-4 flex items-baseline justify-between rounded-xl bg-muted px-4 py-3">
            <span className="text-sm font-semibold">Net position</span>
            <span className="font-mono text-lg font-bold">{formatTZS(totalAssets - totalOwed)}</span>
          </div>
          <p className="mt-2 text-xs text-[var(--ink2)]">Cash drawer {formatTZS(cash)} · bank and mobile money {formatTZS(bank)} on the Treasury screen.</p>
        </Card>

        <Card title="Owed by customers" note="By how late it is." action={<button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => onOpen("receivables")}>Open</button>}>
          {ar.total <= 0 ? <Empty text="Customers owe nothing right now." /> : (
            <ul className="space-y-2.5">
              {BUCKETS.map((b, i) => (
                <li key={b.key}>
                  <div className="flex items-baseline justify-between gap-3 text-sm"><span>{b.label}</span><span className="font-mono text-xs font-semibold">{formatTZS(ar[b.key])}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden><div className="h-full rounded-full" style={{ width: `${ar[b.key] ? Math.max(2, (ar[b.key] / arMax) * 100) : 0}%`, background: arColors[i] }} /></div>
                </li>
              ))}
              <li className="flex justify-between border-t pt-2 text-sm font-bold"><span>Total owed</span><span className="font-mono">{formatTZS(ar.total)}</span></li>
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Supplier bills" action={<button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => onOpen("payables")}>Open</button>}>
          {ap.openCount === 0 ? <Empty text="No unpaid supplier bills." /> : (
            <ul className="space-y-1.5 text-sm">
              <li className="flex justify-between"><span>Total owed ({ap.openCount} bill{ap.openCount === 1 ? "" : "s"})</span><span className="font-mono font-semibold">{formatTZS(ap.owed)}</span></li>
              <li className="flex justify-between"><span>Overdue ({ap.overdueCount})</span><span className="font-mono font-semibold" style={ap.overdue > 0 ? { color: "var(--bad)" } : undefined}>{formatTZS(ap.overdue)}</span></li>
              <li className="flex justify-between"><span>Due in the next 3 days</span><span className="font-mono font-semibold">{formatTZS(ap.dueSoon)}</span></li>
            </ul>
          )}
        </Card>
        <Card title="Shift cash checks" note={`Shifts closed in this period: ${closedShifts.length}.`}>
          {closedShifts.length === 0 ? <Empty text="No shifts closed in this period." /> : shiftDiffs.length === 0 ? <p className="text-sm">Every closed shift balanced. No cash difference.</p> : (
            <>
              <p className="mb-2 text-sm">{shiftDiffs.length} shift{shiftDiffs.length === 1 ? "" : "s"} with a difference, net <span className="font-mono font-semibold" style={shiftVariance < 0 ? { color: "var(--bad)" } : undefined}>{formatTZS(shiftVariance)}</span>.</p>
              <ul className="divide-y text-sm">
                {shiftDiffs.slice(0, 5).map((s) => (
                  <li key={s.id} className="flex justify-between gap-2 py-1.5"><span className="truncate">{s.cashier_name} · {new Date(s.closed_at!).toLocaleDateString()}</span><span className="font-mono">{formatTZS((s.cash_variance ?? 0) + (s.mobile_variance ?? 0))}</span></li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
