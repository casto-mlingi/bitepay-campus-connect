import { useState } from "react";
import { useStore, type PaymentMethod } from "@/lib/store";
import { isBill, billBalance } from "@/lib/payables";
import { grnLabel } from "@/lib/grn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** One bill per GRN, payable from cash or bank in parts, plus a way back for GRNs wrongly recorded as paid. */
export function GrnBills() {
  const { goodsReceipts, purchases, vendorPayments, cash, bank, payGrn, moveToBills, hasStaffRole } = useStore();
  const [open, setOpen] = useState(""), [amount, setAmount] = useState(""), [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState(""), [ticked, setTicked] = useState<string[]>([]), [msg, setMsg] = useState("");
  const money = (n: number) => `TZS ${Math.round(n).toLocaleString()}`;
  const grns = goodsReceipts.filter((g) => g.status !== "draft" && !g.deleted);
  const bills = grns.map((g) => {
    const rows = purchases.filter((p) => p.goods_receipt_id === g.id && isBill(p));
    const total = rows.reduce((n, p) => n + p.total_cost, 0);
    const balance = rows.reduce((n, p) => n + billBalance(p, vendorPayments, purchases), 0);
    return { g, total, balance, due: rows[0]?.due_date ?? rows[0]?.date ?? 0 };
  }).filter((b) => b.balance > 0).sort((a, b) => a.due - b.due);
  const paid = grns.filter((g) => g.status === "posted" && g.paid_from !== "credit" && !g.returns?.length);
  const pay = (id: string) => {
    const res = payGrn(id, Number(amount), method, reference);
    setMsg(res.ok ? "Payment recorded" : res.reason);
    if (res.ok) { setOpen(""); setReference(""); }
  };
  const move = () => {
    if (!window.confirm(`Mark ${ticked.length} GRN(s) as NOT paid? Their money goes back to cash or bank. Only do this if the supplier has not really been paid.`)) return;
    const res = moveToBills(ticked);
    setMsg(res.ok ? "Moved to supplier bills" : res.reason);
    if (res.ok) setTicked([]);
  };
  return (
    <div className="bg-surface border rounded-2xl p-4 space-y-3 mb-4">
      <h2 className="font-bold text-lg">Bills by GRN</h2>
      <p className="text-sm text-muted-foreground">Still to pay: <b>{money(bills.reduce((n, b) => n + b.balance, 0))}</b> · Cash {money(cash)} · Bank / mobile {money(bank)}</p>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
      {bills.map(({ g, total, balance, due }) => (
        <div key={g.id} className="border-t pt-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="flex-1 min-w-48"><b>{g.supplier}</b> · {grnLabel(g)} · Invoice {g.invoice_no}<span className={`block text-xs ${due <= Date.now() ? "text-destructive" : "text-muted-foreground"}`}>Due {new Date(due).toLocaleDateString()}</span></span>
            <span className="text-right">Remaining <b>{money(balance)}</b><span className="block text-xs text-muted-foreground">Paid or returned {money(total - balance)} of {money(total)}</span></span>
            <Button size="sm" onClick={() => { setOpen(open === g.id ? "" : g.id); setAmount(String(Math.round(balance))); setMsg(""); }}>Pay</Button>
          </div>
          {open === g.id && <form className="flex flex-wrap gap-2 pt-2" onSubmit={(e) => { e.preventDefault(); pay(g.id); }}>
            <Input type="number" min={1} max={balance} aria-label="Amount" className="w-40" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <select aria-label="Pay from" className="h-10 border rounded-md bg-background px-2 text-sm" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}><option value="cash">Cash</option><option value="bank">Bank / mobile money</option></select>
            <Input placeholder="Reference (optional)" className="w-48" value={reference} onChange={(e) => setReference(e.target.value)} />
            <Button type="submit">Record payment</Button>
          </form>}
        </div>
      ))}
      {!bills.length && <p className="text-sm text-muted-foreground">No unpaid GRN bills.</p>}
      {hasStaffRole("owner") && paid.length > 0 && <details className="text-sm">
        <summary className="font-semibold">GRNs recorded as already paid ({paid.length})</summary>
        {paid.slice(0, 50).map((g) => <label key={g.id} className="flex gap-2 py-1"><input type="checkbox" checked={ticked.includes(g.id)} onChange={(e) => setTicked(e.target.checked ? [...ticked, g.id] : ticked.filter((x) => x !== g.id))} />{g.supplier} · {grnLabel(g)} · {money(g.gross_total ?? 0)} · from {g.paid_from}</label>)}
        <Button size="sm" variant="outline" disabled={!ticked.length} onClick={move}>Not paid: move to supplier bills</Button>
      </details>}
    </div>
  );
}
