import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileSpreadsheet, CalendarClock, CircleAlert } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { vatReport, monthKey, TAX_CODES, vatActive, taxMode } from "@/lib/vat";
import { TaxPaymentNote } from "@/components/tax-payment-note";
import { Paged } from "@/components/paged";
import { Button } from "@/components/ui/button";

const fmtMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** Monthly VAT: output on sales, input from supplier invoices (GRN), what to pay TRA by the 20th. */
export function VatReportPanel() {
  const { store, orders, purchases, products } = useStore();
  const [month, setMonth] = useState(() => monthKey(Date.now()));
  const registered = vatActive(store);
  const r = useMemo(() => vatReport({ month, vatRegistered: registered, orders, purchases, products }), [month, registered, orders, purchases, products]);
  const label = (code: string) => TAX_CODES.find((c) => c.code === code)?.label ?? code;

  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const summary = [
      ["Store", store?.name ?? ""], ["TIN", store?.tin_number ?? ""], ["VRN", store?.vrn_number ?? ""], ["Month", month], ["Return and payment due", r.dueDate], [],
      ["Tax code", "Sales incl. VAT", "Sales excl. VAT", "VAT"], ...r.byCode.map((l) => [`${l.code} · ${label(l.code)}`, l.gross, l.net, l.vat]), [],
      ["Output VAT (sales)", r.outputVat], ["Input VAT (supplier invoices)", r.inputVat], [r.payable >= 0 ? "VAT to pay TRA" : "VAT credit to carry forward", Math.abs(r.payable)],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "VAT summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Date", "Sales incl. VAT", "VAT"], ...r.days.map((d) => [d.day, d.gross, d.vat])]), "By day");
    XLSX.writeFile(wb, `vat-${month}.xlsx`);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">VAT report</h2>
          <p className="text-sm text-muted-foreground">{fmtMonth(month)} · {r.receipts.toLocaleString()} sales</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="month" aria-label="Month" value={month} max={monthKey(Date.now())} onChange={(e) => e.target.value && setMonth(e.target.value)} className="h-11 rounded-lg border bg-background px-3 text-sm" />
          <Button variant="outline" className="h-11" onClick={() => void exportExcel()}><FileSpreadsheet className="w-4 h-4 mr-2" />Excel</Button>
        </div>
      </div>

      {!registered && !r.registered && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 p-3 text-sm">
          <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <span>VAT is not charged in this store (no VRN, or VAT switched off). If the business is VAT registered, set it up in <Link to="/settings" hash="tax" className="underline font-semibold">Settings → Tax (VAT)</Link>.</span>
        </p>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Stat title="Sales incl. VAT" value={formatTZS(r.sales)} />
        <Stat title="Output VAT (sales)" value={formatTZS(r.outputVat)} />
        <Stat title="Input VAT (supplier invoices)" value={formatTZS(r.inputVat)} />
        <Stat title={r.payable >= 0 ? "VAT to pay TRA" : "VAT credit to carry forward"} value={formatTZS(Math.abs(r.payable))} strong />
      </div>

      {r.registered && (
        <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
          <CalendarClock className="w-4 h-4 mt-0.5 shrink-0" />
          <span>File the VAT return for {fmtMonth(month)} and pay by <b>{fmtDay(r.dueDate)}</b> (the 20th of the next month; moved to the next working day if it is a weekend or public holiday).</span>
        </p>
      )}

      <ul className="sm:hidden rounded-xl border bg-card divide-y text-sm">
        {r.byCode.length === 0 && <li className="p-4 text-center text-muted-foreground">No sales in this month.</li>}
        {r.byCode.map((l) => (
          <li key={l.code} className="p-3 grid gap-1">
            <div className="flex justify-between gap-2 font-semibold"><span>{l.code} · {label(l.code)}</span><span>{formatTZS(l.vat)}</span></div>
            <div className="flex justify-between gap-2 text-xs text-muted-foreground"><span>Sales incl. VAT {formatTZS(l.gross)}</span><span>excl. {formatTZS(l.net)}</span></div>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block rounded-xl border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left border-b bg-muted/50"><th className="p-3">Tax code</th><th className="p-3 text-right">Sales incl. VAT</th><th className="p-3 text-right">Sales excl. VAT</th><th className="p-3 text-right">VAT</th></tr></thead>
          <tbody>
            {r.byCode.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">No sales in this month.</td></tr>}
            {r.byCode.map((l) => <tr key={l.code} className="border-b last:border-0"><td className="p-3">{l.code} · {label(l.code)}</td><td className="p-3 text-right">{formatTZS(l.gross)}</td><td className="p-3 text-right">{formatTZS(l.net)}</td><td className="p-3 text-right font-semibold">{formatTZS(l.vat)}</td></tr>)}
          </tbody>
        </table>
      </div>

      {r.days.length > 0 && (
        <div className="rounded-xl border bg-card p-3">
          <h3 className="font-semibold mb-2">By day</h3>
          <Paged items={[...r.days].reverse()} size={10}>{(shown) => (
            <ul className="divide-y text-sm">{shown.map((d) => <li key={d.day} className="py-2 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3"><span className="truncate">{fmtDay(d.day)}</span><span className="text-right">{formatTZS(d.gross)}</span><span className="text-right font-semibold w-24">{formatTZS(d.vat)}</span></li>)}</ul>
          )}</Paged>
        </div>
      )}

      <CategoryTaxCodes />

      <p className="text-xs text-muted-foreground">Each sale keeps the VAT charged at the time ({taxMode(store) === "exclusive" ? "currently added at the till" : taxMode(store) === "inclusive" ? "currently included in prices" : "currently off"}); older sales count VAT inside the price. Item tax codes are set in Inventory (default A, 18%); delivery fees and service charges are standard-rated. Input VAT comes from supplier invoices received with a GRN while the store had a VRN. Compare with your EFD/VFD Z reports before filing.</p>
      <TaxPaymentNote />
    </section>
  );
}

function Stat({ title, value, strong }: { title: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 min-w-0 ${strong ? "bg-primary text-primary-foreground border-primary" : "bg-card"}`}>
      <div className={`text-xs ${strong ? "opacity-90" : "text-muted-foreground"}`}>{title}</div>
      <div className="mt-1 text-lg sm:text-xl font-bold break-words">{value}</div>
    </div>
  );
}

/** Many shop items share a tax treatment by category (e.g. unprocessed food exempt), so set them in one step. */
function CategoryTaxCodes() {
  const { products, can, setCategoryTaxCode } = useStore();
  const [msg, setMsg] = useState("");
  const rows = useMemo(() => {
    const m = new Map<string, { total: number; codes: Map<string, number> }>();
    for (const p of products) {
      if (p.archived_at) continue;
      const c = p.category || "Other";
      const e = m.get(c) ?? { total: 0, codes: new Map() };
      e.total++;
      e.codes.set(p.tax_code ?? "A", (e.codes.get(p.tax_code ?? "A") ?? 0) + 1);
      m.set(c, e);
    }
    return [...m].sort((a, b) => b[1].total - a[1].total).map(([category, e]) => ({ category, total: e.total, codes: e.codes }));
  }, [products]);
  if (!can("inventory.edit") || rows.length === 0) return null;
  return (
    <div className="rounded-xl border bg-card p-3">
      <h3 className="font-semibold">Item tax codes by category</h3>
      <p className="text-xs text-muted-foreground">Choose a code to apply it to every item in the category. Single items can still be changed in Inventory.</p>
      {msg && <p className="mt-2 text-sm text-emerald-700">{msg}</p>}
      <Paged items={rows} size={10}>{(shown) => (
        <ul className="mt-2 divide-y text-sm">
          {shown.map((r) => {
            const single = r.codes.size === 1 ? [...r.codes.keys()][0] : "";
            return (
              <li key={r.category} className="py-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <span className="min-w-0"><span className="block font-medium truncate">{r.category}</span><span className="text-xs text-muted-foreground">{r.total.toLocaleString()} item{r.total === 1 ? "" : "s"} · {[...r.codes].map(([c, n]) => `${c}: ${n.toLocaleString()}`).join(", ")}</span></span>
                <select aria-label={`Tax code for ${r.category}`} value={single} onChange={(e) => { if (!e.target.value) return; const n = setCategoryTaxCode(r.category, e.target.value as never); setMsg(`${r.category}: ${n.toLocaleString()} item${n === 1 ? "" : "s"} set to ${e.target.value}`); }} className="h-10 rounded-lg border bg-background px-2 text-sm max-w-[11rem]">
                  {!single && <option value="">Mixed…</option>}
                  {TAX_CODES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
      )}</Paged>
    </div>
  );
}
