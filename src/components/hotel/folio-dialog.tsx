import { useEffect, useState } from "react";
import { BedDouble, CalendarClock, LogOut, Moon, UtensilsCrossed, Wallet } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { HotelField } from "./form-field";
import { maskId } from "@/lib/guest-register";
import { bookingStatus, canCheckOut, canManageHotel, folio, nightsCovered, type BookingStatus } from "@/lib/hotel";

const PAID: Record<BookingStatus, { label: string; cls: string }> = {
  paid: { label: "Paid", cls: "bg-success/15 text-foreground border-success/40" },
  part: { label: "Part paid", cls: "bg-warning/15 text-foreground border-warning/40" },
  unpaid: { label: "Not yet paid", cls: "bg-destructive/10 text-destructive border-destructive/30" },
};
export function PaidBadge({ status }: { status: BookingStatus }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${PAID[status].cls}`}>{PAID[status].label}</span>;
}
const when = (ms: number) => new Date(ms).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const phoneKey = (v: string) => v.replace(/\D/g, "").replace(/^0/, "255");

/** One guest's whole room bill: stay facts, everything owed, payment and check-out. */
export function FolioDialog({ stayId, onClose, onRoomService }: { stayId: string; onClose: () => void; onRoomService?: () => void }) {
  const { hotelStays, hotelRooms, profiles, addFolioCharge, payFolio, checkOutGuest, grantLateCheckout, currentUser, store } = useStore();
  const stay = hotelStays.find((s) => s.id === stayId);
  const [label, setLabel] = useState(""); const [amt, setAmt] = useState(0);
  const [pay, setPay] = useState(0); const [tender, setTender] = useState<"cash" | "mobile">("cash"); const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  const [leaving, setLeaving] = useState(false);
  const balance = stay ? folio(stay).balance : 0;
  const open = stay?.status === "checked_in";
  // "Pay & check out": the check-out runs once the payment shows on the bill.
  useEffect(() => {
    if (!leaving || !open || balance > 0) return;
    setLeaving(false);
    const r = checkOutGuest(stayId);
    if (r.ok) onClose(); else setMsg(r.reason);
  }, [leaving, open, balance, stayId, checkOutGuest, onClose]);
  if (!stay) return null;
  const f = folio(stay); const cur = store?.currency ?? "TZS";
  const sup = canManageHotel(currentUser?.staff_role); const cashier = canCheckOut(currentUser?.staff_role);
  const room = hotelRooms.find((r) => r.id === stay.room_id);
  const place = stay.building ?? room?.building;
  const covered = nightsCovered(stay);
  const walletDebt = Math.max(0, -(profiles.find((p) => p.role === "customer" && phoneKey(p.phone) === phoneKey(stay.phone))?.wallet_balance ?? 0));
  const takePayment = (thenLeave: boolean) => {
    const r = payFolio(stay.id, thenLeave ? f.balance : pay || f.balance, tender, ref);
    setMsg(r.ok ? "Payment recorded" : r.reason);
    if (r.ok) { setPay(0); setRef(""); if (thenLeave) setLeaving(true); }
  };
  const out = (override: boolean) => { const r = checkOutGuest(stay.id, override); if (r.ok) onClose(); else setMsg(r.reason); };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100%-1.5rem)] sm:max-w-xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl p-0 gap-0 data-[state=open]:animate-none data-[state=closed]:animate-none">
        <div className="bg-primary text-primary-foreground p-4 sm:p-5 pr-12 rounded-t-2xl">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
            <div className="grid place-items-center w-14 h-14 rounded-xl bg-primary-foreground/15 shrink-0"><BedDouble className="w-5 h-5" /><span data-no-translate className="text-sm font-bold leading-none">{stay.room_no}</span></div>
            <div className="min-w-0">
              <DialogTitle data-no-translate className="text-lg font-bold leading-snug break-words">{stay.guest_name}</DialogTitle>
              <DialogDescription className="text-xs text-primary-foreground/85 break-words"><span data-no-translate>{[place, room?.room_type, stay.phone].filter(Boolean).join(" · ")}</span></DialogDescription>
            </div>
          </div>
        </div>
        <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
            <Fact icon={<CalendarClock className="w-4 h-4" />} k="Checked in" v={when(stay.check_in_at)} />
            <Fact icon={<LogOut className="w-4 h-4" />} k={open ? "Check-out due" : "Checked out"} v={when(open ? stay.expected_check_out_at : stay.checked_out_at ?? stay.expected_check_out_at)} />
            <Fact icon={<Moon className="w-4 h-4" />} k="Nights" v={String(f.nights)} />
            <Fact icon={<Wallet className="w-4 h-4" />} k="Nights paid for" v={`${covered} / ${f.nights}`} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <PaidBadge status={bookingStatus(stay)} />
            <span>ID <span data-no-translate>{sup ? stay.id_number : maskId(stay.id_number)}</span></span>
            {stay.late_checkout_until && stay.late_checkout_until > Date.now() && <span>Late check-out allowed</span>}
          </div>
          <dl className="rounded-xl border divide-y text-sm">
            <Line k={<><span>Room</span> · <span data-no-translate>{f.nights} × {stay.nightly_rate.toLocaleString()}</span></>} v={f.room} />
            {stay.charges.map((c) => <Line key={c.id} k={<span data-no-translate className="inline-flex items-center gap-1.5">{c.order_id && <UtensilsCrossed className="w-3.5 h-3.5 text-primary shrink-0" />}{c.label}</span>} v={c.amount} />)}
            {stay.payments.map((p) => <Line key={p.id} muted k={<><span>{p.tender === "mobile" ? "Paid · Mobile / Lipa" : "Paid · Cash"}</span>{p.reference && <span data-no-translate> {p.reference}</span>}</>} v={-p.amount} />)}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3 text-base font-bold bg-muted/60 rounded-b-xl"><dt>Balance</dt><dd data-no-translate className={f.balance > 0 ? "text-destructive" : ""}>{cur} {f.balance.toLocaleString()}</dd></div>
          </dl>
          {walletDebt > 0 && <p className="text-sm rounded-lg border border-warning/40 bg-warning/10 p-3"><span>This guest also owes on their customer account:</span> <b data-no-translate>{cur} {walletDebt.toLocaleString()}</b></p>}
          {open && <>
            {onRoomService && <Button variant="outline" className="w-full min-h-12 h-auto whitespace-normal" onClick={onRoomService}><UtensilsCrossed className="w-4 h-4" />Add food & drinks to this room</Button>}
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm font-medium">Add another charge</summary>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2">
                <HotelField label="Charge description"><Input aria-label="Charge description" placeholder="Charge e.g. Laundry" value={label} onChange={(e) => setLabel(e.target.value)} className="h-11" /></HotelField>
                <HotelField label="Charge amount"><Input aria-label="Charge amount" type="number" min={0} inputMode="numeric" value={amt || ""} onChange={(e) => setAmt(Number(e.target.value) || 0)} className="h-11" /></HotelField>
                <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={() => { const r = addFolioCharge(stay.id, label, amt); setMsg(r.ok ? "Charge added" : r.reason); if (r.ok) { setLabel(""); setAmt(0); } }}>Add</Button>
              </div>
            </details>
            {cashier && f.balance > 0 && <div className="space-y-2 rounded-xl border-2 border-success/40 p-3">
              <div className="font-semibold text-sm">Take payment</div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant={tender === "cash" ? "default" : "outline"} className="h-11" onClick={() => setTender("cash")}>Cash</Button>
                <Button variant={tender === "mobile" ? "default" : "outline"} className="h-11" onClick={() => setTender("mobile")}>Mobile / Lipa</Button>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                <HotelField label="Payment amount"><Input aria-label="Payment amount" type="number" min={0} inputMode="numeric" value={pay || ""} placeholder={String(f.balance)} onChange={(e) => setPay(Number(e.target.value) || 0)} className="h-11" /></HotelField>
                <Button variant="outline" className="h-11" onClick={() => setPay(f.balance)}>Full</Button>
              </div>
              {tender === "mobile" && <HotelField label="Payment reference"><Input aria-label="Payment reference" placeholder="Lipa / mobile reference" value={ref} onChange={(e) => setRef(e.target.value)} className="h-11" /></HotelField>}
              <div className="grid gap-2 sm:grid-cols-2">
                <Button variant="outline" className="h-12" onClick={() => takePayment(false)}>Record payment</Button>
                <Button className="min-h-12 h-auto whitespace-normal bg-success hover:bg-success/90 text-success-foreground" onClick={() => takePayment(true)}><LogOut className="w-4 h-4" />Pay all & check out</Button>
              </div>
            </div>}
            {cashier && <div className="grid gap-2 sm:grid-cols-2">
              {f.balance <= 0 && <Button className="h-12 sm:col-span-2 bg-success hover:bg-success/90 text-success-foreground" onClick={() => out(false)}><LogOut className="w-4 h-4" />Check out</Button>}
              {sup && <Button variant="outline" className="min-h-12 h-auto whitespace-normal" onClick={() => { const r = grantLateCheckout(stay.id, 3); setMsg(r.ok ? "Late check-out allowed for 3 hours" : r.reason); }}>Allow late check-out</Button>}
              {sup && f.balance > 0 && <Button variant="destructive" className="h-auto min-h-12 whitespace-normal" onClick={() => out(true)}>Force check-out with balance (supervisor)</Button>}
            </div>}
          </>}
          {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
          <Button variant="ghost" className="w-full min-h-11" onClick={onClose}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
function Fact({ icon, k, v }: { icon: React.ReactNode; k: string; v: string }) {
  return <div className="min-w-0 rounded-lg bg-muted/60 p-2.5"><div className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}<span className="truncate">{k}</span></div><div data-no-translate className="mt-0.5 font-semibold break-words">{v}</div></div>;
}
function Line({ k, v, muted }: { k: React.ReactNode; v: number; muted?: boolean }) {
  return <div className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3 ${muted ? "text-muted-foreground" : ""}`}><dt className="min-w-0 break-words">{k}</dt><dd data-no-translate className="shrink-0">{v.toLocaleString()}</dd></div>;
}
