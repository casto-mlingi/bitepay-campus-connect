import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { BedDouble, LogOut, UserPlus, Crown, Plus, Clock, MonitorSmartphone, Building2, Pencil, ContactRound } from "lucide-react";
import { useStore, type HotelStay } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { AccessDenied } from "@/components/access-denied";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FolioDialog } from "@/components/hotel/folio-dialog";
import { HotelField } from "@/components/hotel/form-field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GuestRegisterForm } from "@/components/hotel/guest-register-form";
import { GuestRegisterTab } from "@/components/hotel/guest-register-tab";
import type { GuestPeriod } from "@/lib/guest-register";
import { canCheckOut, canManageHotel, departuresDue, folio, hasRooms, activeMembership, buildingStats, buildingOf, DAY, type RoomStatus } from "@/lib/hotel";

const TABS = ["rooms", "departures", "register", "guests", "members", "buildings"] as const;
const GUEST_PERIODS: readonly string[] = ["today", "week", "month", "all"];
const PERIODS = [7, 30, 90] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/hotel")({
  validateSearch: (s: Record<string, unknown>): { tab: Tab; days?: number; q?: string; period?: GuestPeriod } => ({ tab: (TABS as readonly string[]).includes(String(s["tab"])) ? (s["tab"] as Tab) : "rooms", ...((PERIODS as readonly number[]).includes(Number(s["days"])) ? { days: Number(s["days"]) } : {}), ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"].slice(0, 60) } : {}), ...(GUEST_PERIODS.includes(String(s["period"])) ? { period: s["period"] as GuestPeriod } : {}) }),
  component: HotelPage,
  head: () => ({ meta: [
    { title: "Rooms & guests — BitePay Staff" },
    { name: "description", content: "Room board, guest check-in with NIDA card scan, guest register, departures queue and membership packages." },
    { property: "og:title", content: "Rooms & guests — BitePay Staff" },
    { property: "og:description", content: "Run hotel rooms, guest folios, check-outs and memberships." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

const STATUS: Record<RoomStatus, { label: string; cls: string }> = {
  available: { label: "Available", cls: "bg-success/10 text-foreground border-success/30" },
  occupied: { label: "Occupied", cls: "bg-primary/10 text-foreground border-primary/30" },
  cleaning: { label: "Needs cleaning", cls: "bg-warning/10 text-foreground border-warning/30" },
  maintenance: { label: "Maintenance", cls: "bg-muted text-muted-foreground border-border" },
};

function HotelPage() {
  const { currentUser, sessionReady, store } = useStore();
  const navigate = useNavigate();
  const { tab, days, q, period } = Route.useSearch();
  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [currentUser, sessionReady, navigate]);
  if (!currentUser || currentUser.role !== "staff") return null;
  if (!hasRooms(store?.business_type)) return <StaffShell active="hotel"><AccessDenied feature="Rooms & guests (hotel business type)" /></StaffShell>;
  if (!canCheckOut(currentUser.staff_role)) return <StaffShell active="hotel"><AccessDenied feature="Rooms & guests" /></StaffShell>;
  const manage = canManageHotel(currentUser.staff_role);

  return (
    <StaffShell active="hotel">
      <div className="min-w-0 space-y-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0"><h1 className="text-xl sm:text-2xl font-bold truncate">Rooms & guests</h1><p className="text-sm text-muted-foreground">Check-ins, folios, departures and memberships</p></div>
          <Button asChild variant="outline" className="h-11 shrink-0"><Link to="/guest-register" aria-label="Guest kiosk" title="Guest kiosk"><MonitorSmartphone className="w-4 h-4" /><span className="hidden sm:inline">Guest kiosk</span></Link></Button>
        </div>
        <Tabs value={tab} onValueChange={(v) => navigate({ to: "/hotel", search: { tab: v as Tab } })}>
          <TabsList className={`w-full grid h-auto gap-1 grid-cols-3 ${manage ? "sm:grid-cols-6" : "sm:grid-cols-5"}`}>
            <TabsTrigger value="rooms" className="min-w-0 min-h-14 sm:min-h-12 px-1 py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm whitespace-normal leading-tight"><BedDouble className="w-4 h-4" />Rooms</TabsTrigger>
            <TabsTrigger value="departures" className="min-w-0 min-h-14 sm:min-h-12 px-1 py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm whitespace-normal leading-tight"><LogOut className="w-4 h-4" />Check-outs</TabsTrigger>
            <TabsTrigger value="register" className="min-w-0 min-h-14 sm:min-h-12 px-1 py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm whitespace-normal leading-tight"><UserPlus className="w-4 h-4" />Check-in</TabsTrigger>
            <TabsTrigger value="guests" className="min-w-0 min-h-14 sm:min-h-12 px-1 py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm whitespace-normal leading-tight"><ContactRound className="w-4 h-4" />Guests</TabsTrigger>
            <TabsTrigger value="members" className="min-w-0 min-h-14 sm:min-h-12 px-1 py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm whitespace-normal leading-tight"><Crown className="w-4 h-4" />Members</TabsTrigger>
            {manage && <TabsTrigger value="buildings" className="min-w-0 min-h-14 sm:min-h-12 px-1 py-2 flex-col sm:flex-row gap-1 text-xs sm:text-sm whitespace-normal leading-tight"><Building2 className="w-4 h-4" />Buildings</TabsTrigger>}
          </TabsList>
          <TabsContent value="rooms"><RoomsTab /></TabsContent>
          <TabsContent value="departures"><DeparturesTab /></TabsContent>
          <TabsContent value="register"><section className="max-w-3xl py-3 sm:py-5"><h2 className="text-lg font-semibold mb-4">Guest details</h2><GuestRegisterForm /></section></TabsContent>
          <TabsContent value="guests"><GuestRegisterTab q={q ?? ""} period={period ?? "month"} onScan={() => navigate({ to: "/hotel", search: { tab: "register" } })} onFilter={(f) => navigate({ to: "/hotel", replace: true, search: { tab: "guests", period: f.period, ...(f.q ? { q: f.q } : {}) } })} /></TabsContent>
          <TabsContent value="members"><MembersTab /></TabsContent>
          {manage && <TabsContent value="buildings"><BuildingsTab days={days ?? 30} onDays={(d) => navigate({ to: "/hotel", search: { tab: "buildings", days: d } })} /></TabsContent>}
        </Tabs>
      </div>
    </StaffShell>
  );
}

function RoomsTab() {
  const { hotelRooms, hotelStays, saveRoom, setRoomStatus, currentUser } = useStore();
  const manage = canManageHotel(currentUser?.staff_role);
  const [no, setNo] = useState(""); const [type, setType] = useState("Standard"); const [rate, setRate] = useState(0); const [msg, setMsg] = useState("");
  const [place, setPlace] = useState(""); const [editId, setEditId] = useState<string | null>(null);
  const places = useMemo(() => Array.from(new Set(hotelRooms.map((r) => r.building).filter((b): b is string => !!b))).sort(), [hotelRooms]);
  const [open, setOpen] = useState<HotelStay | null>(null);
  const counts = useMemo(() => hotelRooms.reduce<Record<string, number>>((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {}), [hotelRooms]);
  const stayFor = (roomId: string) => hotelStays.find((s) => s.room_id === roomId && s.status === "checked_in");
  return (
    <div className="space-y-4 mt-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(Object.keys(STATUS) as RoomStatus[]).map((k) => <div key={k} className="min-w-0 border-b px-2 sm:px-3 py-3"><div className="text-2xl font-bold">{counts[k] ?? 0}</div><div className="text-xs text-muted-foreground">{STATUS[k].label}</div></div>)}
      </div>
      {hotelRooms.length === 0 && <p className="text-sm text-muted-foreground bg-surface border rounded-xl p-4">No rooms yet. {manage ? "Add your rooms below." : "Ask a supervisor to add rooms."}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
        {hotelRooms.map((r) => {
          const s = stayFor(r.id); const bal = s ? folio(s).balance : 0;
          return (
            <div key={r.id} className={`min-w-0 rounded-lg border p-3 space-y-2 ${STATUS[r.status].cls}`}>
              <div className="min-w-0"><span className="block text-lg font-bold break-words">{r.room_no}</span><span data-no-translate className="block text-xs text-muted-foreground break-words">{r.room_type}{r.building ? ` · ${r.building}` : ""}</span></div>
              <div className="text-xs">{STATUS[r.status].label}</div>
              {s ? <Button variant="ghost" type="button" onClick={() => setOpen(s)} aria-label={`Open folio for ${s.guest_name}`} className="w-full h-auto min-h-12 flex-col items-start text-left text-xs bg-background/70 rounded-md p-2 min-w-0 whitespace-normal"><span data-no-translate className="font-medium break-words text-left">{s.guest_name}</span><span className="break-words">{bal > 0 ? `Owes ${bal.toLocaleString()}` : "Paid up"}</span></Button>
                : r.status === "cleaning" || r.status === "maintenance" ? <Button size="sm" variant="outline" className="w-full min-h-11 h-auto text-xs whitespace-normal" onClick={() => setRoomStatus(r.id, "available")}>Mark ready</Button>
                : manage ? <Button size="sm" variant="ghost" className="w-full min-h-11 h-auto text-xs whitespace-normal" onClick={() => setRoomStatus(r.id, "maintenance")}>Maintenance</Button> : null}
              {manage && <Button size="sm" variant="ghost" className="w-full min-h-11 h-auto text-xs whitespace-normal" aria-label={`Edit room ${r.room_no}`} onClick={() => { setEditId(r.id); setNo(r.room_no); setType(r.room_type); setRate(r.nightly_rate); setPlace(r.building ?? ""); setMsg(""); }}><Pencil className="w-3.5 h-3.5" />Edit</Button>}
            </div>
          );
        })}
      </div>
      {manage && <div className="border-t pt-5 space-y-3">
        <h2 className="font-bold">{editId ? "Edit room" : "Add a room"}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <HotelField label="Building name"><Input aria-label="Building name" list="hotel-buildings" placeholder="e.g. Block A" value={place} onChange={(e) => setPlace(e.target.value)} className="h-12" /><datalist id="hotel-buildings">{places.map((b) => <option key={b} value={b} />)}</datalist></HotelField>
          <HotelField label="Room number"><Input aria-label="Room number" placeholder="Room no. e.g. 101" value={no} onChange={(e) => setNo(e.target.value)} className="h-12" /></HotelField>
          <HotelField label="Room type"><Input aria-label="Room type" placeholder="Type" value={type} onChange={(e) => setType(e.target.value)} className="h-12" /></HotelField>
          <HotelField label="Nightly rate"><Input aria-label="Nightly rate" type="number" min={0} inputMode="numeric" placeholder="Rate per night" value={rate || ""} onChange={(e) => setRate(Math.max(0, Number(e.target.value) || 0))} className="h-12" /></HotelField>
        </div>
        <div className="grid gap-2 sm:grid-cols-[auto_auto_minmax(0,1fr)] items-center">
          <Button className="h-12" onClick={() => { const r = saveRoom({ ...(editId ? { id: editId } : {}), room_no: no, room_type: type, building: place, nightly_rate: rate }); setMsg(r.ok ? "Room saved" : r.reason); if (r.ok) { setNo(""); setEditId(null); } }}><Plus className="w-4 h-4" />{editId ? "Save room" : "Add room"}</Button>
          {editId && <Button variant="ghost" className="h-12" onClick={() => { setEditId(null); setNo(""); setMsg(""); }}>Cancel</Button>}
          {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
        </div>
        <p className="text-xs text-muted-foreground">The building name lets you compare which building brings in the most guests and money.</p>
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
      <section className="min-w-0 py-3 sm:py-4">
        <h2 className="font-bold mb-3">Due to check out today ({due.length})</h2>
        {due.length === 0 ? <p className="text-sm text-muted-foreground">No departures due today.</p> : <ul className="space-y-2">{due.map((d) => <StayRow key={d.stay.id} stay={d.stay} balance={d.balance} overdue={d.overdue} onOpen={() => setOpen(d.stay.id)} />)}</ul>}
      </section>
      <section className="min-w-0 py-3 sm:py-4">
        <h2 className="font-bold mb-3">Other guests in house ({inHouse.length})</h2>
        {inHouse.length === 0 ? <p className="text-sm text-muted-foreground">No other guests.</p> : <ul className="space-y-2">{inHouse.map((s) => <StayRow key={s.id} stay={s} balance={folio(s).balance} overdue={false} onOpen={() => setOpen(s.id)} />)}</ul>}
      </section>
      {open && <FolioDialog stayId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function StayRow({ stay, balance, overdue, onOpen }: { stay: HotelStay; balance: number; overdue: boolean; onOpen: () => void }) {
  return (
    <li className="grid grid-cols-1 min-[480px]:grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border bg-surface p-3">
      <div className="min-w-0">
        <div className="font-semibold break-words">Room {stay.room_no} · {stay.guest_name}</div>
        <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3"><span><Clock className="inline w-3 h-3" /> {new Date(stay.expected_check_out_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>{overdue && <span className="text-destructive font-medium">Overdue</span>}{stay.late_checkout_until && <span>Late check-out allowed</span>}</div>
        <div className={`text-sm font-medium ${balance > 0 ? "text-destructive" : "text-primary"}`}>{balance > 0 ? `Balance ${balance.toLocaleString()}` : "Ready to check out"}</div>
      </div>
      <Button className="h-11 w-full min-[480px]:w-auto" onClick={onOpen}>Open folio</Button>
    </li>
  );
}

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
    <div className="grid gap-6 lg:grid-cols-2 mt-3 min-w-0">
      <section className="min-w-0 py-4 space-y-4">
        <h2 className="font-bold">Check a member</h2>
        <HotelField label="Member phone"><Input aria-label="Member phone" type="tel" placeholder="Phone number" value={q} onChange={(e) => setQ(e.target.value)} className="h-12" /></HotelField>
        {q.trim() && (found ? <p className="text-sm rounded-lg bg-primary/10 text-primary p-3"><b>{found.full_name}</b> · {pkgName(found.package_id)} · {membershipPackages.find((x) => x.id === found.package_id)?.discount_percent ?? 0}% off · until {new Date(found.expires_at).toLocaleDateString()}</p> : <p className="text-sm text-muted-foreground">No active membership for this phone.</p>)}
        <h2 className="font-bold pt-2">Sell or renew</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <HotelField label="Member name"><Input aria-label="Member name" placeholder="Full name" value={m.full_name} onChange={(e) => setM({ ...m, full_name: e.target.value })} className="h-12" /></HotelField>
          <HotelField label="Member phone number"><Input aria-label="Member phone number" type="tel" placeholder="Phone" value={m.phone} onChange={(e) => setM({ ...m, phone: e.target.value })} className="h-12" /></HotelField>
          <HotelField label="Member ID number"><Input aria-label="Member ID number" placeholder="ID number (optional)" value={m.id_number} onChange={(e) => setM({ ...m, id_number: e.target.value })} className="h-12" /></HotelField>
          <HotelField label="Package"><select aria-label="Package" value={m.package_id} onChange={(e) => setM({ ...m, package_id: e.target.value })} className="min-w-0 w-full h-12 rounded-md border bg-background px-3"><option value="">{active.length ? "Choose package…" : "No packages yet"}</option>{active.map((x) => <option key={x.id} value={x.id}>{x.name} · {cur} {x.price.toLocaleString()}</option>)}</select></HotelField>
          <HotelField label="Payment method"><select aria-label="Payment method" value={m.tender} onChange={(e) => setM({ ...m, tender: e.target.value as "cash" | "mobile" })} className="min-w-0 w-full h-12 rounded-md border bg-background px-3"><option value="cash">Cash</option><option value="mobile">Mobile / Lipa</option></select></HotelField>
          {m.tender === "mobile" && <HotelField label="Membership payment reference"><Input aria-label="Membership payment reference" placeholder="Reference" value={m.reference} onChange={(e) => setM({ ...m, reference: e.target.value })} className="h-12" /></HotelField>}
        </div>
        <Button className="w-full h-12" onClick={() => { const r = sellMembership(m); setMsg(r.ok ? "Membership saved" : r.reason); if (r.ok) setM({ ...m, full_name: "", phone: "", id_number: "", reference: "" }); }}>Sell membership</Button>
        {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
      </section>
      <section className="min-w-0 py-4 space-y-4">
        <h2 className="font-bold">Packages</h2>
        <ul className="divide-y rounded-xl border">{membershipPackages.length === 0 && <li className="p-3 text-sm text-muted-foreground">No packages yet.</li>}{membershipPackages.map((x) => <li key={x.id} className="p-3 text-sm break-words"><div className="font-medium">{x.name}{!x.active && " (off)"}</div><div className="text-xs text-muted-foreground">{cur} {x.price.toLocaleString()} · {x.validity_days} days · {x.discount_percent}% off{x.perks ? ` · ${x.perks}` : ""}</div></li>)}</ul>
        {sup && <div className="grid gap-2 sm:grid-cols-2">
          <HotelField label="Package name"><Input aria-label="Package name" placeholder="e.g. Gym monthly" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className="h-12" /></HotelField>
          <HotelField label="Package price"><Input aria-label="Package price" type="number" min={0} inputMode="numeric" placeholder="Price" value={p.price || ""} onChange={(e) => setP({ ...p, price: Number(e.target.value) || 0 })} className="h-12" /></HotelField>
          <HotelField label="Days valid"><Input aria-label="Days valid" type="number" min={1} inputMode="numeric" placeholder="Days valid" value={p.validity_days || ""} onChange={(e) => setP({ ...p, validity_days: Number(e.target.value) || 0 })} className="h-12" /></HotelField>
          <HotelField label="Discount percent"><Input aria-label="Discount percent" type="number" min={0} max={100} inputMode="decimal" placeholder="Food & drink discount %" value={p.discount_percent || ""} onChange={(e) => setP({ ...p, discount_percent: Number(e.target.value) || 0 })} className="h-12" /></HotelField>
          <HotelField label="Perks" className="sm:col-span-2"><Input aria-label="Perks" placeholder="Perks e.g. pool, gym" value={p.perks} onChange={(e) => setP({ ...p, perks: e.target.value })} className="h-12" /></HotelField>
          <Button className="h-12 sm:col-span-2" onClick={() => { const r = saveMembershipPackage({ ...p, active: true }); setMsg(r.ok ? "Package saved" : r.reason); if (r.ok) setP({ name: "", price: 0, validity_days: 30, discount_percent: 0, perks: "" }); }}>Add package</Button>
        </div>}
        <h2 className="font-bold pt-2">Members ({members.length})</h2>
        <ul className="divide-y rounded-xl border max-h-80 overflow-y-auto">{members.length === 0 && <li className="p-3 text-sm text-muted-foreground">No members yet.</li>}{members.map((x) => <li key={x.id} className="p-3 grid grid-cols-1 min-[480px]:grid-cols-[minmax(0,1fr)_auto] gap-2 text-sm"><div className="min-w-0"><div className="font-medium break-words">{x.full_name}</div><div className="text-xs text-muted-foreground break-words">{x.phone} · {pkgName(x.package_id)}</div></div><span className={`text-xs self-center ${x.expires_at > now ? "text-primary" : "text-destructive"}`}>{x.expires_at > now ? `to ${new Date(x.expires_at).toLocaleDateString()}` : "Expired"}</span></li>)}</ul>
      </section>
    </div>
  );
}

function BuildingsTab({ days, onDays }: { days: number; onDays: (d: number) => void }) {
  const { hotelRooms, hotelStays, store } = useStore();
  const cur = store?.currency ?? "TZS";
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => buildingStats(hotelRooms, hotelStays, now - days * DAY, now), [hotelRooms, hotelStays, days, now]);
  const top = Math.max(1, ...rows.map((r) => r.collected));
  const unnamed = hotelRooms.filter((r) => !r.building).length;
  return (
    <div className="mt-3 space-y-4 min-w-0">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0"><h2 className="font-bold">Compare buildings</h2><p className="text-sm text-muted-foreground">Guests, nights and money for stays that began in this period.</p></div>
        <div className="grid grid-cols-3 gap-1 p-1 bg-muted rounded-xl" role="group" aria-label="Period">{PERIODS.map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => onDays(d)} className={`h-10 px-3 rounded-lg text-sm font-semibold ${days === d ? "bg-background shadow-sm" : "text-muted-foreground"}`}><span data-no-translate>{d}</span> <span>days</span></button>)}</div>
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground bg-surface border rounded-xl p-4">No rooms yet.</p>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {rows.map((r, i) => (
          <li key={r.building} className={`min-w-0 rounded-2xl border-2 bg-surface p-4 space-y-3 ${i === 0 && r.stays > 0 ? "border-primary" : "border-border"}`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <div className="min-w-0 flex items-center gap-2"><Building2 className="w-5 h-5 shrink-0 text-primary" /><span className="font-bold text-lg truncate">{r.building === buildingOf(null) ? r.building : <span data-no-translate>{r.building}</span>}</span></div>
              {i === 0 && r.stays > 0 && rows.length > 1 && <span className="shrink-0 rounded-full bg-primary text-primary-foreground text-xs font-bold px-2.5 py-1">Busiest</span>}
            </div>
            <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${Math.round((r.collected / top) * 100)}%` }} /></div>
            <dl className="grid grid-cols-2 min-[480px]:grid-cols-3 gap-2 text-sm">
              <Stat k="Guests checked in" v={String(r.stays)} />
              <Stat k="Nights sold" v={String(r.nights)} />
              <Stat k="Rooms in use now" v={`${r.occupied} / ${r.rooms} (${r.occupancy}%)`} />
              <Stat k="Money collected" v={`${cur} ${r.collected.toLocaleString()}`} />
              <Stat k="Total billed" v={`${cur} ${r.billed.toLocaleString()}`} />
              <Stat k="Still owed" v={`${cur} ${Math.max(0, r.billed - r.collected).toLocaleString()}`} />
            </dl>
          </li>
        ))}
      </ul>
      {unnamed > 0 && <p className="text-sm rounded-lg border border-warning/40 bg-warning/10 p-3"><b data-no-translate>{unnamed}</b> <span>room(s) have no building name yet. Open Rooms, tap Edit on each room and add its building.</span></p>}
    </div>
  );
}
function Stat({ k, v }: { k: string; v: string }) { return <div className="min-w-0 rounded-lg bg-muted/60 p-2.5"><dt className="text-xs text-muted-foreground">{k}</dt><dd data-no-translate className="font-semibold break-words">{v}</dd></div>; }
