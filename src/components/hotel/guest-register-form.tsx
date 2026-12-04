import { useState } from "react";
import { ScanLine, CheckCircle2 } from "lucide-react";
import { useStore } from "@/lib/store";
import type { IdType } from "@/lib/hotel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IdScannerModal } from "./id-scanner-modal";

const ID_TYPES: { v: IdType; l: string }[] = [{ v: "nida", l: "National ID (NIDA)" }, { v: "passport", l: "Passport" }, { v: "driving", l: "Driving licence" }, { v: "voter", l: "Voter ID" }, { v: "other", l: "Other" }];

/** Guest check-in form used by reception and the guest self-registration kiosk. */
export function GuestRegisterForm({ selfService = false, onDone }: { selfService?: boolean; onDone?: () => void }) {
  const { hotelRooms, registerGuest, store } = useStore();
  const free = hotelRooms.filter((r) => r.status === "available");
  const empty = { guest_name: "", phone: "", id_type: "nida" as IdType, id_number: "", email: "", occupation: "", nationality: "", room_id: "", guests: 1, nights: 1 };
  const [f, setF] = useState(empty);
  const [scan, setScan] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const room = free.find((r) => r.id === f.room_id);
  const cur = store?.currency ?? "TZS";

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const r = registerGuest({ ...f, self_registered: selfService });
    if (!r.ok) { setErr(r.reason); return; }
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
    <form onSubmit={submit} className="space-y-5">
      <Button type="button" variant="outline" className="w-full h-14 text-base" onClick={() => setScan(true)}><ScanLine className="w-5 h-5" /> Scan ID or passport to fill details</Button>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name *"><Input aria-label="Full name" value={f.guest_name} onChange={(e) => set("guest_name", e.target.value)} className="h-12" autoComplete="name" /></Field>
        <Field label="Phone number *"><Input aria-label="Phone number" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} className="h-12" placeholder="07xx xxx xxx" /></Field>
        <Field label="ID type *">
          <select aria-label="ID type" value={f.id_type} onChange={(e) => set("id_type", e.target.value as IdType)} className="h-12 w-full rounded-md border bg-background px-3">{ID_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
        </Field>
        <Field label="ID / passport number *"><Input aria-label="ID or passport number" value={f.id_number} onChange={(e) => set("id_number", e.target.value)} className="h-12" /></Field>
        <Field label="Room *">
          <select aria-label="Room" value={f.room_id} onChange={(e) => set("room_id", e.target.value)} className="h-12 w-full rounded-md border bg-background px-3">
            <option value="">{free.length ? "Choose a room…" : "No rooms available"}</option>
            {free.map((r) => <option key={r.id} value={r.id}>Room {r.room_no} · {r.room_type} · {cur} {r.nightly_rate.toLocaleString()}/night</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nights *"><Input aria-label="Nights" type="number" min={1} inputMode="numeric" value={f.nights} onChange={(e) => set("nights", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="h-12" /></Field>
          <Field label="Guests"><Input aria-label="Guests" type="number" min={1} inputMode="numeric" value={f.guests} onChange={(e) => set("guests", Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="h-12" /></Field>
        </div>
      </div>
      <details className="rounded-xl border p-4">
        <summary className="cursor-pointer font-medium">Optional details</summary>
        <div className="grid gap-4 sm:grid-cols-3 mt-4">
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5 min-w-0"><Label className="text-sm">{label}</Label>{children}</div>;
}
