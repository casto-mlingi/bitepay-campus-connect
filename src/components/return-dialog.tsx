import { useState } from "react";
import { useStore } from "@/lib/store";
import { returnable } from "@/lib/returns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Undo2 } from "lucide-react";

const REASONS = ["Damaged or faulty", "Expired", "Wrong item", "Customer changed mind", "Overcharged"];

export function ReturnDialog() {
  const { orders, returnItems } = useStore();
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [qty, setQty] = useState<Record<number, number>>({});
  const [reason, setReason] = useState(REASONS[0]);
  const [damaged, setDamaged] = useState(false);
  const [msg, setMsg] = useState("");
  const q = receipt.trim().toLowerCase();
  const order = orders.find((o) => !o.is_reversal && (o.receipt_no ?? o.id).toLowerCase() === q);
  const left = order && !order.reversed ? returnable(order, orders) : [];

  const submit = () => {
    if (!order) return;
    const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([i, n]) => ({ index: Number(i), qty: n }));
    const res = returnItems(order.id, lines, reason, damaged);
    if (!res.ok) { setMsg(res.reason); return; }
    setQty({});
    setMsg(`${res.order.receipt_no}: give back TZS ${(-res.order.total_amount).toLocaleString()} (${res.order.tender === "mobile" ? "mobile money" : "cash"})`);
  };

  if (!open) return <Button variant="outline" aria-label="Customer return" title="Customer return" className="h-12 w-12 px-0 shrink-0 sm:h-11 sm:w-auto sm:px-4" onClick={() => setOpen(true)}><Undo2 className="w-5 h-5 sm:hidden" /><span className="hidden sm:inline">Customer return</span></Button>;
  return (
    <div role="dialog" aria-modal="true" aria-label="Customer return" className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface border rounded-2xl p-4 w-full max-w-md max-h-[85dvh] overflow-y-auto space-y-3">
        <h2 className="font-semibold">Customer return</h2>
        <Input placeholder="Receipt number" value={receipt} onChange={(e) => { setReceipt(e.target.value); setQty({}); setMsg(""); }} />
        {q && !order && <p className="text-sm text-muted-foreground">No sale with this receipt number.</p>}
        {order?.reversed && <p className="text-sm">This sale was already fully refunded.</p>}
        {order && !order.reversed && order.items.map((item, i) => (
          <label key={i} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{item.name} (can return {left[i]})</span>
            <Input type="number" min={0} max={left[i]} className="w-20" value={qty[i] ?? ""} onChange={(e) => setQty({ ...qty, [i]: Number(e.target.value) })} />
          </label>
        ))}
        <select aria-label="Reason" className="w-full h-11 border rounded-md bg-background px-2" value={reason} onChange={(e) => setReason(e.target.value)}>
          {REASONS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={damaged} onChange={(e) => setDamaged(e.target.checked)} />Damaged or expired: do not put back in stock</label>
        {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => { setOpen(false); setReceipt(""); setQty({}); setMsg(""); }}>Close</Button>
          <Button onClick={submit} disabled={!order || order.reversed}>Refund items</Button>
        </div>
      </div>
    </div>
  );
}
