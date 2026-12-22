import { useState } from "react";
import { useStore, type Profile } from "@/lib/store";
import { staffDebtBalances } from "@/lib/staff-debts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SalaryPanel({ flash }: { flash: (m: string) => void }) {
  const { profiles, store, hasStaffRole } = useStore();
  if (!hasStaffRole("supervisor")) return null;
  const staff = profiles.filter((p) => p.role === "staff" && !p.disabled && (p.store_id === store?.id || p.memberships?.some((m) => m.store_id === store?.id)));
  return (
    <section className="mt-6 bg-surface border rounded-2xl p-4">
      <h2 className="font-bold text-lg">Salaries</h2>
      <p className="text-sm text-muted-foreground">Pay from cash or bank. Only the owner can deduct debts.</p>
      <ul className="mt-3 divide-y">{staff.map((p) => <SalaryRow key={p.id} p={p} flash={flash} />)}</ul>
    </section>
  );
}

function SalaryRow({ p, flash }: { p: Profile; flash: (m: string) => void }) {
  const { shifts, orders, staffDebtPayments, expenses, paySalary, hasStaffRole } = useStore();
  const owner = hasStaffRole("owner");
  const debt = Math.max(0, staffDebtBalances(shifts, staffDebtPayments, orders).get(p.id)?.balance ?? 0);
  const history = expenses.filter((e) => e.salary_staff_id === p.id).sort((a, b) => b.date - a.date);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [gross, setGross] = useState(history[0]?.salary_gross ?? 0);
  const [deduct, setDeduct] = useState(0);
  const [method, setMethod] = useState<"cash" | "bank">("cash");
  const paid = history.find((e) => e.salary_month === month);
  const net = gross - deduct;

  const pay = () => {
    if (!window.confirm(`Pay ${p.full_name} TZS ${net.toLocaleString()} from ${method} for ${month}?`)) return;
    const res = paySalary({ staff_id: p.id, name: p.full_name, month, gross, deduction: deduct, method });
    flash(res.ok ? "Salary paid" : res.reason);
    if (res.ok) setDeduct(0);
  };

  return (
    <li className="py-3 space-y-2">
      <p className="font-semibold">{p.full_name} <span className="text-xs text-muted-foreground">Owes TZS {debt.toLocaleString()}</span></p>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
        <label className="text-xs">Month<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        <label className="text-xs">Salary<Input type="number" min={0} value={gross || ""} onChange={(e) => setGross(Math.round(Number(e.target.value) || 0))} /></label>
        <label className="text-xs">Deduct debt<Input type="number" min={0} max={debt} disabled={!owner || !debt} value={deduct || ""} onChange={(e) => setDeduct(Math.round(Number(e.target.value) || 0))} /></label>
        <label className="text-xs">Pay from<select className="block w-full h-9 border rounded-md bg-background px-2" value={method} onChange={(e) => setMethod(e.target.value as "cash" | "bank")}><option value="cash">Cash</option><option value="bank">Bank</option></select></label>
      </div>
      {paid ? <p className="text-sm">Paid TZS {paid.amount.toLocaleString()} from {paid.payment_method} on {new Date(paid.date).toLocaleDateString()}</p>
        : <Button onClick={pay} disabled={gross <= 0 || net < 0}>Pay TZS {Math.max(0, net).toLocaleString()}</Button>}
    </li>
  );
}
