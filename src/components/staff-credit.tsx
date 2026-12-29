import { useState } from "react";
import { useStore, type OrderItem } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { HandCoins } from "lucide-react";

export function StaffCredit({ items, onDone }: { items: OrderItem[]; onDone: (msg: string) => void }) {
  const { profiles, store, currentUser, chargeStaff } = useStore();
  const [staffId, setStaffId] = useState("");
  const [open, setOpen] = useState(false);
  const staff = profiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== currentUser?.id && (p.store_id === store?.id || p.memberships?.some((m) => m.store_id === store?.id)));
  const total = items.reduce((n, i) => n + i.price * i.qty, 0);
  const submit = () => {
    const person = staff.find((p) => p.id === staffId);
    if (!person || !window.confirm(`${person.full_name} takes these items and owes TZS ${total.toLocaleString()}?`)) return;
    const res = chargeStaff(staffId, items);
    if (res.ok) { setStaffId(""); setOpen(false); onDone(`Staff credit ${res.order.receipt_no} recorded`); } else onDone(res.reason);
  };
  const picker = (
    <>
      <select aria-label="Staff member taking items" className="h-11 border rounded-md bg-background px-2 text-sm min-w-0" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
        <option value="">Staff credit…</option>
        {staff.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      </select>
      <Button variant="outline" className="h-11" disabled={!staffId || !items.length} onClick={submit}>Charge staff</Button>
    </>
  );
  return (
    <>
      <div className="hidden sm:flex gap-2">{picker}</div>
      <Button variant="outline" aria-label="Staff credit" title="Staff credit" className="sm:hidden h-12 w-12 px-0 shrink-0" onClick={() => setOpen(true)}><HandCoins className="w-5 h-5" /></Button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Staff credit" className="sm:hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-surface border rounded-2xl p-4 w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-semibold">Staff credit</h2>
            <p className="text-sm text-muted-foreground">{items.length ? `${items.length} item${items.length === 1 ? "" : "s"} in the bill · TZS ${total.toLocaleString()}` : "Add items to the bill first."}</p>
            <div className="grid gap-2">{picker}</div>
            <Button className="w-full" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          </div>
        </div>
      )}
    </>
  );
}
