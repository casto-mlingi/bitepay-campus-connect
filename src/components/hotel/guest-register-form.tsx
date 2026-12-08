import { useState } from "react";
import { ScanLine, CheckCircle2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { buildingOf, canCheckOut, type IdType } from "@/lib/hotel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HotelField as Field } from "./form-field";
import { IdScannerModal } from "./id-scanner-modal";

const ID_TYPES: { v: IdType; l: string }[] = [{ v: "nida", l: "National ID (NIDA)" }, { v: "passport", l: "Passport" }, { v: "driving", l: "Driving licence" }, { v: "voter", l: "Voter ID" }, { v: "other", l: "Other" }];

/** Guest check-in form used by reception and the guest self-registration kiosk. */
type PayNow = "later" | "deposit" | "full";
export function GuestRegisterForm({ selfService = false, roomId, onDone }: { selfService?: boolean; roomId?: string; onDone?: () => void }) {
  const { hotelRooms, registerGuest, store, currentUser } = useStore();
  const desk = !selfService && canCheckOut(currentUser?.staff_role);
  const [arrived, setArrived] = useState("");
  const [payNow, setPayNow] = useState<PayNow>("later");
  const [deposit, setDeposit] = useState(0);
  const [tender, setTender] = useState<"cash" | "mobile">("cash");
  const [payRef, setPayRef] = useState("");
  const free = hotelRooms.filter((r) => r.status === "available");
  const empty = { guest_name: "", phone: "", id_type: "nida" as IdType, id_number: "", email: "", occupation: "", nationality: "", room_id: roomId ?? "", guests: 1, nights: 1 };
  const [f, setF] = useState(empty);
  const [scan, setScan] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const room = free.find((r) => r.id === f.room_id);
  const cur = store?.currency ?? "TZS";

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const cost = (room?.nightly_rate ?? 0) * f.nights;
    const amount = payNow === "full" ? cost : payNow === "deposit" ? deposit : 0;
    if (desk && payNow === "deposit" && amount <= 0) { setErr("Enter the deposit amount"); return; }
    const at = desk && arrived ? new Date(arrived).getTime() : NaN;
    const r = registerGuest({ ...f, self_registered: selfService, ...(Number.isFinite(at) ? { check_in_at: at } : {}), ...(desk && amount > 0 ? { advance: { amount, tender, ...(payRef.trim() ? { reference: payRef.trim() } : {}) } } : {}) });
    if (!r.ok) { setErr(r.reason); return; }
    setPayNow("later"); setDeposit(0); setPayRef(""); setArrived("");
    setDone(`${f.guest_name} — Room ${room?.room_no ?? ""}`); setF(empty); onDone?.();
  };

  if (done) return (
    <div className="text-center py-10 space-y-4">
      <CheckCircle2 className="w-14 h-14 text-primary mx-auto" />
      <h2 className="text-xl font-bold">Checked in</h2>
      <p className="text-muted-foreground">{done}. {selfService ? "Please collect your key at reception." : ""}</p>
      <Button className="h-12" onClick={() => setDone("")}>Register another guest</Button>
    </div>
  );

  return (
    <form onSubmit={submit} className="min-w-0 space-y-5">
      <Button type="button" variant="outline" className="w-full min-h-14 h-auto whitespace-normal text-sm sm:text-base px-3" onClick={() => setScan(true)}><ScanLine className="w-5 h-5" /> Scan ID or passport to fill details</Button>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name *"><Input aria-label="Full name" value={f.guest_name} onChange={(e) => set("guest_name", e.target.value)} className="h-12" autoComplete="name" /></Field>
        <Field label="Phone number *"><Input aria-label="Phone number" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} className="h-12" placeholder="07xx xxx xxx" /></Field>
        <Field label="ID type *">
          <select aria-label="ID type" value={f.id_type} onChange={(e) => set("id_type", e.target.value as IdType)} className="h-12 w-full min-w-0 rounded-md border bg-background px-3">{ID_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
        </Field>
        <Field label="ID / passport number *"><Input aria-label="ID or passport number" value={f.id_number} onChange={(e) => set("id_number", e.target.value)} className="h-12" /></Field>
        <Field label="Room *">
          <select aria-label="Room" value={f.room_id} onChange={(e) => set("room_id", e.target.value)} className="h-12 w-full min-w-0 rounded-md border bg-background px-3">
            <option value="">{free.length ? "Choose a room…" : "No rooms available"}</option>
            {free.map((r) => <option key={r.id} value={r.id}>Room {r.room_no} · {r.building ? `${buildingOf(r)} · ` : ""}{r.room_type} · {cur} {r.nightly_rate.toLocaleString()}/night</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nights *"><Input aria-label="Nights" type="number" min={1} inputMode="numeric" value={f.nights} onChange={(e) => set("nights", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="h-12" /></Field>
          <Field label="Guests"><Input aria-label="Guests" type="number" min={1} inputMode="numeric" value={f.guests} onChange={(e) => set("guests", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="h-12" /></Field>
        </div>
      </div>
      {desk && <Field label="Check-in time"><Input aria-label="Check-in time" type="datetime-local" value={arrived} onChange={(e) => setArrived(e.target.value)} className="h-12" /><span className="block mt-1 text-xs font-normal text-muted-foreground">Leave empty if the guest is arriving now.</span></Field>}
      {desk && <fieldset className="rounded-xl border-2 border-success/40 p-3 sm:p-4 space-y-3">
        <legend className="px-1 text-sm font-semibold">Payment now</legend>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-muted rounded-xl" role="group" aria-label="Payment now">
          {([["later", "Not yet paid"], ["deposit", "Deposit"], ["full", "Paid in full"]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={payNow === v} onClick={() => setPayNow(v)} className={`min-h-11 px-1 rounded-lg text-xs sm:text-sm font-semibold leading-tight ${payNow === v ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{l}</button>)}
        </div>
        {payNow !== "later" && <div className="grid gap-3 sm:grid-cols-2">
          {payNow === "deposit" && <Field label="Deposit amount"><Input aria-label="Deposit amount" type="number" min={0} inputMode="numeric" value={deposit || ""} onChange={(e) => setDeposit(Math.max(0, Number(e.target.value) || 0))} className="h-12" /></Field>}
          <Field label="Paid by"><select aria-label="Paid by" value={tender} onChange={(e) => setTender(e.target.value as "cash" | "mobile")} className="h-12 w-full min-w-0 rounded-md border bg-background px-3"><option value="cash">Cash</option><option value="mobile">Mobile / Lipa</option></select></Field>
          {tender === "mobile" && <Field label="Payment reference"><Input aria-label="Payment reference" placeholder="Lipa / mobile reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} className="h-12" /></Field>}
        </div>}
        {room && payNow !== "later" && room.nightly_rate > 0 && <p className="text-sm text-muted-foreground"><span>Nights paid for:</span> <b data-no-translate>{Math.min(f.nights, Math.floor((payNow === "full" ? room.nightly_rate * f.nights : deposit) / room.nightly_rate))} / {f.nights}</b></p>}
      </fieldset>}
      <details className="rounded-xl border p-4">
        <summary className="cursor-pointer font-medium">Optional details</summary>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-4">
          <Field label="Email"><Input aria-label="Email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className="h-12" /></Field>
          <Field label="Work / occupation"><Input aria-label="Work or occupation" value={f.occupation} onChange={(e) => set("occupation", e.target.value)} className="h-12" /></Field>
          <Field label="Nationality"><Input aria-label="Nationality" value={f.nationality} onChange={(e) => set("nationality", e.target.value)} className="h-12" /></Field>
        </div>
      </details>
      {room && <p className="text-sm bg-muted rounded-lg p-3">Estimated room cost: <b>{cur} {(room.nightly_rate * f.nights).toLocaleString()}</b> for {f.nights} night{f.nights > 1 ? "s" : ""}. Check-out is at 11:00 and only the cashier can check you out.</p>}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <Button type="submit" className="w-full h-14 text-base font-semibold">Check in</Button>
      {scan && <IdScannerModal onClose={() => setScan(false)} onScan={(r) => { setScan(false); setF((p) => ({ ...p, ...(r.name ? { guest_name: r.name } : {}), ...(r.id_number ? { id_number: r.id_number } : {}), ...(r.id_type ? { id_type: r.id_type } : {}) })); }} />}
    </form>
  );
}
