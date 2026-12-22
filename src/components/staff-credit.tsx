import { useState } from "react";
import { useStore, type OrderItem } from "@/lib/store";
import { Button } from "@/components/ui/button";

export function StaffCredit({ items, onDone }: { items: OrderItem[]; onDone: (msg: string) => void }) {
  const { profiles, store, currentUser, chargeStaff } = useStore();
  const [staffId, setStaffId] = useState("");
  const staff = profiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== currentUser?.id && (p.store_id === store?.id || p.memberships?.some((m) => m.store_id === store?.id)));
  const total = items.reduce((n, i) => n + i.price * i.qty, 0);
  const submit = () => {
    const person = staff.find((p) => p.id === staffId);
    if (!person || !window.confirm(`${person.full_name} takes these items and owes TZS ${total.toLocaleString()}?`)) return;
    const res = chargeStaff(staffId, items);
    if (res.ok) { setStaffId(""); onDone(`Staff credit ${res.order.receipt_no} recorded`); } else onDone(res.reason);
  };
  return (
    <div className="flex gap-2">
      <select aria-label="Staff member taking items" className="h-11 border rounded-md bg-background px-2 text-sm" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
        <option value="">Staff credit…</option>
        {staff.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      </select>
      <Button variant="outline" className="h-11" disabled={!staffId || !items.length} onClick={submit}>Charge staff</Button>
    </div>
  );
}
