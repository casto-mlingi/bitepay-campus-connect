import { useState } from "react";
import { useStore, type Product } from "@/lib/store";
import { retailUnitCost } from "@/lib/retail-stock";
import { isRetail } from "@/lib/business-rules";
import { productTotals, judge, DEFAULT_POLICY } from "@/lib/margin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAY = 86_400_000;
const VIEWS = ["Needs action", "Loss", "Critical", "Below target", "Approved", "High sales, low margin", "Low sales, high margin", "Margin fell", "All"] as const;

export function MarginReport() {
  const { orders, products, purchases, store, hasStaffRole, can, updateStore, updateProduct, currentUser } = useStore();
  const [days, setDays] = useState(30), [view, setView] = useState<(typeof VIEWS)[number]>("Needs action"), [cat, setCat] = useState("");
  if (!hasStaffRole("supervisor") || !store || !isRetail(store.business_type)) return null;
  const policy = store.margin_policy ?? DEFAULT_POLICY;
  const mine = products.filter((p) => p.store_id === store.id);
  const bought = purchases.filter((p) => p.store_id === store.id);
  const byId = new Map(mine.map((p) => [p.id, p]));
  const costs = new Map(mine.map((p) => [p.id, retailUnitCost(p, bought)]));
  const sales = orders.filter((o) => o.store_id === store.id);
  const now = Date.now() + 1;
  const current = productTotals(sales, now - days * DAY, now, (id) => costs.get(id) ?? 0);
  const before = productTotals(sales, now - 2 * days * DAY, now - days * DAY, (id) => costs.get(id) ?? 0);
  const rows = [...current.values()].filter((t) => t.qty > 0 || t.cost !== 0).map((t) => {
    const p = byId.get(t.id);
    const j = judge(t.revenue, t.cost, p?.category ?? "", policy, p?.margin_exception);
    const old = before.get(t.id);
    const change = old && old.revenue > 0 ? j.margin - ((old.revenue - old.cost) / old.revenue) * 100 : 0;
    return { ...t, ...j, p, change, code: p?.barcode ?? p?.sku ?? "", category: p?.category ?? "" };
  });
  const median = [...rows].map((r) => r.qty).sort((a, b) => a - b)[Math.floor(rows.length / 2)] ?? 0;
  const bad = (s: string) => s === "Loss" || s === "Critical" || s === "Below target";
  const matches: Record<(typeof VIEWS)[number], (r: (typeof rows)[number]) => boolean> = {
    "Needs action": (r) => bad(r.status), Loss: (r) => r.status === "Loss", Critical: (r) => r.status === "Critical",
    "Below target": (r) => r.status === "Below target", Approved: (r) => !!r.p?.margin_exception,
    "High sales, low margin": (r) => r.qty > median && r.margin < policy.target,
    "Low sales, high margin": (r) => r.qty <= median && r.margin >= policy.watch,
    "Margin fell": (r) => r.change <= -5, All: () => true,
  };
  const shown = rows.filter(matches[view]).filter((r) => !cat || r.category === cat).sort((a, b) => b.revenue - a.revenue);
  const categories = [...new Set(mine.map((p) => p.category))].sort();
  const sheet = (list: typeof rows) => list.map((r) => ({
    Product: r.name, Code: r.code, Category: r.category, Quantity: r.qty, "Selling price": r.p?.price ?? "",
    "Unit cost": r.qty ? Math.round(r.cost / r.qty) : "", Revenue: Math.round(r.revenue), "Cost of goods": Math.round(r.cost), "Gross profit": Math.round(r.profit),
    "Margin %": Number(r.margin.toFixed(1)), "Expected %": r.expected, Difference: Number((r.margin - r.expected).toFixed(1)), Status: r.status,
    "Change vs previous %": Number(r.change.toFixed(1)), "Approved by": r.p?.margin_exception?.by ?? "", Reason: r.p?.margin_exception?.reason ?? "", "Review date": r.p?.margin_exception?.review ?? "",
  }));
  const byCategory = categories.map((c) => {
    const list = rows.filter((r) => r.category === c), revenue = list.reduce((n, r) => n + r.revenue, 0), profit = list.reduce((n, r) => n + r.profit, 0);
    return { Category: c, Revenue: Math.round(revenue), "Gross profit": Math.round(profit), "Margin %": revenue ? Number(((profit / revenue) * 100).toFixed(1)) : 0 };
  }).filter((c) => c.Revenue);
  const excel = async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const add = (name: string, data: object[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), name);
    add("Summary", VIEWS.map((v) => ({ Report: v, Products: rows.filter(matches[v]).length, "Gross profit": Math.round(rows.filter(matches[v]).reduce((n, r) => n + r.profit, 0)) })));
    for (const v of VIEWS) add(v.replace(",", "").slice(0, 31), sheet(rows.filter(matches[v])));
    add("Categories", byCategory);
    XLSX.writeFile(wb, `margins-${days}-days-${new Date().toLocaleDateString("en-CA")}.xlsx`);
  };
  const approve = (p: Product) => {
    const min = Number(window.prompt(`Lowest margin % you allow for ${p.name}?`, "5"));
    if (!Number.isFinite(min) || min < 0 || min >= 100) return;
    const reason = window.prompt("Why is a low margin approved?")?.trim();
    if (!reason) return;
    const review = window.prompt("Review date (YYYY-MM-DD)", new Date(Date.now() + 90 * DAY).toLocaleDateString("en-CA"));
    if (!review || !/^\d{4}-\d{2}-\d{2}$/.test(review)) return;
    updateProduct(p.id, { margin_exception: { min, reason, review, by: currentUser?.full_name ?? "", at: Date.now() } });
  };
  const num = (v: string) => Math.max(0, Math.min(99, Number(v) || 0));
  const select = "h-10 border rounded-md bg-background px-2 text-sm";
  return (
    <section className="mt-6 bg-surface border rounded-2xl p-4 space-y-3">
      <h2 className="font-bold text-lg">Product margins</h2>
      <div className="flex flex-wrap gap-2 items-end">
        <select aria-label="Period" className={select} value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 365 days</option></select>
        <select aria-label="Report" className={select} value={view} onChange={(e) => setView(e.target.value as (typeof VIEWS)[number])}>{VIEWS.map((v) => <option key={v} value={v}>{v} ({rows.filter(matches[v]).length})</option>)}</select>
        <select aria-label="Category" className={select} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        <Button variant="outline" onClick={() => void excel()}>Excel</Button>
      </div>
      {can("settings.manage") && <details className="text-sm"><summary>Margin rules</summary>
        <div className="flex flex-wrap gap-2 pt-2">
          {(["critical", "target", "watch"] as const).map((k) => <label key={k} className="capitalize">{k} below %<Input type="number" className="w-24" value={policy[k]} onChange={(e) => updateStore({ margin_policy: { ...policy, [k]: num(e.target.value) } })} /></label>)}
          {cat && <label>Target for {cat} %<Input type="number" className="w-24" value={policy.categories[cat] ?? ""} onChange={(e) => { const next = { ...policy.categories }; if (e.target.value === "") delete next[cat]; else next[cat] = num(e.target.value); updateStore({ margin_policy: { ...policy, categories: next } }); }} /></label>}
        </div>
        <p className="text-xs text-muted-foreground">Choose a category above to give it its own target.</p>
      </details>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground"><tr>{["Product", "Qty", "Revenue", "Cost", "Profit", "Margin / expected", "Status", ""].map((h) => <th key={h} className="p-2 text-left">{h}</th>)}</tr></thead>
          <tbody>{shown.slice(0, 200).map((r) => (
            <tr key={r.id} className="border-t">
              <td className="p-2"><details><summary>{r.name}</summary>{sales.filter((o) => o.created_at >= now - days * DAY && o.items.some((i) => i.product_id === r.id)).slice(0, 20).map((o) => <div key={o.id} className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString()} · {o.receipt_no} · {o.items.filter((i) => i.product_id === r.id).reduce((n, i) => n + i.qty, 0)} pcs</div>)}</details></td>
              <td className="p-2">{r.qty}</td><td className="p-2">{Math.round(r.revenue).toLocaleString()}</td><td className="p-2">{Math.round(r.cost).toLocaleString()}</td><td className="p-2 font-semibold">{Math.round(r.profit).toLocaleString()}</td>
              <td className="p-2">{r.margin.toFixed(1)}% / {r.expected}%</td>
              <td className={`p-2 ${bad(r.status) ? "text-destructive font-semibold" : ""}`}>{r.status}{r.expired ? " (approval expired)" : ""}</td>
              <td className="p-2">{r.p && can("inventory.edit") && (r.p.margin_exception ? <Button size="sm" variant="ghost" onClick={() => updateProduct(r.id, { margin_exception: undefined })}>Remove approval</Button> : bad(r.status) && <Button size="sm" variant="outline" onClick={() => approve(r.p!)}>Approve</Button>)}</td>
            </tr>
          ))}</tbody>
        </table>
        {!shown.length && <p className="p-4 text-center text-muted-foreground">Nothing in this report.</p>}
      </div>
      <p className="text-xs text-muted-foreground">Cost of a sale with several items is shared between them by average cost, so treat those figures as close estimates.</p>
    </section>
  );
}
