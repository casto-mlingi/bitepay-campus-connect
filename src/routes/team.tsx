import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { rolesFor, storeFeatures } from "@/lib/store-modules";
import { useEffect, useMemo, useState } from "react";
import { UserPlus, Users, Shield, ShieldCheck, Crown, KeyRound, Ban, CheckCircle2, X, Pencil, ConciergeBell, Activity, Bike, MapPin } from "lucide-react";
import { useStore, type Profile, type StaffRole, type AddStaffInput } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { AccessDenied } from "@/components/access-denied";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requiresStaffPin } from "@/lib/staff-rules";
import { Label } from "@/components/ui/label";
import { formatTZS } from "@/lib/store";
import { staffDebtBalances } from "@/lib/staff-debts";
import { RiderTrackingDialog, TrackerBadge, useTrackerStatus } from "@/components/rider-tracking";

export const Route = createFileRoute("/team")({
  component: TeamPage,
  head: () => ({ meta: [
    { title: "Team — BitePay Staff" },
    { name: "description", content: "Manage staff accounts, roles and access for your BitePay store." },
  
      { property: "og:title", content: "Team — BitePay Staff" },
      { property: "og:description", content: "Manage staff accounts, roles and access for your BitePay store." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },] }),
});

function TeamPage() {
  const { currentUser, sessionReady, profiles, can, addStaff, updateStaff, disableStaff, resetStaffCredential, store } = useStore();
  const navigate = useNavigate();
  const [showAdd, setShowAdd] = useState(false);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [reset, setReset] = useState<{ p: Profile; kind: "password" | "pin" } | null>(null);
  const [toast, setToast] = useState("");
  const [trackFor, setTrackFor] = useState<Profile | null>(null);
  const canTrack = can("team.manage_cashier") && !!store && storeFeatures(store).onlineOrders;
  const trackers = useTrackerStatus(store?.id ?? "", canTrack);

  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [currentUser, sessionReady, navigate]);

  const staff = useMemo(() => profiles.filter((p) => p.role === "staff").sort((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0)), [profiles]);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2200); };

  if (!currentUser || currentUser.role !== "staff") return null;
  if (!can("team.view")) return <StaffShell><AccessDenied feature="Team management" /></StaffShell>;

  const canManageAll = can("team.manage_all");

  return (
    <StaffShell>
      <div className="flex items-end justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2"><Users className="w-7 h-7 text-primary" /> Team</h1>
          <p className="text-muted-foreground">{canManageAll ? "Add or remove members and set their role." : "You can add cashiers or waiters. Only the owner can add supervisors or owners."}</p>
        </div>
        <Button onClick={() => setShowAdd(true)} className="rounded-xl"><UserPlus className="w-4 h-4 mr-2" /> Add member</Button>
      </div>

      <div className="bg-surface border rounded-2xl overflow-hidden">
        <div className="hidden md:grid grid-cols-[1.5fr_1fr_1fr_1fr_auto] px-4 py-3 text-[11px] uppercase tracking-wider font-bold text-muted-foreground border-b bg-muted/30">
          <div>Member</div>
          <div>Phone</div>
          <div>Role</div>
          <div>Status</div>
          <div className="text-right">Actions</div>
        </div>
        {staff.map((p) => (
          <div key={p.id} className="grid grid-cols-2 gap-2 md:grid-cols-[1.5fr_1fr_1fr_1fr_auto] items-center px-4 py-3 border-b last:border-0 text-sm">
            <div className="col-span-2 md:col-span-1 min-w-0">
              <div className="font-semibold flex flex-wrap items-center gap-2 break-words">
                {p.full_name}
                {p.id === currentUser.id && <span className="text-[10px] uppercase tracking-wider bg-primary/10 text-primary px-1.5 py-0.5 rounded">You</span>}
              </div>
              <div className="text-xs text-muted-foreground">Since {p.created_at ? new Date(p.created_at).toLocaleDateString() : "—"}{p.last_login ? ` · last sign-in ${new Date(p.last_login).toLocaleDateString()}` : ""}</div>
              {canTrack && p.staff_role === "delivery" && !p.disabled && <div className="mt-0.5"><TrackerBadge status={trackers.rows.get(p.id)} now={Date.now()} /></div>}
            </div>
            <div className="col-span-2 md:col-span-1 text-muted-foreground md:text-foreground">{p.phone}</div>
            <div><RoleBadge role={p.staff_role ?? "cashier"} /></div>
            <div>{p.disabled ? <span className="text-xs font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">Disabled</span> : <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">Active</span>}</div>
            <div className="col-span-2 md:col-span-1 flex flex-wrap items-center justify-start md:justify-end gap-1 border-t pt-2 md:border-0 md:pt-0">
              <button title="Performance & commission" onClick={() => navigate({ to: "/my-performance", search: { id: p.id, period: "month" } })} className="p-2 rounded-lg hover:bg-muted text-primary"><Activity className="w-4 h-4" /></button>
              {canTrack && p.staff_role === "delivery" && !p.disabled && <button title="Phone tracking" aria-label={`Phone tracking for ${p.full_name}`} onClick={() => setTrackFor(p)} className="p-2 rounded-lg hover:bg-muted text-primary"><MapPin className="w-4 h-4" /></button>}
              <button title="Edit" onClick={() => setEdit(p)} className="p-2 rounded-lg hover:bg-muted"><Pencil className="w-4 h-4" /></button>
              <button title="Reset password" onClick={() => setReset({ p, kind: "password" })} className="p-2 rounded-lg hover:bg-muted"><KeyRound className="w-4 h-4" /></button>
              {requiresStaffPin(p.staff_role ?? "cashier") && <Button size="icon" variant="ghost" title="Reset PIN" onClick={() => setReset({ p, kind: "pin" })}>PIN</Button>}
              <button
                title={p.disabled ? "Enable" : "Disable"}
                onClick={() => { const r = disableStaff(p.id, !p.disabled); flash(r.ok ? (p.disabled ? "Enabled" : "Disabled") : r.reason); }}
                className={`p-2 rounded-lg hover:bg-muted ${p.disabled ? "text-emerald-700" : "text-red-700"}`}
              >
                {p.disabled ? <CheckCircle2 className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
              </button>
            </div>
          </div>
        ))}
        {staff.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">No staff yet — click Add member.</div>}
      </div>

      {showAdd && <AddStaffModal onClose={() => setShowAdd(false)} onSubmit={(input) => {
        const r = addStaff(input); if (r.ok) { flash("Member added"); setShowAdd(false); } return r;
      }} canManageAll={canManageAll} />}

      <StaffDebts flash={flash} />

      {edit && <EditStaffModal p={edit} onClose={() => setEdit(null)} onSubmit={(patch) => {
        const r = updateStaff(edit.id, patch); flash(r.ok ? "Updated" : r.reason); if (r.ok) setEdit(null);
      }} canManageAll={canManageAll} />}

      {trackFor && store && <RiderTrackingDialog store={store} rider={trackFor} onClose={() => { setTrackFor(null); void trackers.reload(); }} />}

      {reset && <ResetModal p={reset.p} kind={reset.kind} onClose={() => setReset(null)} onSubmit={(v) => {
        const r = resetStaffCredential(reset.p.id, reset.kind, v); flash(r.ok ? `${reset.kind === "pin" ? "PIN" : "Password"} reset` : r.reason); if (r.ok) setReset(null);
      }} />}

      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-foreground text-background text-sm px-4 py-2 rounded-lg shadow-lg">{toast}</div>}
    </StaffShell>
  );
}

function RoleBadge({ role }: { role: StaffRole }) {
  const map: Record<StaffRole, { label: string; cls: string; icon: React.ReactNode }> = {
    owner: { label: "Owner", cls: "bg-amber-100 text-amber-700", icon: <Crown className="w-3 h-3" /> },
    supervisor: { label: "Supervisor", cls: "bg-primary/10 text-primary", icon: <ShieldCheck className="w-3 h-3" /> },
    cashier: { label: "Cashier", cls: "bg-slate-100 text-slate-700", icon: <Shield className="w-3 h-3" /> },
    waiter: { label: "Waiter", cls: "bg-sky-100 text-sky-700", icon: <ConciergeBell className="w-3 h-3" /> },
    kitchen: { label: "Kitchen", cls: "bg-orange-100 text-orange-700", icon: <ConciergeBell className="w-3 h-3" /> },
    grn_manager: { label: "GRN Manager", cls: "bg-emerald-100 text-emerald-700", icon: <Shield className="w-3 h-3" /> },
    delivery: { label: "Delivery rider", cls: "bg-violet-100 text-violet-700", icon: <Bike className="w-3 h-3" /> },
  };
  const m = map[role];
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${m.cls}`}>{m.icon}{m.label}</span>;
}

function AddStaffModal({ onClose, onSubmit, canManageAll }: { onClose: () => void; onSubmit: (input: AddStaffInput) => { ok: true } | { ok: false; reason: string }; canManageAll: boolean }) {
  const { store } = useStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [role, setRole] = useState<StaffRole>("cashier");
  const [error, setError] = useState("");

  return (
    <Modal title="Add team member" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setError(""); const result = onSubmit({ full_name: name, phone, password, role, staff_pin: requiresStaffPin(role) ? pin : undefined }); if (!result.ok) setError(result.reason); }} className="space-y-3">
        <Field label="Full name"><Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" /></Field>
        <Field label="Phone"><Input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 000 000" /></Field>
        <Field label="Temporary password"><Input required minLength={4} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 4 characters" /></Field>
        {requiresStaffPin(role) && <Field label="Staff PIN (4–6 digits)"><Input required type="password" pattern="[0-9]{4,6}" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••" /></Field>}
        <Field label="Role">
          <div className="grid grid-cols-3 gap-2">
            {rolesFor(store).map((r) => {
              const disabled = r !== "cashier" && r !== "waiter" && r !== "kitchen" && !canManageAll;
              return (
                <Button key={r} type="button" variant="outline" disabled={disabled} onClick={() => { setRole(r); setError(""); }}
                  className={`px-3 py-2 rounded-lg text-sm font-semibold border capitalize ${role === r ? "border-primary bg-primary/10 text-primary" : "border-transparent bg-muted"} ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}>
                  {r === "grn_manager" ? "GRN Manager" : r === "delivery" ? "Delivery rider" : r}
                </Button>
              );
            })}
          </div>
          {!canManageAll && <p className="text-xs text-muted-foreground mt-1">Only the owner can create supervisors or owners.</p>}
        </Field>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full">Add member</Button>
      </form>
    </Modal>
  );
}

function EditStaffModal({ p, onClose, onSubmit, canManageAll }: { p: Profile; onClose: () => void; onSubmit: (patch: Partial<Pick<Profile, "full_name" | "phone" | "staff_role">>) => void; canManageAll: boolean }) {
  const { store } = useStore();
  // Existing staff keep their current role even if the store no longer offers it.
  const roleChoices = [...new Set([...rolesFor(store), ...(p.staff_role ? [p.staff_role] : [])])];
  const [name, setName] = useState(p.full_name);
  const [phone, setPhone] = useState(p.phone);
  const [role, setRole] = useState<StaffRole>(p.staff_role ?? "cashier");

  return (
    <Modal title={`Edit ${p.full_name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit({ full_name: name, phone, staff_role: role }); }} className="space-y-3">
        <Field label="Full name"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Phone"><Input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label="Role">
          <div className="grid grid-cols-3 gap-2">
            {roleChoices.map((r) => {
              const disabled = r !== "cashier" && r !== "waiter" && r !== "kitchen" && !canManageAll;
              return (
                <Button key={r} type="button" variant="outline" disabled={disabled} onClick={() => setRole(r)}
                  className={`px-3 py-2 rounded-lg text-sm font-semibold border capitalize ${role === r ? "border-primary bg-primary/10 text-primary" : "border-transparent bg-muted"} ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}>
                  {r === "grn_manager" ? "GRN Manager" : r === "delivery" ? "Delivery rider" : r}
                </Button>
              );
            })}
          </div>
        </Field>
        <Button type="submit" className="w-full">Save changes</Button>
      </form>
    </Modal>
  );
}

function ResetModal({ p, kind, onClose, onSubmit }: { p: Profile; kind: "password" | "pin"; onClose: () => void; onSubmit: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <Modal title={`Reset ${kind} for ${p.full_name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(v); }} className="space-y-3">
        <Field label={kind === "pin" ? "New PIN (4–6 digits)" : "New password"}>
          <Input inputMode={kind === "pin" ? "numeric" : "text"} value={v}
            onChange={(e) => setV(kind === "pin" ? e.target.value.replace(/\D/g, "").slice(0, 6) : e.target.value)} />
        </Field>
        <Button type="submit" className="w-full">Reset {kind}</Button>
      </form>
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-foreground/50 grid place-items-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-surface rounded-2xl w-full max-w-md max-h-[85dvh] overflow-y-auto p-6 relative" onClick={(e) => e.stopPropagation()}>
        <Button type="button" size="icon" variant="ghost" aria-label="Close" onClick={onClose} className="absolute top-3 right-3"><X className="w-4 h-4" /></Button>
        <h3 className="font-bold text-lg mb-4">{title}</h3>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</Label>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

function StaffDebts({ flash }: { flash: (m: string) => void }) {
  const { shifts, staffDebtPayments, settleStaffDebt, hasStaffRole } = useStore();
  const balances = useMemo(() => staffDebtBalances(shifts, staffDebtPayments), [shifts, staffDebtPayments]);
  const rows = [...balances.entries()].filter(([, r]) => r.charged > 0);
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<"cash" | "salary">("cash");
  const [note, setNote] = useState("");
  const nameOf = (id: string) => shifts.flatMap((s) => s.stock_counts ?? []).flatMap((l) => l.charges ?? []).find((c) => c.staff_id === id)?.name ?? "Staff";
  const canSettle = hasStaffRole("supervisor");
  return (
    <section className="mt-6 bg-surface border rounded-2xl p-4">
      <h2 className="font-bold text-lg">Staff stock debts</h2>
      <p className="text-sm text-muted-foreground">Missing stock charged at shift close. Settle by cash or salary deduction.</p>
      {rows.length === 0 && <p className="mt-3 rounded-xl bg-muted/40 p-4 text-center text-sm text-muted-foreground">No outstanding staff debts — all shifts balanced.</p>}
      <ul className="mt-3 divide-y">{rows.map(([id, r]) => <li key={id} className="py-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0"><p className="font-semibold truncate">{nameOf(id)}</p><p className="text-xs text-muted-foreground">Charged {formatTZS(r.charged)} · Paid {formatTZS(r.paid)}</p></div>
          <div className="text-right"><p className={r.balance > 0 ? "font-bold text-destructive" : "font-bold"}>{formatTZS(r.balance)}</p>
            {canSettle && r.balance > 0 && <Button size="sm" variant="outline" className="mt-1" onClick={() => { setOpen(open === id ? null : id); setAmount(r.balance); setNote(""); }}>Settle</Button>}</div>
        </div>
        <details className="mt-1 text-xs text-muted-foreground"><summary className="cursor-pointer">History ({r.incidents.length})</summary><ul className="mt-1 space-y-0.5">{r.incidents.map((i, n) => <li key={n}>{new Date(i.date).toLocaleDateString()} · {i.item} · {i.shift_id} · {formatTZS(i.amount)}</li>)}</ul></details>
        {open === id && <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
          <Input aria-label="Amount" type="number" inputMode="numeric" min={1} max={r.balance} value={amount || ""} onChange={(e) => setAmount(Math.round(Number(e.target.value) || 0))} />
          <select aria-label="Method" className="min-h-10 rounded-lg border bg-background px-3 text-sm" value={method} onChange={(e) => setMethod(e.target.value as "cash" | "salary")}><option value="cash">Cash paid</option><option value="salary">Salary deduction</option></select>
          <Input aria-label="Note" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button onClick={() => { if (amount > r.balance) return flash(`Enter up to ${formatTZS(r.balance)}`); const res = settleStaffDebt({ staff_id: id, amount, method, note }); flash(res.ok ? "Payment recorded" : res.reason); if (res.ok) setOpen(null); }}>Save</Button>
        </div>}
      </li>)}</ul>
    </section>
  );
}
