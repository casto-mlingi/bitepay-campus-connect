import { useMemo, useState } from "react";
import { BedDouble, Building2, LogIn, Sparkles, Wrench } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { GuestRegisterForm } from "./guest-register-form";
import { FolioDialog, PaidBadge } from "./folio-dialog";
import { bookingStatus, buildingOf, canManageHotel, departuresDue, folio, type HotelRoom, type RoomStatus } from "@/lib/hotel";

const LOOK: Record<RoomStatus, { label: string; bar: string; card: string }> = {
  available: { label: "Available", bar: "bg-success", card: "border-success/40 hover:border-success" },
  occupied: { label: "Occupied", bar: "bg-primary", card: "border-primary/40 hover:border-primary" },
  cleaning: { label: "Needs cleaning", bar: "bg-warning", card: "border-warning/50" },
  maintenance: { label: "Maintenance", bar: "bg-muted-foreground/40", card: "border-border opacity-80" },
};

/** Room booking board inside the POS: check in, see what each guest owes, take payment and check out. */
export function PosRoomBoard({ onRoomService }: { onRoomService: (stayId: string) => void }) {
  const { hotelRooms, hotelStays, setRoomStatus, currentUser, store } = useStore();
  const manage = canManageHotel(currentUser?.staff_role);
  const cur = store?.currency ?? "TZS";
  const [building, setBuilding] = useState("all");
  const [checkIn, setCheckIn] = useState<HotelRoom | null>(null);
  const [openStay, setOpenStay] = useState<string | null>(null);
  const buildings = useMemo(() => Array.from(new Set(hotelRooms.map((r) => buildingOf(r)))).sort(), [hotelRooms]);
  const shown = hotelRooms.filter((r) => building === "all" || buildingOf(r) === building);
  const count = (s: RoomStatus) => shown.filter((r) => r.status === s).length;
  const due = departuresDue(hotelStays);
  const dueIds = new Set(due.map((d) => d.stay.id));
  const stayFor = (roomId: string) => hotelStays.find((s) => s.room_id === roomId && s.status === "checked_in");
  const tiles: [string, number, string][] = [["Available", count("available"), "text-success"], ["Occupied", count("occupied"), "text-primary"], ["Needs cleaning", count("cleaning"), "text-foreground"], ["Leaving today", due.length, "text-destructive"]];

  return (
    <div className="mt-3 space-y-3 min-w-0">
      <div className="grid grid-cols-4 gap-2">
        {tiles.map(([label, n, cls]) => <div key={label} className="min-w-0 rounded-xl border bg-surface px-2 py-2.5 text-center"><div data-no-translate className={`text-2xl font-bold leading-none ${cls}`}>{n}</div><div className="mt-1 text-[11px] sm:text-xs text-muted-foreground leading-tight">{label}</div></div>)}
      </div>
      {buildings.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Building">
        {["all", ...buildings].map((b) => <button key={b} type="button" aria-pressed={building === b} onClick={() => setBuilding(b)} className={`h-10 px-4 rounded-full text-sm font-semibold whitespace-nowrap border inline-flex items-center gap-1.5 ${building === b ? "bg-foreground text-background border-foreground" : "bg-surface border-border"}`}>{b === "all" ? "All buildings" : <><Building2 className="w-3.5 h-3.5" /><span>{b}</span></>}</button>)}
      </div>}
      {hotelRooms.length === 0 && <p className="rounded-xl border bg-surface p-4 text-sm text-muted-foreground">No rooms yet. Add rooms under Rooms in the top menu.</p>}
      <div className="grid grid-cols-2 min-[480px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
        {shown.map((r) => {
          const s = stayFor(r.id); const look = LOOK[r.status];
          const head = (
            <>
              <span className={`absolute inset-x-0 top-0 h-1.5 ${look.bar}`} />
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0"><span data-no-translate className="block text-2xl font-bold leading-none break-words">{r.room_no}</span><span data-no-translate className="mt-1 block text-xs text-muted-foreground break-words">{r.room_type}{r.building ? ` · ${r.building}` : ""}</span></span>
                <BedDouble className="w-5 h-5 shrink-0 text-muted-foreground" />
              </span>
            </>
          );
          const base = `relative overflow-hidden min-w-0 rounded-2xl border-2 bg-surface p-3 pt-4 text-left flex flex-col gap-2 ${look.card}`;
          if (s) {
            const f = folio(s); const night = Math.min(f.nights, Math.max(1, Math.ceil((Date.now() - s.check_in_at) / 86_400_000)));
            return (
              <button key={r.id} type="button" onClick={() => setOpenStay(s.id)} aria-label={`Open room bill for room ${r.room_no}`} className={`${base} transition active:scale-[0.98]`}>
                {head}
                <span data-no-translate className="font-semibold text-sm leading-tight break-words">{s.guest_name}</span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span>Night</span><span data-no-translate>{night} / {f.nights}</span>{dueIds.has(s.id) && <span className="rounded-full bg-destructive/10 text-destructive px-2 py-0.5 font-semibold">Leaving today</span>}</span>
                <span className="mt-auto flex flex-wrap items-center justify-between gap-1.5">
                  <PaidBadge status={bookingStatus(s)} />
                  {f.balance > 0 && <span data-no-translate className="text-sm font-bold text-destructive">{f.balance.toLocaleString()}</span>}
                </span>
              </button>
            );
          }
          if (r.status === "available") return (
            <button key={r.id} type="button" onClick={() => setCheckIn(r)} aria-label={`Check in to room ${r.room_no}`} className={`${base} transition active:scale-[0.98]`}>
              {head}
              <span className="text-xs text-muted-foreground"><span data-no-translate className="font-bold text-sm text-foreground">{cur} {r.nightly_rate.toLocaleString()}</span> <span>per night</span></span>
              <span className="mt-auto inline-flex items-center justify-center gap-1.5 min-h-10 rounded-lg bg-success text-success-foreground text-sm font-semibold"><LogIn className="w-4 h-4" />Check in</span>
            </button>
          );
          return (
            <div key={r.id} className={base}>
              {head}
              <span className="inline-flex items-center gap-1.5 text-xs font-medium">{r.status === "cleaning" ? <Sparkles className="w-3.5 h-3.5" /> : <Wrench className="w-3.5 h-3.5" />}{look.label}</span>
              {(r.status === "cleaning" || manage) && <Button size="sm" variant="outline" className="mt-auto w-full min-h-10 h-auto text-xs whitespace-normal" onClick={() => setRoomStatus(r.id, "available")}>Mark ready</Button>}
            </div>
          );
        })}
      </div>
      {checkIn && (
        <Dialog open onOpenChange={(o) => { if (!o) setCheckIn(null); }}>
          <DialogContent className="w-[calc(100%-1.5rem)] sm:max-w-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl p-4 sm:p-6 data-[state=open]:animate-none data-[state=closed]:animate-none">
            <div className="pr-8 min-w-0"><DialogTitle className="text-lg font-bold"><span>Check in</span> · <span>Room</span> <span data-no-translate>{checkIn.room_no}</span></DialogTitle><DialogDescription className="text-xs mt-1"><span data-no-translate>{[checkIn.building, checkIn.room_type, `${cur} ${checkIn.nightly_rate.toLocaleString()}`].filter(Boolean).join(" · ")}</span> <span>per night</span></DialogDescription></div>
            <GuestRegisterForm roomId={checkIn.id} />
            <Button variant="ghost" className="w-full min-h-11" onClick={() => setCheckIn(null)}>Close</Button>
          </DialogContent>
        </Dialog>
      )}
      {openStay && <FolioDialog stayId={openStay} onClose={() => setOpenStay(null)} onRoomService={() => { const id = openStay; setOpenStay(null); onRoomService(id); }} />}
    </div>
  );
}
