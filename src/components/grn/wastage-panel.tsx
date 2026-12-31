import { useMemo, useState } from "react";
import { Plus, Printer, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { retailUnitCostMap } from "@/lib/retail-stock";
import { wasteGroups, wasteSummary, type WasteGroup } from "@/lib/wastage";
import { wasteCsv, wasteReportDocument } from "@/lib/wastage-print";
import { printHtml } from "@/lib/print-frame";
import { downloadCsv } from "@/components/period-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const REASONS = ["Expired", "Damaged", "Spoiled", "Missing"];
const PERIODS = [["today", "Today"], ["week", "Last 7 days"], ["month", "This month"], ["all", "All"]] as const;
type Period = (typeof PERIODS)[number][0];
const KINDS = [["all", "Wastage and stock take"], ["wastage", "Wastage only"], ["stocktake", "Stock take only"]] as const;
type Kind = (typeof KINDS)[number][0];
const tzs = (n: number) => `TZS ${Math.round(n).toLocaleString()}`;
const startOf = (p: Period): number => {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (p === "today") return d.getTime();
  if (p === "week") return d.getTime() - 6 * 86_400_000;
  if (p === "month") { d.setDate(1); return d.getTime(); }
  return 0;
};

type Staged = { productId: string; name: string; qty: number; reason: string };

/**
 * Wastage is written as numbered sheets (several items together), like a stock-adjustment sheet:
 * add the items, see the total cost, record, then print the sheet. Stock-take corrections made by a supervisor
 * or the owner are listed and printed in the same report (stock lost or found), by period.
 */
export function WastagePanel() {
  const { products, purchases, store, can, wasteStockBatch, availablePlates } = useStore();
  const [q, setQ] = useState(""), [picked, setPicked] = useState(""), [qty, setQty] = useState(""), [reason, setReason] = useState(REASONS[0]);
  const [staged, setStaged] = useState<Staged[]>([]), [msg, setMsg] = useState(""), [last, setLast] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("today"), [kind, setKind] = useState<Kind>("all");
  const storeId = store?.id ?? "";
  const mine = useMemo(() => products.filter((p) => p.store_id === storeId && !p.archived_at), [products, storeId]);
  const bought = useMemo(() => purchases.filter((p) => p.store_id === storeId), [purchases, storeId]);
  const unit = useMemo(() => retailUnitCostMap(mine, bought), [mine, bought]);
  const groups = useMemo(() => (storeId ? wasteGroups(purchases, storeId, products.filter((p) => p.store_id === storeId), { stockTake: true }) : []), [purchases, products, storeId]);
  if (!can("grn.receive")) return null;

  const term = q.trim().toLowerCase();
  const matches = term && !picked ? mine.filter((p) => [p.name, p.barcode, p.sku].some((v) => v?.toLowerCase().includes(term))).slice(0, 8) : [];
  const item = mine.find((p) => p.id === picked);
  const stagedOf = (id: string) => staged.filter((s) => s.productId === id).reduce((n, s) => n + s.qty, 0);
  const left = item ? (availablePlates(item.id) ?? 0) - stagedOf(item.id) : 0;
  const lineCost = (s: Staged) => Math.round(s.qty * (unit.get(s.productId) ?? 0));
  const lineRetail = (s: Staged) => Math.round(s.qty * (mine.find((p) => p.id === s.productId)?.price ?? 0));
  const stagedCost = staged.reduce((n, s) => n + lineCost(s), 0), stagedRetail = staged.reduce((n, s) => n + lineRetail(s), 0);
  const choose = (id: string) => { setPicked(id); setQ(mine.find((p) => p.id === id)?.name ?? ""); setMsg(""); };
  const scan = () => {
    const exact = mine.filter((p) => [p.barcode, p.sku].some((v) => v && v.toLowerCase() === term));
    if (exact.length === 1) choose(exact[0].id); else if (matches.length === 1) choose(matches[0].id);
  };
  const add = () => {
    const n = Number(qty);
    if (!item || !(n > 0)) return;
    if (n > left) { setMsg(`Only ${left} left in stock for ${item.name}`); return; }
    setStaged((s) => [...s, { productId: item.id, name: item.name, qty: n, reason }]);
    setPicked(""); setQ(""); setQty(""); setMsg(""); setLast(null);
  };
  const record = () => {
    const res = wasteStockBatch(staged.map(({ productId, qty: n, reason: r }) => ({ productId, qty: n, reason: r })));
    if (!res.ok) { setMsg(res.reason); return; }
    setLast(res.value.id); setStaged([]);
    setMsg(`Wastage sheet recorded, total cost ${tzs(stagedCost)}`);
  };
  const print = (list: WasteGroup[], label?: string) => { if (!printHtml(wasteReportDocument(list, { storeName: store?.name, period: label }))) setMsg("Printing is not available here"); };

  const since = startOf(period);
  const shown = groups.filter((g) => g.at >= since && (kind === "all" || g.kind === kind));
  const sum = wasteSummary(shown);
  const periodLabel = PERIODS.find(([k]) => k === period)?.[1] ?? "";
  const justSaved = last ? groups.find((g) => g.id === last) : undefined;

  return (
    <div className="mt-4 border rounded-xl p-3 space-y-3">
      <h3 className="font-semibold">Wastage and expired items</h3>

      <div className="space-y-2">
        <div className="relative">
          <Input aria-label="Search item" placeholder="Search or scan an item" className="h-11" value={q} onChange={(e) => { setQ(e.target.value); setPicked(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); scan(); } }} />
          {matches.length > 0 && (
            <div className="absolute z-10 mt-1 w-full rounded-md border bg-background shadow">
              {matches.map((p) => <button key={p.id} type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => choose(p.id)}><span>{p.name}{p.barcode && <span className="ml-2 font-mono text-xs text-muted-foreground">{p.barcode}</span>}</span><span className="text-xs text-muted-foreground">in stock {availablePlates(p.id)}</span></button>)}
            </div>
          )}
        </div>
        {item && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">In stock {left}</span>
            <Input aria-label="Quantity" type="number" min={1} max={left} placeholder="Qty" className="h-11 w-24" value={qty} onChange={(e) => setQty(e.target.value)} />
            <select aria-label="Reason" className="h-11 border rounded-md bg-background px-2" value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
            <Button className="h-11" variant="outline" onClick={add} disabled={!(Number(qty) > 0)}><Plus className="w-4 h-4 mr-1" />Add to sheet</Button>
          </div>
        )}
      </div>

      {staged.length > 0 && (
        <div className="rounded-lg border bg-muted/30 p-2 text-sm space-y-1" aria-label="Wastage sheet">
          {staged.map((s, i) => (
            <div key={`${s.productId}-${i}`} className="flex items-center gap-2">
              <span className="flex-1">{s.name}<span className="block text-xs text-muted-foreground">{s.qty} pcs · {s.reason}</span></span>
              <span className="tabular-nums">{tzs(lineCost(s))}</span>
              <button type="button" aria-label={`Remove ${s.name}`} className="rounded p-1 hover:bg-muted" onClick={() => setStaged((l) => l.filter((_, j) => j !== i))}><X className="w-4 h-4" /></button>
            </div>
          ))}
          <div className="flex items-center justify-between border-t pt-1 font-semibold"><span>Total wastage cost</span><span className="tabular-nums">{tzs(stagedCost)}</span></div>
          <div className="flex items-center justify-between text-xs text-muted-foreground"><span>Selling value</span><span className="tabular-nums">{tzs(stagedRetail)}</span></div>
          <div className="flex gap-2 pt-1">
            <Button className="h-11" onClick={record}>Record wastage ({staged.length} {staged.length === 1 ? "item" : "items"})</Button>
            <Button className="h-11" variant="outline" onClick={() => setStaged([])}>Clear</Button>
          </div>
        </div>
      )}

      {msg && <p role="status" className="text-sm">{msg}</p>}
      {justSaved && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-950"><span>Sheet <b>{justSaved.label}</b>: {justSaved.lines.length} {justSaved.lines.length === 1 ? "item" : "items"}, cost <b>{tzs(justSaved.cost)}</b></span><Button size="sm" onClick={() => print([justSaved])}><Printer className="w-4 h-4 mr-1" />Print this sheet</Button></div>}

      <div className="space-y-2 border-t pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm">Wastage and stock-take sheets</h4>
          <span className="flex gap-2">
            <select aria-label="Sheet type" className="h-9 border rounded-md bg-background px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select aria-label="Period" className="h-9 border rounded-md bg-background px-2 text-sm" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>{PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </span>
        </div>
        {shown.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded for this period.</p> : (
          <>
            <div className="space-y-1 rounded-lg bg-muted/40 p-2 text-sm" aria-label="Report totals">
              {sum.wastage.sheets > 0 && <p className="flex justify-between gap-2"><span>Total wastage cost, {periodLabel.toLowerCase()} <span className="text-muted-foreground">({sum.wastage.sheets} {sum.wastage.sheets === 1 ? "sheet" : "sheets"})</span></span><b className="tabular-nums">{tzs(sum.wastage.cost)}</b></p>}
              {sum.stocktake.sheets > 0 && <p className="flex justify-between gap-2"><span>Stock take {sum.stocktake.cost >= 0 ? "loss" : "gain"} <span className="text-muted-foreground">({sum.stocktake.sheets} {sum.stocktake.sheets === 1 ? "sheet" : "sheets"})</span></span><b className={`tabular-nums ${sum.stocktake.cost < 0 ? "text-emerald-700" : ""}`}>{tzs(Math.abs(sum.stocktake.cost))}</b></p>}
              {sum.wastage.sheets > 0 && sum.stocktake.sheets > 0 && <p className="flex justify-between gap-2 border-t pt-1 font-semibold"><span>{sum.loss >= 0 ? "Total loss" : "Net gain"}</span><span className="tabular-nums">{tzs(Math.abs(sum.loss))}</span></p>}
              <p className="text-xs text-muted-foreground">Selling value {tzs(Math.abs(sum.lossRetail))}</p>
              <span className="flex gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => print(shown, periodLabel)}><Printer className="w-4 h-4 mr-1" />Print all</Button>
                <Button size="sm" variant="outline" onClick={() => downloadCsv(`wastage-${kind}-${period}.csv`, wasteCsv(shown))}>CSV</Button>
              </span>
            </div>
            {shown.slice(0, 50).map((g) => (
              <details key={g.id} className="rounded-lg border p-2 text-sm">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span><b>{g.label}</b>{g.kind === "stocktake" && <span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-900">Stock take</span>} · {new Date(g.at).toLocaleString()} · {g.by}</span>
                  <span className="tabular-nums">{g.lines.length} {g.lines.length === 1 ? "item" : "items"} · <b className={g.cost < 0 ? "text-emerald-700" : ""}>{g.cost < 0 ? "+" : ""}{tzs(Math.abs(g.cost))}</b></span>
                </summary>
                <div className="mt-2 space-y-1">
                  {g.lines.map((l) => <p key={l.id} className="flex justify-between gap-2 text-muted-foreground"><span>{l.name} · {l.counted !== undefined ? `${l.system} → ${l.counted} (${l.pieces > 0 ? "-" : "+"}${Math.abs(l.pieces)})` : `${l.pieces} pcs`} · {l.reason}</span><span className="tabular-nums">{l.cost < 0 ? "+" : ""}{tzs(Math.abs(l.cost))}</span></p>)}
                  <Button size="sm" variant="outline" onClick={() => print([g])}><Printer className="w-4 h-4 mr-1" />Print sheet</Button>
                </div>
              </details>
            ))}
            {shown.length > 50 && <p className="text-xs text-muted-foreground">Showing the newest 50 sheets. Print all or CSV include every sheet in this period.</p>}
          </>
        )}
      </div>
    </div>
  );
}
