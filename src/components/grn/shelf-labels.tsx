import { useState } from "react";
import { useStore } from "@/lib/store";
import { labelHtml } from "@/lib/shelf-label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Filter = "pending" | "missing" | "all";

export function ShelfLabels() {
  const { products, store, assignBarcodes, markLabelled } = useStore();
  const [q, setQ] = useState(""), [filter, setFilter] = useState<Filter>("pending");
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [size, setSize] = useState(() => { try { return JSON.parse(localStorage.getItem("label-size") ?? "") as { width: number; height: number }; } catch { return { width: 60, height: 40 }; } });
  const mine = products.filter((p) => p.store_id === store?.id && !p.archived_at);
  const pending = mine.filter((p) => p.label_price !== p.price);
  const missing = mine.filter((p) => !p.barcode);
  const s = q.trim().toLowerCase();
  const shown = (filter === "all" ? mine : filter === "missing" ? missing : pending).filter((p) => !s || [p.name, p.barcode, p.sku, p.category, p.id].some((v) => v?.toLowerCase().includes(s)));
  const chosen = mine.filter((p) => (copies[p.id] ?? 0) > 0);
  const ready = chosen.filter((p) => p.barcode);
  const total = ready.reduce((n, p) => n + copies[p.id], 0);
  const resize = (next: { width: number; height: number }) => { setSize(next); try { localStorage.setItem("label-size", JSON.stringify(next)); } catch { /* size is only a convenience */ } };

  const print = (preview: boolean) => {
    const html = labelHtml(ready.map((p) => ({ name: p.name, price: p.price, barcode: p.barcode!, copies: preview ? 1 : copies[p.id] })), size, store?.name ?? "", store?.receipt_logo);
    if (preview) { const w = window.open("", "_blank"); w?.document.write(html); w?.document.close(); return; }
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    const w = frame.contentWindow!;
    w.document.write(html); w.document.close();
    setTimeout(() => {
      w.print();
      setTimeout(() => { if (window.confirm(`Did all ${total} labels print correctly?`)) { markLabelled(ready.map((p) => p.id)); setCopies({}); } frame.remove(); }, 500);
    }, 300);
  };

  return (
    <div className="bg-surface border rounded-2xl p-4 space-y-3">
      <h2 className="font-bold text-lg">Shelf labels</h2>
      <div className="flex flex-wrap gap-2">
        {([["pending", `Need label (${pending.length})`], ["missing", `No barcode (${missing.length})`], ["all", `All (${mine.length})`]] as const).map(([k, t]) => <Button key={k} variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{t}</Button>)}
        {missing.length > 0 && <Button variant="outline" onClick={() => { if (window.confirm(`Create barcodes for ${missing.length} items?\n\n${missing.slice(0, 15).map((p) => p.name).join("\n")}${missing.length > 15 ? "\n…" : ""}`)) assignBarcodes(); }}>Generate missing barcodes</Button>}
      </div>
      <Input placeholder="Search name, barcode, SKU or category" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <Button variant="outline" onClick={() => setCopies((c) => ({ ...c, ...Object.fromEntries(shown.map((p) => [p.id, c[p.id] || 1])) }))}>Select all shown</Button>
        <Button variant="outline" onClick={() => setCopies({})}>Clear</Button>
        <label>Width mm<Input type="number" className="w-20" value={size.width} onChange={(e) => resize({ ...size, width: Number(e.target.value) })} /></label>
        <label>Height mm<Input type="number" className="w-20" value={size.height} onChange={(e) => resize({ ...size, height: Number(e.target.value) })} /></label>
        <Button variant="outline" disabled={!ready.length} onClick={() => print(true)}>Preview</Button>
        <Button disabled={!total || size.width < 20 || size.height < 15} onClick={() => print(false)}>Print {total} labels</Button>
      </div>
      {chosen.length > ready.length && <p className="text-sm text-destructive">{chosen.length - ready.length} selected items have no barcode and will be skipped.</p>}
      <ul className="divide-y max-h-[50dvh] overflow-y-auto">
        {shown.slice(0, 300).map((p) => (
          <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
            <span className="flex-1">{p.name}<span className="block text-xs text-muted-foreground">{p.barcode ?? "No barcode"} · TZS {p.price.toLocaleString()}{p.label_price != null && p.label_price !== p.price ? ` (label shows ${p.label_price.toLocaleString()})` : ""}</span></span>
            <Input type="number" min={0} max={500} aria-label={`Labels for ${p.name}`} className="w-20" value={copies[p.id] || ""} onChange={(e) => setCopies({ ...copies, [p.id]: Math.min(500, Math.max(0, Math.floor(Number(e.target.value)))) })} />
          </li>
        ))}
      </ul>
    </div>
  );
}
