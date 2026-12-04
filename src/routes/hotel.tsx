import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { BedDouble, LogOut, UserPlus, Crown, Plus, Clock, MonitorSmartphone } from "lucide-react";
import { useStore, type HotelStay } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { AccessDenied } from "@/components/access-denied";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GuestRegisterForm } from "@/components/hotel/guest-register-form";
import { canCheckOut, canManageHotel, departuresDue, folio, hasRooms, activeMembership, type RoomStatus } from "@/lib/hotel";

const TABS = ["rooms", "departures", "register", "members"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/hotel")({
  validateSearch: (s: Record<string, unknown>): { tab: Tab } => ({ tab: (TABS as readonly string[]).includes(String(s["tab"])) ? (s["tab"] as Tab) : "rooms" }),
  component: HotelPage,
  head: () => ({ meta: [
    { title: "Rooms & guests — BitePay Staff" },
    { name: "description", content: "Room board, guest check-in with ID scan, departures queue and membership packages." },
    { property: "og:title", content: "Rooms & guests — BitePay Staff" },
    { property: "og:description", content: "Run hotel rooms, guest folios, check-outs and memberships." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

const STATUS: Record<RoomStatus, { label: string; cls: string }> = {
  available: { label: "Available", cls: "bg-primary/10 text-primary border-primary/30" },
  occupied: { label: "Occupied", cls: "bg-secondary text-secondary-foreground border-border" },
  cleaning: { label: "Needs cleaning", cls: "bg-accent text-accent-foreground border-border" },
  maintenance: { label: "Maintenance", cls: "bg-muted text-muted-foreground border-border" },
};

function HotelPage() {
  const { currentUser, sessionReady, store } = useStore();
  const navigate = useNavigate();
  const { tab } = Route.useSearch();
  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [currentUser, sessionReady, navigate]);
  if (!currentUser || currentUser.role !== "staff") return null;
  if (!hasRooms(store?.business_type)) return <StaffShell active="hotel"><AccessDenied feature="Rooms & guests (hotel business type)" /></StaffShell>;
  if (!canCheckOut(currentUser.staff_role)) return <StaffShell active="hotel"><AccessDenied feature="Rooms & guests" /></StaffShell>;

  return (
    <StaffShell active="hotel">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-8 py-4 sm:py-6 space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0"><h1 className="text-xl sm:text-2xl font-bold truncate">Rooms & guests</h1><p className="text-sm text-muted-foreground">Check-ins, folios, departures and memberships</p></div>
          <Button asChild variant="outline" size="sm"><Link to="/guest-register"><MonitorSmartphone className="w-4 h-4" /><span className="hidden sm:inline">Guest kiosk</span></Link></Button>
        </div>
        <Tabs value={tab} onValueChange={(v) => navigate({ to: "/hotel", search: { tab: v as Tab } })}>
          <TabsList className="w-full grid grid-cols-4 h-auto">
            <TabsTrigger value="rooms" className="py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm"><BedDouble className="w-4 h-4" />Rooms</TabsTrigger>
            <TabsTrigger value="departures" className="py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm"><LogOut className="w-4 h-4" />Check-outs</TabsTrigger>
            <TabsTrigger value="register" className="py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm"><UserPlus className="w-4 h-4" />Check-in</TabsTrigger>
            <TabsTrigger value="members" className="py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm"><Crown className="w-4 h-4" />Members</TabsTrigger>
          </TabsList>
          <TabsContent value="rooms"><RoomsTab /></TabsContent>
          <TabsContent value="departures"><DeparturesTab /></TabsContent>
          <TabsContent value="register"><div className="bg-surface border rounded-2xl p-4 sm:p-6 max-w-3xl"><GuestRegisterForm /></div></TabsContent>
          <TabsContent value="members"><MembersTab /></TabsContent>
        </Tabs>
      </div>
    </StaffShell>
  );
}

function RoomsTab() {
  const { hotelRooms, hotelStays, saveRoom, setRoomStatus, currentUser } = useStore();
  const manage = canManageHotel(currentUser?.staff_role);
  const [no, setNo] = useState(""); const [type, setType] = useState("Standard"); const [rate, setRate] = useState(0); const [msg, setMsg] = useState("");
  const [open, setOpen] = useState<HotelStay | null>(null);
  const counts = useMemo(() => hotelRooms.reduce<Record<string, number>>((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {}), [hotelRooms]);
  const stayFor = (roomId: string) => hotelStays.find((s) => s.room_id === roomId && s.status === "checked_in");
  return (
    <div className="space-y-4 mt-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(Object.keys(STATUS) as RoomStatus[]).map((k) => <div key={k} className={`rounded-xl border p-3 ${STATUS[k].cls}`}><div className="text-2xl font-bold">{counts[k] ?? 0}</div><div className="text-xs">{STATUS[k].label}</div></div>)}
      </div>
      {hotelRooms.length === 0 && <p className="text-sm text-muted-foreground bg-surface border rounded-xl p-4">No rooms yet. {manage ? "Add your rooms below." : "Ask a supervisor to add rooms."}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
        {hotelRooms.map((r) => {
          const s = stayFor(r.id); const bal = s ? folio(s).balance : 0;
          return (
            <div key={r.id} className={`rounded-2xl border p-3 space-y-2 ${STATUS[r.status].cls}`}>
              <div className="flex items-baseline justify-between gap-2"><span className="text-lg font-bold">{r.room_no}</span><span className="text-[10px] uppercase truncate">{r.room_type}</span></div>
              <div className="text-xs">{STATUS[r.status].label}</div>
              {s ? <button type="button" onClick={() => setOpen(s)} className="w-full text-left text-xs bg-background/70 rounded-lg p-2 min-w-0"><div className="font-medium truncate">{s.guest_name}</div><div>{bal > 0 ? `Owes ${bal.toLocaleString()}` : "Paid up"}</div></button>
                : r.status === "cleaning" || r.status === "maintenance" ? <Button size="sm" variant="outline" className="w-full h-9 text-xs" onClick={() => setRoomStatus(r.id, "available")}>Mark ready</Button>
                : manage ? <Button size="sm" variant="ghost" className="w-full h-9 text-xs" onClick={() => setRoomStatus(r.id, "maintenance")}>Maintenance</Button> : null}
            </div>
          );
        })}
      </div>
      {manage && <div className="bg-surface border rounded-2xl p-4 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] items-end">
        <Input aria-label="Room number" placeholder="Room no. e.g. 101" value={no} onChange={(e) => setNo(e.target.value)} className="h-12" />
        <Input aria-label="Room type" placeholder="Type" value={type} onChange={(e) => setType(e.target.value)} className="h-12" />
        <Input aria-label="Nightly rate" type="number" min={0} inputMode="numeric" placeholder="Rate per night" value={rate || ""} onChange={(e) => setRate(Math.max(0, Number(e.target.value) || 0))} className="h-12" />
        <Button className="h-12" onClick={() => { const r = saveRoom({ room_no: no, room_type: type, nightly_rate: rate }); setMsg(r.ok ? `Room ${no} added` : r.reason); if (r.ok) setNo(""); }}><Plus className="w-4 h-4" />Add room</Button>
        {msg && <p className="text-sm text-muted-foreground sm:col-span-4" role="status">{msg}</p>}
      </div>}
      {open && <FolioDialog stayId={open.id} onClose={() => setOpen(null)} />}
    </div>
  );
}

function DeparturesTab() {
  const { hotelStays } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const due = departuresDue(hotelStays);
  const inHouse = hotelStays.filter((s) => s.status === "checked_in" && !due.some((d) => d.stay.id === s.id));
  return (
    <div className="space-y-4 mt-3">
      <section className="bg-surface border rounded-2xl p-3 sm:p-4">
        <h2 className="font-bold mb-3">Due to check out today ({due.length})</h2>
        {due.length === 0 ? <p className="text-sm text-muted-foreground">No departures due today.</p> : <ul className="space-y-2">{due.map((d) => <StayRow key={d.stay.id} stay={d.stay} balance={d.balance} overdue={d.overdue} onOpen={() => setOpen(d.stay.id)} />)}</ul>}
      </section>
      <section className="bg-surface border rounded-2xl p-3 sm:p-4">
        <h2 className="font-bold mb-3">Other guests in house ({inHouse.length})</h2>
        {inHouse.length === 0 ? <p className="text-sm text-muted-foreground">No other guests.</p> : <ul className="space-y-2">{inHouse.map((s) => <StayRow key={s.id} stay={s} balance={folio(s).balance} overdue={false} onOpen={() => setOpen(s.id)} />)}</ul>}
      </section>
      {open && <FolioDialog stayId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function StayRow({ stay, balance, overdue, onOpen }: { stay: HotelStay; balance: number; overdue: boolean; onOpen: () => void }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border p-3">
      <div className="min-w-0">
        <div className="font-semibold truncate">Room {stay.room_no} · {stay.guest_name}</div>
        <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3"><span><Clock className="inline w-3 h-3" /> {new Date(stay.expected_check_out_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>{overdue && <span className="text-destructive font-medium">Overdue</span>}{stay.late_checkout_until && <span>Late check-out allowed</span>}</div>
        <div className={`text-sm font-medium ${balance > 0 ? "text-destructive" : "text-primary"}`}>{balance > 0 ? `Balance ${balance.toLocaleString()}` : "Ready to check out"}</div>
      </div>
      <Button className="h-11" onClick={onOpen}>Open folio</Button>
    </li>
  );
}

function FolioDialog({ stayId, onClose }: { stayId: string; onClose: () => void }) {
  const { hotelStays, addFolioCharge, payFolio, checkOutGuest, grantLateCheckout, currentUser, store } = useStore();
  const stay = hotelStays.find((s) => s.id === stayId);
  const [label, setLabel] = useState(""); const [amt, setAmt] = useState(0);
  const [pay, setPay] = useState(0); const [tender, setTender] = useState<"cash" | "mobile">("cash"); const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  if (!stay) return null;
  const f = folio(stay); const cur = store?.currency ?? "TZS"; const sup = canManageHotel(currentUser?.staff_role);
  const out = (override: boolean) => { const r = checkOutGuest(stay.id, override); if (r.ok) onClose(); else setMsg(r.reason); };
  return (
    <div className="fixed inset-0 z-50 bg-foreground/60 grid place-items-end sm:place-items-center" onClick={onClose}>
      <div role="dialog" aria-label="Guest folio" className="bg-background w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div><h3 className="text-lg font-bold">Room {stay.room_no} · {stay.guest_name}</h3><p className="text-xs text-muted-foreground">{stay.phone} · ID {stay.id_number}{stay.email ? ` · ${stay.email}` : ""}{stay.status === "checked_out" ? " · Checked out" : ""}</p></div>
        <dl className="rounded-xl border divide-y text-sm">
          <Line k={`Room: ${f.nights} night(s) × ${stay.nightly_rate.toLocaleString()}`} v={f.room} />
          {stay.charges.map((c) => <Line key={c.id} k={c.label} v={c.amount} />)}
          {stay.payments.map((p) => <Line key={p.id} k={`Paid · ${p.tender === "mobile" ? "Mobile/Lipa" : "Cash"}${p.reference ? ` ${p.reference}` : ""}`} v={-p.amount} />)}
          <div className="flex justify-between p-3 font-bold"><dt>Balance</dt><dd>{cur} {f.balance.toLocaleString()}</dd></div>
        </dl>
        {stay.status === "checked_in" && <>
          <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
            <Input aria-label="Charge description" placeholder="Charge e.g. Laundry" value={label} onChange={(e) => setLabel(e.target.value)} className="h-11" />
            <Input aria-label="Charge amount" type="number" min={0} inputMode="numeric" value={amt || ""} onChange={(e) => setAmt(Number(e.target.value) || 0)} className="h-11" />
            <Button variant="outline" className="h-11" onClick={() => { const r = addFolioCharge(stay.id, label, amt); setMsg(r.ok ? "Charge added" : r.reason); if (r.ok) { setLabel(""); setAmt(0); } }}>Add</Button>
          </div>
          {f.balance > 0 && <div className="space-y-2 rounded-xl border p-3">
            <div className="font-medium text-sm">Take payment</div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant={tender === "cash" ? "default" : "outline"} className="h-11" onClick={() => setTender("cash")}>Cash</Button>
              <Button variant={tender === "mobile" ? "default" : "outline"} className="h-11" onClick={() => setTender("mobile")}>Mobile / Lipa</Button>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <Input aria-label="Payment amount" type="number" min={0} inputMode="numeric" value={pay || ""} placeholder={String(f.balance)} onChange={(e) => setPay(Number(e.target.value) || 0)} className="h-11" />
              <Button variant="outline" className="h-11" onClick={() => setPay(f.balance)}>Full</Button>
            </div>
            {tender === "mobile" && <Input aria-label="Payment reference" placeholder="Lipa / mobile reference" value={ref} onChange={(e) => setRef(e.target.value)} className="h-11" />}
            <Button className="w-full h-11" onClick={() => { const r = payFolio(stay.id, pay || f.balance, tender, ref); setMsg(r.ok ? "Payment recorded" : r.reason); if (r.ok) { setPay(0); setRef(""); } }}>Record payment</Button>
          </div>}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button className="h-12" disabled={f.balance > 0} onClick={() => out(false)}>Check out</Button>
            {sup && <Button variant="outline" className="h-12" onClick={() => { const r = grantLateCheckout(stay.id, 3); setMsg(r.ok ? "Late check-out allowed for 3 hours" : r.reason); }}>Allow late check-out</Button>}
            {sup && f.balance > 0 && <Button variant="destructive" className="h-12 sm:col-span-2" onClick={() => out(true)}>Force check-out with balance (supervisor)</Button>}
          </div>
        </>}
        {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
        <Button variant="ghost" className="w-full" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}
function Line({ k, v }: { k: string; v: number }) { return <div className="flex justify-between gap-3 p-3"><dt className="min-w-0 truncate">{k}</dt><dd className="shrink-0">{v.toLocaleString()}</dd></div>; }

function MembersTab() {
  const { membershipPackages, members, saveMembershipPackage, sellMembership, currentUser, store } = useStore();
  const sup = canManageHotel(currentUser?.staff_role); const cur = store?.currency ?? "TZS";
  const [p, setP] = useState({ name: "", price: 0, validity_days: 30, discount_percent: 0, perks: "" });
  const [m, setM] = useState({ full_name: "", phone: "", id_number: "", package_id: "", tender: "cash" as "cash" | "mobile", reference: "" });
  const [q, setQ] = useState(""); const [msg, setMsg] = useState("");
  const now = Date.now();
  const found = q.trim() ? activeMembership(members, q) : null;
  const pkgName = (id: string) => membershipPackages.find((x) => x.id === id)?.name ?? "—";
  const active = membershipPackages.filter((x) => x.active);
  return (
    <div className="grid gap-4 lg:grid-cols-2 mt-3">
      <section className="bg-surface border rounded-2xl p-4 space-y-3">
        <h2 className="font-bold">Check a member</h2>
        <Input aria-label="Member phone" type="tel" placeholder="Phone number" value={q} onChange={(e) => setQ(e.target.value)} className="h-12" />
        {q.trim() && (found ? <p className="text-sm rounded-lg bg-primary/10 text-primary p-3"><b>{found.full_name}</b> · {pkgName(found.package_id)} · {membershipPackages.find((x) => x.id === found.package_id)?.discount_percent ?? 0}% off · until {new Date(found.expires_at).toLocaleDateString()}</p> : <p className="text-sm text-muted-foreground">No active membership for this phone.</p>)}
        <h2 className="font-bold pt-2">Sell or renew</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input aria-label="Member name" placeholder="Full name" value={m.full_name} onChange={(e) => setM({ ...m, full_name: e.target.value })} className="h-12" />
          <Input aria-label="Member phone number" type="tel" placeholder="Phone" value={m.phone} onChange={(e) => setM({ ...m, phone: e.target.value })} className="h-12" />
          <Input aria-label="Member ID number" placeholder="ID number (optional)" value={m.id_number} onChange={(e) => setM({ ...m, id_number: e.target.value })} className="h-12" />
          <select aria-label="Package" value={m.package_id} onChange={(e) => setM({ ...m, package_id: e.target.value })} className="h-12 rounded-md border bg-background px-3"><option value="">{active.length ? "Choose package…" : "No packages yet"}</option>{active.map((x) => <option key={x.id} value={x.id}>{x.name} · {cur} {x.price.toLocaleString()}</option>)}</select>
          <select aria-label="Payment method" value={m.tender} onChange={(e) => setM({ ...m, tender: e.target.value as "cash" | "mobile" })} className="h-12 rounded-md border bg-background px-3"><option value="cash">Cash</option><option value="mobile">Mobile / Lipa</option></select>
          {m.tender === "mobile" && <Input aria-label="Membership payment reference" placeholder="Reference" value={m.reference} onChange={(e) => setM({ ...m, reference: e.target.value })} className="h-12" />}
        </div>
        <Button className="w-full h-12" onClick={() => { const r = sellMembership(m); setMsg(r.ok ? "Membership saved" : r.reason); if (r.ok) setM({ ...m, full_name: "", phone: "", id_number: "", reference: "" }); }}>Sell membership</Button>
        {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
      </section>
      <section className="bg-surface border rounded-2xl p-4 space-y-3">
        <h2 className="font-bold">Packages</h2>
        <ul className="divide-y rounded-xl border">{membershipPackages.length === 0 && <li className="p-3 text-sm text-muted-foreground">No packages yet.</li>}{membershipPackages.map((x) => <li key={x.id} className="p-3 text-sm"><div className="font-medium">{x.name}{!x.active && " (off)"}</div><div className="text-xs text-muted-foreground">{cur} {x.price.toLocaleString()} · {x.validity_days} days · {x.discount_percent}% off{x.perks ? ` · ${x.perks}` : ""}</div></li>)}</ul>
        {sup && <div className="grid gap-2 sm:grid-cols-2">
          <Input aria-label="Package name" placeholder="e.g. Gym monthly" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className="h-12" />
          <Input aria-label="Package price" type="number" min={0} inputMode="numeric" placeholder="Price" value={p.price || ""} onChange={(e) => setP({ ...p, price: Number(e.target.value) || 0 })} className="h-12" />
          <Input aria-label="Days valid" type="number" min={1} inputMode="numeric" placeholder="Days valid" value={p.validity_days || ""} onChange={(e) => setP({ ...p, validity_days: Number(e.target.value) || 0 })} className="h-12" />
          <Input aria-label="Discount percent" type="number" min={0} max={100} inputMode="decimal" placeholder="Food & drink discount %" value={p.discount_percent || ""} onChange={(e) => setP({ ...p, discount_percent: Number(e.target.value) || 0 })} className="h-12" />
          <Input aria-label="Perks" placeholder="Perks e.g. pool, gym" value={p.perks} onChange={(e) => setP({ ...p, perks: e.target.value })} className="h-12 sm:col-span-2" />
          <Button className="h-12 sm:col-span-2" onClick={() => { const r = saveMembershipPackage({ ...p, active: true }); setMsg(r.ok ? "Package saved" : r.reason); if (r.ok) setP({ name: "", price: 0, validity_days: 30, discount_percent: 0, perks: "" }); }}>Add package</Button>
        </div>}
        <h2 className="font-bold pt-2">Members ({members.length})</h2>
        <ul className="divide-y rounded-xl border max-h-80 overflow-y-auto">{members.length === 0 && <li className="p-3 text-sm text-muted-foreground">No members yet.</li>}{members.map((x) => <li key={x.id} className="p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-sm"><div className="min-w-0"><div className="font-medium truncate">{x.full_name}</div><div className="text-xs text-muted-foreground truncate">{x.phone} · {pkgName(x.package_id)}</div></div><span className={`text-xs self-center ${x.expires_at > now ? "text-primary" : "text-destructive"}`}>{x.expires_at > now ? `to ${new Date(x.expires_at).toLocaleDateString()}` : "Expired"}</span></li>)}</ul>
      </section>
    </div>
  );
}
