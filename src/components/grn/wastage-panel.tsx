import { useState } from "react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function WastagePanel() {
  const { products, purchases, store, can, wasteStock, availablePlates } = useStore();
  const [id, setId] = useState(""), [qty, setQty] = useState(""), [reason, setReason] = useState("Expired"), [msg, setMsg] = useState("");
  if (!can("grn.receive")) return null;
  const mine = products.filter((p) => p.store_id === store?.id);
  const history = purchases.filter((p) => p.store_id === store?.id && p.waste_reason && p.counted === undefined).slice(0, 10);
  const save = () => {
    const res = wasteStock(id, Number(qty), reason);
    setMsg(res.ok ? "Wastage recorded" : res.reason);
    if (res.ok) { setId(""); setQty(""); }
  };
  return (
    <div className="mt-4 border rounded-xl p-3 space-y-2">
      <h3 className="font-semibold">Wastage and expired items</h3>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Item" className="h-11 border rounded-md bg-background px-2 flex-1 min-w-48" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Choose item…</option>
          {mine.map((p) => <option key={p.id} value={p.id}>{p.name} (in stock {availablePlates(p.id)})</option>)}
        </select>
        <Input aria-label="Quantity" type="number" min={1} placeholder="Qty" className="h-11 w-24" value={qty} onChange={(e) => setQty(e.target.value)} />
        <select aria-label="Reason" className="h-11 border rounded-md bg-background px-2" value={reason} onChange={(e) => setReason(e.target.value)}>
          <option>Expired</option><option>Damaged</option><option>Spoiled</option><option>Missing</option>
        </select>
        <Button className="h-11" onClick={save} disabled={!id || !(Number(qty) > 0)}>Record</Button>
      </div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {history.map((p) => <p key={p.id} className="text-sm text-muted-foreground">{new Date(p.date).toLocaleDateString()} · {p.raw_name} · {-p.qty} pcs · {p.waste_reason} · {p.waste_by}</p>)}
    </div>
  );
}
