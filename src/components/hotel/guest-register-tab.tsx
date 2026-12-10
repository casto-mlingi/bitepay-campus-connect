import { useMemo, useState } from "react";
import { Eye, EyeOff, Search, ScanLine } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canManageHotel } from "@/lib/hotel";
import { guestRegisterStats, guestRows, maskId, type GuestPeriod } from "@/lib/guest-register";
import { readableDate, sexLabel } from "@/lib/nida-ocr";
import { DETAIL_LABELS } from "@/lib/id-docs";
import { HotelField } from "./form-field";

const PERIODS: { v: GuestPeriod; l: string }[] = [{ v: "today", l: "Today" }, { v: "week", l: "This week" }, { v: "month", l: "This month" }, { v: "all", l: "All" }];
const ID_LABEL: Record<string, string> = { nida: "NIDA", passport: "Passport", driving: "Driving licence", voter: "Voter ID", other: "ID" };

/** Smart Guest Registration: who was registered, when, in which room and by which staff member. ID numbers stay hidden unless a supervisor opens one. */
export function GuestRegisterTab({ q, period, onFilter, onScan }: { q: string; period: GuestPeriod; onFilter: (f: { q: string; period: GuestPeriod }) => void; onScan: () => void }) {
  const { hotelStays, currentUser } = useStore();
  const manage = canManageHotel(currentUser?.staff_role);
  const [now] = useState(() => Date.now());
  const [shown, setShown] = useState<string | null>(null);
  const stats = useMemo(() => guestRegisterStats(hotelStays, now), [hotelStays, now]);
  const rows = useMemo(() => guestRows(hotelStays, { q, period }, now), [hotelStays, q, period, now]);
  const kpis: [string, number][] = [["Guests registered", stats.guests], ["Registered today", stats.today], ["In the hotel now", stats.inHouse], ["Returning guests", stats.returning], ["Last 7 days", stats.week], ["Last 30 days", stats.month]];
  return (
    <div className="mt-3 space-y-4 min-w-0">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0"><h2 className="font-bold">Smart Guest Registration</h2><p className="text-sm text-muted-foreground">Every guest registered, who registered them and how often they return.</p></div>
        <Button className="h-12" onClick={onScan}><ScanLine className="w-4 h-4" />Scan ID document</Button>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {kpis.map(([k, v]) => <div key={k} className="min-w-0 rounded-lg bg-muted/60 p-3"><dd data-no-translate className="text-2xl font-bold">{v}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>)}
      </dl>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] items-end">
        <HotelField label="Search guests"><span className="relative block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input aria-label="Search guests" placeholder="Name, phone, room, registration or ID number" value={q} onChange={(e) => onFilter({ q: e.target.value, period })} className="h-12 pl-9" /></span></HotelField>
        <div className="grid grid-cols-4 gap-1 p-1 bg-muted rounded-xl" role="group" aria-label="Registration date">{PERIODS.map((p) => <button key={p.v} type="button" aria-pressed={period === p.v} onClick={() => onFilter({ q, period: p.v })} className={`min-h-10 px-2 rounded-lg text-xs sm:text-sm font-semibold leading-tight ${period === p.v ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{p.l}</button>)}</div>
      </div>
      <p className="text-sm text-muted-foreground"><b data-no-translate className="text-foreground">{rows.length}</b> <span>registrations shown</span></p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground bg-surface border rounded-xl p-4">No registrations match.</p> : <ul className="space-y-2">
        {rows.map(({ stay: s, ref, visit }) => (
          <li key={s.id} className="min-w-0 rounded-lg border bg-surface p-3 space-y-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <div className="min-w-0"><div data-no-translate className="font-semibold break-words">{s.guest_name}</div><div className="text-xs text-muted-foreground"><span>Room</span> <span data-no-translate>{s.room_no} · {new Date(s.check_in_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span></div></div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${s.status === "checked_in" ? "bg-primary/15 text-foreground" : "bg-muted text-muted-foreground"}`}>{s.status === "checked_in" ? "In the hotel" : "Checked out"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span><span className="text-muted-foreground">{ID_LABEL[s.id_type] ?? "ID"}</span> <b data-no-translate className="font-mono">{shown === s.id && manage ? s.id_number : maskId(s.id_number)}</b></span>
              {manage && <Button type="button" variant="ghost" size="sm" className="h-9 px-2" aria-label={shown === s.id ? `Hide ID number of ${s.guest_name}` : `Show ID number of ${s.guest_name}`} onClick={() => setShown(shown === s.id ? null : s.id)}>{shown === s.id ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}<span>{shown === s.id ? "Hide" : "Show"}</span></Button>}
              {visit > 1 && <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold"><span>Visit</span> <span data-no-translate>{visit}</span></span>}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
              <span><span>Registration number:</span> <span data-no-translate className="font-mono">{ref}</span></span>
              <span><span>Registered by:</span> <span data-no-translate>{s.registered_by ?? "—"}</span>{s.self_registered && <span> · Guest kiosk</span>}</span>
              {s.dob && <span><span>Born:</span> <span data-no-translate>{readableDate(s.dob)}</span></span>}
              {s.sex && <span>{sexLabel(s.sex)}</span>}
              {s.id_expiry && <span className={s.id_expiry < new Date(s.check_in_at).toISOString().slice(0, 10) ? "text-destructive font-medium" : ""}><span>ID expires:</span> <span data-no-translate>{readableDate(s.id_expiry)}</span></span>}
              {s.id_issue && <span><span>ID issued:</span> <span data-no-translate>{readableDate(s.id_issue)}</span></span>}
              {s.id_country && <span><span>Issuing country:</span> <span data-no-translate>{s.id_country}</span></span>}
              {s.nationality && <span><span>Nationality:</span> <span data-no-translate>{s.nationality}</span></span>}
              {s.residence && <span><span>Residence:</span> <span data-no-translate>{s.residence}</span></span>}
              {Object.entries(s.id_details ?? {}).map(([k, v]) => <span key={k}><span>{DETAIL_LABELS[k] ?? k}</span>: <span data-no-translate>{k === "identity_no" && !(shown === s.id && manage) ? maskId(v) : v}</span></span>)}
            </div>
          </li>
        ))}
      </ul>}
      <p className="text-xs text-muted-foreground">ID numbers show only their last four characters. Supervisors and owners can open a full number when they need it.</p>
    </div>
  );
}
