import { useState } from "react";
import { ZebraDirect } from "./zebra-direct";
import { useStore } from "@/lib/store";
import { labelHtml, labelList, labelStatus, TEMPLATES, type LabelFilter, type Template } from "@/lib/shelf-label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Job = { at: number; total: number; template: Template; copies: Record<string, number> };
const BATCH = 200;
type Filter = LabelFilter;
const printedAt = (at: number) => new Date(at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export function ShelfLabels() {
  const { products, store, assignBarcodes, markLabelled } = useStore();
  const [q, setQ] = useState(""), [filter, setFilter] = useState<Filter>("pending");
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [size, setSize] = useState(() => { try { return JSON.parse(localStorage.getItem("label-size-60x40") ?? "") as { width: number; height: number }; } catch { return { width: 60, height: 40 }; } });
  const [template, setTemplate] = useState<Template>("standard");
  const [days, setDays] = useState(0);
  const [history, setHistory] = useState<Job[]>(() => { try { return JSON.parse(localStorage.getItem(`label-jobs:${store?.id}`) ?? "[]"); } catch { return []; } });
  const mine = products.filter((p) => p.store_id === store?.id && !p.archived_at);
  // Products whose label came out during this visit stay in the list, marked as printed, until the owner leaves the screen.
  const [stay, setStay] = useState<ReadonlySet<string>>(() => new Set());
  const done = (ids: string[]) => { markLabelled(ids); setStay((prev) => new Set([...prev, ...ids])); };
  const pending = mine.filter((p) => labelStatus(p) !== "printed");
  const printed = mine.filter((p) => labelStatus(p) === "printed");
  const missing = mine.filter((p) => !p.barcode);
  const s = q.trim().toLowerCase();
  const shown = labelList(mine, filter, stay).filter((p) => !days || (p.price_log?.at(-1)?.at ?? 0) > Date.now() - days * 86_400_000).filter((p) => !s || [p.name, p.barcode, p.sku, p.category, p.id].some((v) => v?.toLowerCase().includes(s)));
  const chosen = mine.filter((p) => (copies[p.id] ?? 0) > 0);
  const ready = chosen.filter((p) => p.barcode);
  const total = ready.reduce((n, p) => n + copies[p.id], 0);
  const [start, setStart] = useState(0);
  const [focus, setFocus] = useState("");
  // Browsers stall on very large jobs, so print in batches.
  const queue = ready.flatMap((p) => Array<typeof p>(copies[p.id]).fill(p));
  const from = start < queue.length ? start : 0;
  const batch = queue.slice(from, from + BATCH);
  const grouped = () => [...new Set(batch)].map((p) => ({ name: p.name, price: p.price, barcode: p.barcode!, copies: batch.filter((x) => x === p).length }));
  const clicked = mine.find((p) => p.id === focus);
  const sample = clicked ? (clicked.barcode ? clicked : undefined) : ready[0] ?? shown.find((p) => p.barcode);
  const [singles, setSingles] = useState(1);
  const sampleHtml = sample ? labelHtml([{ name: sample.name, price: sample.price, barcode: sample.barcode!, copies: 1 }], size, store?.name ?? "", store?.receipt_logo, template) : "";
  const resize = (next: { width: number; height: number }) => { setSize(next); try { localStorage.setItem("label-size-60x40", JSON.stringify(next)); } catch { /* size is only a convenience */ } };

  const remember = (job: Job) => { const next = [job, ...history].slice(0, 20); setHistory(next); try { localStorage.setItem(`label-jobs:${store?.id}`, JSON.stringify(next)); } catch { /* history is only a convenience */ } };
  const printFrame = (html: string, done?: () => void) => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    const w = frame.contentWindow!;
    w.document.write(html); w.document.close();
    setTimeout(() => { w.focus(); w.print(); setTimeout(() => { done?.(); frame.remove(); }, 500); }, 600);
  };
  const printOne = () => {
    if (!sample) return;
    printFrame(labelHtml([{ name: sample.name, price: sample.price, barcode: sample.barcode!, copies: singles }], size, store?.name ?? "", store?.receipt_logo, template),
      () => { if (window.confirm(`Did the ${sample.name} label print correctly?`)) done([sample.id]); });
  };
  const print = () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    const w = frame.contentWindow!;
    w.document.write(labelHtml(grouped(), size, store?.name ?? "", store?.receipt_logo, template)); w.document.close();
    setTimeout(() => {
      w.focus(); w.print();
      setTimeout(() => {
        if (window.confirm(`Did labels ${from + 1} to ${from + batch.length} print correctly?`)) {
          const next = from + batch.length;
          // An item is marked only once its last copy is out.
          done([...new Set(batch)].filter((p) => queue.lastIndexOf(p) < next).map((p) => p.id));
          if (next >= queue.length) { remember({ at: Date.now(), total, template, copies: Object.fromEntries(ready.map((p) => [p.id, copies[p.id]])) }); setCopies({}); setStart(0); }
          else setStart(next);
        }
        frame.remove();
      }, 500);
    }, 600);
  };

  const pick = (k: Filter, label: string, n: number) => (
    <button type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} className={`text-left rounded-xl border p-3 ${filter === k ? "border-primary bg-primary/10" : "bg-background"}`}>
      <span className="block text-2xl font-bold tabular-nums">{n.toLocaleString()}</span><span className="text-xs text-muted-foreground">{label}</span>
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{pick("pending", "Need a new label", pending.length)}{pick("printed", "Printed labels", printed.length)}{pick("missing", "Without barcode", missing.length)}{pick("all", "All products", mine.length)}</div>
      {filter === "pending" && <p className="text-xs text-muted-foreground">Labels printed in the last 24 hours stay in this list, marked ✓. Every printed label is under "Printed labels".</p>}
      <div className="grid gap-3 lg:grid-cols-[1fr_20rem] items-start">
        <section className="bg-surface border rounded-2xl p-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            <Input className="flex-1 min-w-48" placeholder="Search name, barcode, SKU or category" value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label="Price changed" className="h-10 border rounded-md bg-background px-2 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={0}>Price changed: any time</option><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select>
            {missing.length > 0 && <Button variant="outline" onClick={() => { if (window.confirm(`Create barcodes for ${missing.length} items?`)) assignBarcodes(); }}>Generate missing barcodes</Button>}
          </div>
          <div className="max-h-[60dvh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface text-xs text-muted-foreground"><tr>
                <th className="p-2 w-8"><input type="checkbox" aria-label="Select all shown" checked={shown.length > 0 && shown.every((p) => copies[p.id] > 0)} onChange={(e) => { setStart(0); setCopies((c) => ({ ...c, ...Object.fromEntries(shown.map((p) => [p.id, e.target.checked ? c[p.id] || 1 : 0])) })); }} /></th>
                <th className="p-2 text-left">Product</th><th className="p-2 text-right">Price (TZS)</th><th className="p-2 w-24 text-right">Labels</th></tr></thead>
              <tbody>{shown.slice(0, 300).map((p) => (
                <tr key={p.id} onClick={() => setFocus(p.id)} className={`border-t ${focus === p.id ? "bg-primary/5" : labelStatus(p) === "printed" ? "bg-success/5" : ""}`}>
                  <td className="p-2"><input type="checkbox" aria-label={`Select ${p.name}`} checked={copies[p.id] > 0} onChange={(e) => { setStart(0); setCopies({ ...copies, [p.id]: e.target.checked ? 1 : 0 }); }} /></td>
                  <td className="p-2"><span className="font-medium">{p.name}</span><span className="block text-xs font-mono text-muted-foreground">{p.barcode ?? "No barcode"}{p.price_log?.length ? ` · price changed by ${p.price_log.at(-1)!.by}` : ""}</span>
                    {labelStatus(p) === "printed"
                      ? <span className="mt-0.5 inline-block rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">✓ Label printed{p.label_printed_at ? ` · ${printedAt(p.label_printed_at)}` : ""}</span>
                      : <span className="mt-0.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{labelStatus(p) === "outdated" ? "Price changed: new label needed" : "No label printed yet"}</span>}
                  </td>
                  <td className="p-2 text-right tabular-nums font-semibold">{p.price.toLocaleString()}{p.label_price != null && p.label_price !== p.price && <span className="block text-xs line-through text-muted-foreground">{p.label_price.toLocaleString()}</span>}</td>
                  <td className="p-2"><Input type="number" min={0} max={500} aria-label={`Labels for ${p.name}`} className="h-9 text-right" value={copies[p.id] || ""} onChange={(e) => { setStart(0); setCopies({ ...copies, [p.id]: Math.min(500, Math.max(0, Math.floor(Number(e.target.value)))) }); }} /></td>
                </tr>
              ))}</tbody>
            </table>
            {!shown.length && <p className="p-6 text-center text-muted-foreground">No products here.</p>}
          </div>
          {shown.length > 300 && <p className="text-xs text-muted-foreground">Showing 300 of {shown.length}. Search to narrow the list.</p>}
        </section>
        <aside className="bg-surface border rounded-2xl p-3 space-y-3 lg:sticky lg:top-20">
          <h2 className="font-bold">Label preview</h2>
          <div className="bg-white rounded-lg border p-2 grid place-items-center overflow-auto">{sample ? <iframe title="Label preview" srcDoc={sampleHtml} style={{ width: `${size.width}mm`, height: `${size.height}mm`, border: 0 }} /> : <p className="text-sm text-muted-foreground py-6">{clicked ? `${clicked.name} has no barcode yet` : "Click a product to see its label"}</p>}</div>
          {clicked && !clicked.barcode && <Button variant="outline" className="w-full" onClick={() => assignBarcodes([clicked.id])}>Create barcode for this product</Button>}
          {sample && <div className="flex gap-2">
            <Input type="number" min={1} max={200} aria-label="Copies of this label" className="w-20" value={singles} onChange={(e) => setSingles(Math.min(200, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} />
            <Button className="flex-1" onClick={printOne}>Print this label</Button>
          </div>}
          <label className="block text-xs">Template<select className="block h-10 w-full border rounded-md bg-background px-2 text-sm" value={template} onChange={(e) => setTemplate(e.target.value as Template)}>{Object.entries(TEMPLATES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <p className="text-xs text-muted-foreground">Printing uses the paper size set in the printer driver: make it the label's width and height, without the gap. These two boxes only shape the preview.</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label>Width (mm)<Input type="number" value={size.width} onChange={(e) => resize({ ...size, width: Number(e.target.value) })} /></label>
            <label>Height (mm)<Input type="number" value={size.height} onChange={(e) => resize({ ...size, height: Number(e.target.value) })} /></label>
          </div>
          <p className="text-sm">{ready.length} products · <b>{total.toLocaleString()} labels</b></p>
          {chosen.length > ready.length && <p className="text-sm text-destructive">{chosen.length - ready.length} selected have no barcode and will be skipped.</p>}
          <Button className="w-full h-12" disabled={!batch.length || size.width < 20 || size.height < 15} onClick={print}>{total === 0 ? "Tick products to print" : total > BATCH ? `Print ${from + 1}–${from + batch.length} of ${total.toLocaleString()}` : `Print selected (${total} labels)`}</Button>
          <Button variant="ghost" className="w-full" onClick={() => { setCopies({}); setStart(0); }}>Clear selection</Button>
          <ZebraDirect one={sample && { shop: store?.name ?? "", name: sample.name, price: sample.price, barcode: sample.barcode!, copies: singles }}
            selected={ready.map((p) => ({ id: p.id, shop: store?.name ?? "", name: p.name, price: p.price, barcode: p.barcode!, copies: copies[p.id] }))} onPrinted={done} />
        </aside>
      </div>
      {history.length > 0 && <details className="text-sm"><summary className="font-semibold">Print history on this computer</summary>
        {history.map((j) => <div key={j.at} className="flex items-center justify-between py-1"><span>{new Date(j.at).toLocaleString()} · {j.total} labels</span><Button size="sm" variant="outline" onClick={() => { setCopies(j.copies); setTemplate(j.template); }}>Select again</Button></div>)}
      </details>}
    </div>
  );
}
