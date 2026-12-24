import { useMemo, useState } from "react";
import { useFinanceBooks } from "@/lib/use-finance-books";
import { FileBarChart } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { financeMetrics, metricsCsv, pctChange, presetPeriod, previousPeriod, type MetricsInput, type PeriodKey } from "@/lib/finance-metrics";
import { PeriodPicker, downloadCsv } from "@/components/period-picker";

type Dated = { id: string; date: number; amount: number };

/**
 * Profit & Loss for any period, set against the period before it. Same definitions as the books and the Dashboard
 * (sales without VAT, refunds taken off, cost of goods sold, operating costs).
 */
export function IncomeStatement({ costEntries, wasteEntries }: { costEntries: Dated[]; wasteEntries: Dated[] }) {
  const { orders, expenses, purchases, products, store } = useStore();
  const [key, setKey] = useState<PeriodKey>("month");
  const period = useMemo(() => presetPeriod(key), [key]);
  const prev = useMemo(() => previousPeriod(period), [period]);

  const { staffCosts } = useFinanceBooks();
  const input = useMemo(() => ({
    orders, costEntries, wasteEntries, ledger: [],
    expenses: [...expenses, ...staffCosts].map((e) => ({ id: e.id, date: e.date, category: e.category, amount: e.amount })),
    purchases: purchases.map((p) => ({ date: p.date, total_cost: p.total_cost, vat_line: p.vat_line })),
    products: products.map((p) => ({ id: p.id, category: p.category })),
  }) as MetricsInput, [orders, costEntries, wasteEntries, staffCosts, expenses, purchases, products]);
  const m = useMemo(() => financeMetrics(input, period), [input, period]);
  const pm = useMemo(() => prev ? financeMetrics(input, prev, "month") : null, [input, prev]);

  const change = (now: number, before?: number) => {
    if (before === undefined) return "";
    const p = pctChange(now, before);
    return p === null ? "–" : `${p > 0 ? "+" : ""}${p}%`;
  };
  type Row = { label: string; note?: string; now: number; before?: number; kind?: "total" | "grand" | "sub" };
  const rows: Row[] = [
    { label: "Sales", note: "Without VAT, refunds taken off", now: m.revenue, before: pm?.revenue },
    { label: "Less: cost of goods sold", note: "Cost of the items sold, refunds taken off", now: -m.cogs, before: pm ? -pm.cogs : undefined },
    { label: "Gross profit", now: m.grossProfit, before: pm?.grossProfit, kind: "total" },
    ...m.opexParts.map((p) => ({ label: p.name, now: -p.amount, before: pm ? -(pm.opexParts.find((x) => x.name === p.name)?.amount ?? 0) : undefined, kind: "sub" as const })),
    { label: "Less: operating costs", note: "Expenses, wastage and loyalty cashback", now: -m.opex, before: pm ? -pm.opex : undefined },
    { label: "Net profit", now: m.netProfit, before: pm?.netProfit, kind: "grand" },
  ];
  const money = (n: number) => (n < 0 ? `(${formatTZS(-n)})` : formatTZS(n === 0 ? 0 : n)); // 0, never "-0"
  const netMargin = m.revenue > 0 ? Math.round((m.netProfit / m.revenue) * 100) : null;

  return (
    <div className="space-y-4">
      <PeriodPicker value={key} onChange={setKey} onExport={() => downloadCsv(`profit-and-loss-${key}-${new Date().toISOString().slice(0, 10)}.csv`, metricsCsv(m, `${store?.name ?? "Store"} · ${period.label}`))} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border bg-surface p-5 sm:p-6">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-bold"><FileBarChart className="h-5 w-5 text-primary" /> Profit &amp; Loss Statement</h2>
          <p className="mb-4 text-xs text-muted-foreground">
            {period.label} (this period){prev ? ` against ${prev.label.toLowerCase()} (before)` : ""}. Charts for the same period are on the Dashboard.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr><th scope="col" className="py-2 text-left font-semibold">&nbsp;</th><th scope="col" className="py-2 pl-3 text-right font-semibold">This period</th>{pm && <><th scope="col" className="py-2 pl-3 text-right font-semibold">Before</th><th scope="col" className="py-2 pl-3 text-right font-semibold">Change</th></>}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className={r.kind === "grand" ? "border-t-2 border-foreground" : r.kind === "total" ? "border-t" : ""}>
                    <th scope="row" className={`py-2 pr-3 text-left ${r.kind === "sub" ? "pl-5 text-xs font-normal text-muted-foreground" : r.kind ? "font-bold" : "font-medium"} ${r.kind === "grand" ? "py-3.5 text-base font-black" : ""}`}>
                      {r.label}{r.note && <div className="hidden text-xs font-normal text-muted-foreground sm:block">{r.note}</div>}
                    </th>
                    <td className={`whitespace-nowrap py-2 pl-3 text-right font-mono ${r.kind === "sub" ? "text-xs" : ""} ${r.kind === "grand" ? "text-base font-black" : r.kind === "total" ? "font-bold" : ""}`}>{money(r.now)}</td>
                    {pm && <><td className={`whitespace-nowrap py-2 pl-3 text-right font-mono text-muted-foreground ${r.kind === "sub" ? "text-xs" : ""}`}>{money(r.before ?? 0)}</td><td className="py-2 pl-3 text-right font-mono text-xs">{change(r.now, r.before)}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3 text-center">
            <Kpi label="Gross margin" value={m.marginPct === null ? "–" : `${m.marginPct}%`} />
            <Kpi label="Net margin" value={netMargin === null ? "–" : `${netMargin}%`} bad={m.netProfit < 0} />
            <Kpi label="Costs vs sales" value={m.revenue > 0 ? `${Math.round((m.opex / m.revenue) * 100)}%` : "–"} />
          </div>
        </div>

        <div className="rounded-2xl border bg-surface p-5">
          <h3 className="mb-3 font-bold">Good to know</h3>
          <ul className="space-y-2 text-xs text-muted-foreground">
            <li>• VAT you collect belongs to TRA, so it is not counted as sales.</li>
            <li>• Buying stock moves money into stock. It is a cost only when the stock is sold.</li>
            <li>• Expenses, wastage and loyalty cashback lower profit when they happen.</li>
            <li>• Refunds and credit notes take their sale (and its cost) back off this period.</li>
          </ul>
          <div className="mt-4 space-y-1 border-t pt-3 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Orders</span><span className="font-semibold">{m.tickets}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">VAT collected</span><span className="font-semibold">{formatTZS(m.vatCollected)}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-muted p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 text-lg font-black ${bad ? "text-red-500" : "text-foreground"}`}>{value}</div>
    </div>
  );
}
