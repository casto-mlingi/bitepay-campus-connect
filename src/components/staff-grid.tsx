import { useState, type ReactNode } from "react";
import { useStore, type Profile } from "@/lib/store";
import { staffDebtBalances } from "@/lib/staff-debts";
import { nextStaffCode } from "@/lib/staff-code";
import { Avatar, SECTIONS } from "@/components/staff-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const roleName = (r: string) => (r === "grn_manager" ? "GRN Manager" : r.charAt(0).toUpperCase() + r.slice(1));

export function StaffGrid({ staff, onOpen, actions, badges }: { staff: Profile[]; onOpen: (id: string) => void; actions: (p: Profile) => ReactNode; badges?: (p: Profile) => ReactNode }) {
  const { store, shifts, orders, staffDebtPayments, updateStaff, can } = useStore();
  const [q, setQ] = useState(""), [role, setRole] = useState(""), [section, setSection] = useState(""), [only, setOnly] = useState<"" | "shift" | "owing" | "open">("");
  const onShift = new Set(shifts.filter((s) => s.store_id === store?.id && !s.closed_at).map((s) => s.cashier_id));
  const debts = staffDebtBalances(shifts.filter((s) => s.store_id === store?.id), staffDebtPayments.filter((d) => d.store_id === store?.id), orders.filter((o) => o.store_id === store?.id));
  const rows = staff.map((p) => ({
    p, role: p.memberships?.find((m) => m.store_id === store?.id)?.staff_role ?? p.staff_role ?? "cashier",
    debt: Math.max(0, debts.get(p.id)?.balance ?? 0), open: (p.records ?? []).filter((r) => r.store_id === store?.id && r.kind === "incident" && !r.closed_at && !r.withdrawn).length,
  }));
  const s = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!s || [r.p.full_name, r.p.phone, r.p.staff_code].some((v) => v?.toLowerCase().includes(s)))
    && (!role || r.role === role) && (!section || r.p.section === section)
    && (only !== "shift" || onShift.has(r.p.id)) && (only !== "owing" || r.debt > 0) && (only !== "open" || r.open > 0))
    .sort((a, b) => Number(!!a.p.disabled) - Number(!!b.p.disabled) || Number(onShift.has(b.p.id)) - Number(onShift.has(a.p.id)) || a.p.full_name.localeCompare(b.p.full_name));
  const uncoded = staff.filter((p) => !p.staff_code);
  const giveCodes = () => {
    const used = staff.map((p) => p.staff_code);
    for (const p of uncoded) { const code = nextStaffCode(store?.name ?? "", p.staff_role ?? "cashier", used); used.push(code); updateStaff(p.id, { staff_code: code }); }
  };
  const tile = (key: typeof only, label: string, n: number) => (
    <button type="button" aria-pressed={only === key} onClick={() => setOnly(only === key ? "" : key)} className={`rounded-2xl border p-3 text-left ${only === key && key ? "border-primary bg-primary/10" : "bg-surface"}`}>
      <span className="block text-2xl font-bold tabular-nums">{n}</span><span className="text-xs text-muted-foreground">{label}</span>
    </button>
  );
  const select = "h-10 border rounded-md bg-background px-2 text-sm flex-1";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tile("", "Active staff", staff.filter((p) => !p.disabled).length)}{tile("shift", "On shift now", rows.filter((r) => onShift.has(r.p.id)).length)}
        {tile("owing", "Owing the shop", rows.filter((r) => r.debt > 0).length)}{tile("open", "Open incidents", rows.filter((r) => r.open > 0).length)}
      </div>
      <Input placeholder="Search name, phone or staff code" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex gap-2">
        <select aria-label="Role" className={select} value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{[...new Set(rows.map((r) => r.role))].map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</select>
        <select aria-label="Section" className={select} value={section} onChange={(e) => setSection(e.target.value)}><option value="">All sections</option>{SECTIONS.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      {can("team.view") && uncoded.length > 0 && <Button variant="outline" className="w-full" onClick={giveCodes}>Give staff codes to {uncoded.length} people</Button>}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ p, role: r, debt, open }) => (
          <li key={p.id} className={`bg-surface border rounded-2xl p-3 space-y-2 ${p.disabled ? "opacity-60" : ""}`}>
            <button type="button" onClick={() => onOpen(p.id)} className="flex items-center gap-3 w-full text-left">
              <span className="relative"><Avatar name={p.full_name} url={p.photo_url} size="w-14 h-14" />{onShift.has(p.id) && <span title="On shift" className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-surface" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold break-words">{p.full_name}</span>
                <span className="block text-xs text-muted-foreground"><span className="font-mono">{p.staff_code ?? "No code"}</span> · {roleName(r)}</span>
                <span className="block text-xs text-muted-foreground">{[p.section, p.shift_pattern].filter(Boolean).join(" · ") || "Section not set"}</span>
              </span>
            </button>
            <div className="flex flex-wrap gap-1 text-xs font-semibold">
              {onShift.has(p.id) && <span className="rounded-full px-2 py-0.5 bg-emerald-100 text-emerald-800">On shift</span>}
              {p.disabled && <span className="rounded-full px-2 py-0.5 bg-muted">Disabled</span>}
              {debt > 0 && <span className="rounded-full px-2 py-0.5 bg-amber-100 text-amber-800">Owes TZS {debt.toLocaleString()}</span>}
              {open > 0 && <span className="rounded-full px-2 py-0.5 bg-red-100 text-red-800">{open} open incident{open > 1 ? "s" : ""}</span>}
              {badges?.(p)}
            </div>
            <div className="flex items-center justify-between border-t pt-2">
              <a href={`tel:${p.phone}`} className="text-sm underline">{p.phone}</a>
              <div className="flex gap-1">{actions(p)}</div>
            </div>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="p-6 text-center text-sm text-muted-foreground">No one matches.</p>}
    </div>
  );
}
