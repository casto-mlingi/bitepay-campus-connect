import { useState } from "react";
import { matchStockRows } from "@/lib/stock-file";
import { retailUnitCost } from "@/lib/retail-stock";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const REASONS = ["Stock take correction", "Theft or missing", "Damaged", "Counting or entry error", "Found stock"];

/** Count sheet for the owner or a supervisor, with a permanent log of every change. */
export function StockCount() {
  const { products, purchases, store, hasStaffRole, availablePlates, adjustStock } = useStore();
  const [q, setQ] = useState(""), [counted, setCounted] = useState<Record<string, string>>({});
  const [reason, setReason] = useState(REASONS[0]), [msg, setMsg] = useState("");
  if (!hasStaffRole("supervisor")) return null;
  const s = q.trim().toLowerCase();
  const mine = products.filter((p) => p.store_id === store?.id && !p.archived_at);
  const shown = mine.filter((p) => counted[p.id] !== undefined || (s && [p.name, p.barcode, p.sku].some((v) => v?.toLowerCase().includes(s)))).slice(0, 500);
  const changes = Object.entries(counted).filter(([id, v]) => v !== "" && Number(v) !== (availablePlates(id) ?? 0)).map(([id, v]) => ({ productId: id, counted: Number(v) }));
  const log = purchases.filter((p) => p.store_id === store?.id && p.counted !== undefined).sort((a, b) => b.date - a.date).slice(0, 50);
  const [skipped, setSkipped] = useState<string[]>([]);
  const readFile = async (file: File) => {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer());
      const result = matchStockRows(XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" }), mine);
      setCounted(Object.fromEntries([...result.found].filter(([id, n]) => n !== (availablePlates(id) ?? 0)).map(([id, n]) => [id, String(n)])));
      setSkipped(result.skipped); setReason("Counting or entry error"); setQ("");
      setMsg(`${result.found.size} items read from ${file.name}. Check the changes below, then update.`);
    } catch { setMsg("That file could not be read"); }
  };
  const bought = purchases.filter((p) => p.store_id === store?.id);
  const valueChange = changes.reduce((n, c) => { const p = mine.find((x) => x.id === c.productId); return n + (p ? (c.counted - (availablePlates(p.id) ?? 0)) * retailUnitCost(p, bought) : 0); }, 0);
  const post = () => {
    if (!window.confirm(`Change stock for ${changes.length} items? This is recorded and cannot be deleted.`)) return;
    const res = adjustStock(changes, reason);
    setMsg(res.ok ? "Stock updated" : res.reason);
    if (res.ok) setCounted({});
  };
  return (
    <div className="mt-4 border rounded-xl p-3 space-y-2">
      <h3 className="font-semibold">Stock take adjustment</h3>
      <Input placeholder="Search or scan an item, then enter what you counted" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="block text-sm">Or update quantities from a file (columns: Barcode or SKU or Name, and Quantity)<input type="file" accept=".xlsx,.xls,.csv" className="block mt-1" onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = ""; }} /></label>
      {skipped.length > 0 && <details className="text-sm text-destructive"><summary>{skipped.length} rows skipped</summary>{skipped.slice(0, 100).map((s) => <p key={s}>{s}</p>)}</details>}
      {changes.length > 0 && <p className="text-sm font-semibold">Stock value change at cost: TZS {Math.round(valueChange).toLocaleString()}</p>}
      {shown.map((p) => {
        const now = availablePlates(p.id) ?? 0, v = counted[p.id] ?? "", diff = v === "" ? 0 : Number(v) - now;
        return (
          <div key={p.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{p.name}<span className="block text-xs text-muted-foreground">System: {now}</span></span>
            <Input type="number" min={0} aria-label={`Counted ${p.name}`} placeholder="Counted" className="w-24" value={v} onChange={(e) => setCounted({ ...counted, [p.id]: e.target.value.replace(/[^\d]/g, "") })} />
            <b className={`w-14 text-right ${diff < 0 ? "text-destructive" : ""}`}>{diff > 0 ? `+${diff}` : diff || ""}</b>
          </div>
        );
      })}
      {changes.length > 0 && <div className="flex gap-2">
        <select aria-label="Reason" className="flex-1 h-10 border rounded-md bg-background px-2" value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
        <Button onClick={post}>Update {changes.length} items</Button>
      </div>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {log.length > 0 && <details className="text-sm"><summary className="font-semibold">Activity log: stock changes</summary>
        {log.map((p) => <p key={p.id} className={`py-1 border-t ${p.qty < 0 ? "text-destructive" : ""}`}>{new Date(p.date).toLocaleString()} · {p.waste_by} · {p.raw_name}: {p.counted! - p.qty} → {p.counted} ({p.qty > 0 ? "+" : ""}{p.qty}) · {p.waste_reason}{p.qty < 0 ? ` · loss at cost TZS ${(p.loss_value ?? 0).toLocaleString()}` : ""}</p>)}
      </details>}
    </div>
  );
}
