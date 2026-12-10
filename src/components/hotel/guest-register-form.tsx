import { useState } from "react";
import { ScanLine, CheckCircle2, UserCheck, AlertTriangle } from "lucide-react";
import { useStore } from "@/lib/store";
import { buildingOf, canCheckOut, type IdType } from "@/lib/hotel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HotelField as Field } from "./form-field";
import { SmartIdScanner } from "./doc-scanner-modal";
import { DETAIL_LABELS, SCAN_DOCS } from "@/lib/id-docs";
import { guestMatch } from "@/lib/guest-register";
import { formatNida, readableDate } from "@/lib/nida-ocr";

const ID_TYPES: { v: IdType; l: string }[] = [...SCAN_DOCS, { v: "other", l: "Other" }];

/** Guest check-in form used by reception and the guest self-registration kiosk. */
type PayNow = "later" | "deposit" | "full";
export function GuestRegisterForm({ selfService = false, roomId, onDone }: { selfService?: boolean; roomId?: string; onDone?: () => void }) {
  const { hotelRooms, hotelStays, registerGuest, store, currentUser } = useStore();
  const desk = !selfService && canCheckOut(currentUser?.staff_role);
  const [arrived, setArrived] = useState("");
  const [payNow, setPayNow] = useState<PayNow>("later");
  const [deposit, setDeposit] = useState(0);
  const [tender, setTender] = useState<"cash" | "mobile">("cash");
  const [payRef, setPayRef] = useState("");
  const free = hotelRooms.filter((r) => r.status === "available");
  const empty = { guest_name: "", phone: "", id_type: "nida" as IdType, id_number: "", email: "", occupation: "", nationality: "", room_id: roomId ?? "", guests: 1, nights: 1, given_names: "", last_name: "", dob: "", sex: "" as "" | "M" | "F", id_expiry: "", id_issue: "", id_country: "", residence: "", id_details: {} as Record<string, string> };
  const [f, setF] = useState(empty);
  const [scan, setScan] = useState<IdType | null>(null);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [ref, setRef] = useState("");
  const [consent, setConsent] = useState(false);
  const [allowDup, setAllowDup] = useState(false);
  const [more, setMore] = useState(false);
  const match = guestMatch(hotelStays, f.id_number);
  const earlier = match.visits.filter((v) => v.status === "checked_out");
  const today = new Date().toISOString().slice(0, 10);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  /** Details read from one kind of document do not belong to another. */
  const pickType = (t: IdType) => setF((p) => (p.id_type === t ? p : { ...p, id_type: t, id_expiry: "", id_issue: "", id_country: "", id_details: {} }));
  const room = free.find((r) => r.id === f.room_id);
  const cur = store?.currency ?? "TZS";

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const cost = (room?.nightly_rate ?? 0) * f.nights;
    const amount = payNow === "full" ? cost : payNow === "deposit" ? deposit : 0;
    if (desk && payNow === "deposit" && amount <= 0) { setErr("Enter the deposit amount"); return; }
    const at = desk && arrived ? new Date(arrived).getTime() : NaN;
    if (!consent) { setErr("Ask the guest to agree to their ID details being kept"); return; }
    const { sex, dob, id_expiry, given_names, last_name, id_issue, id_country, residence, id_details, ...base } = f;
    const r = registerGuest({ ...base, consent, ...(desk && allowDup ? { allow_duplicate: true } : {}), ...(given_names ? { given_names } : {}), ...(last_name ? { last_name } : {}), ...(dob ? { dob } : {}), ...(sex ? { sex } : {}), ...(id_expiry ? { id_expiry } : {}), ...(id_issue ? { id_issue } : {}), ...(id_country ? { id_country } : {}), ...(residence ? { residence } : {}), ...(Object.keys(id_details).length ? { id_details } : {}), self_registered: selfService, ...(Number.isFinite(at) ? { check_in_at: at } : {}), ...(desk && amount > 0 ? { advance: { amount, tender, ...(payRef.trim() ? { reference: payRef.trim() } : {}) } } : {}) });
    if (!r.ok) { setErr(r.reason); return; }
    setPayNow("later"); setDeposit(0); setPayRef(""); setArrived("");
    setRef(r.value.reg_no); setConsent(false); setAllowDup(false); setMore(false);
    setDone(`${f.guest_name} — Room ${room?.room_no ?? ""}`); setF(empty); onDone?.();
  };

  if (done) return (
    <div className="text-center py-10 space-y-4">
      <CheckCircle2 className="w-14 h-14 text-primary mx-auto" />
      <h2 className="text-xl font-bold">Checked in</h2>
      <p className="text-muted-foreground">{done}. {selfService ? "Please collect your key at reception." : ""}</p>
      {ref && <p className="text-sm"><span>Registration number:</span> <b data-no-translate className="font-mono">{ref}</b></p>}
      <Button className="h-12" onClick={() => setDone("")}>Register another guest</Button>
    </div>
  );

  return (
    <form onSubmit={submit} className="min-w-0 space-y-5">
      <fieldset className="min-w-0 rounded-xl border p-3 space-y-2">
        <legend className="px-1 text-sm font-semibold">Scan an ID document to fill details</legend>
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
          {SCAN_DOCS.map((d) => <Button key={d.v} type="button" variant="outline" aria-pressed={f.id_type === d.v} className={`min-h-12 h-auto justify-start whitespace-normal text-left px-3 ${f.id_type === d.v ? "border-primary border-2" : ""}`} onClick={() => { pickType(d.v); setScan(d.v); }}><ScanLine className="w-5 h-5 shrink-0" /><span className="min-w-0">{d.l}</span></Button>)}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name *"><Input aria-label="Full name" value={f.guest_name} onChange={(e) => set("guest_name", e.target.value)} className="h-12" autoComplete="name" /></Field>
        <Field label="Phone number *"><Input aria-label="Phone number" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} className="h-12" placeholder="07xx xxx xxx" /></Field>
        <Field label="ID type *">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <select aria-label="ID type" value={f.id_type} onChange={(e) => pickType(e.target.value as IdType)} className="h-12 w-full min-w-0 rounded-md border bg-background px-3">{ID_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
            {f.id_type !== "other" && <Button type="button" variant="outline" aria-label="Scan this document" className="h-12 shrink-0 px-3" onClick={() => setScan(f.id_type)}><ScanLine className="w-5 h-5" /><span>Scan</span></Button>}
          </div>
        </Field>
        <Field label="ID / passport number *"><Input aria-label="ID or passport number" value={f.id_number} onChange={(e) => { set("id_number", e.target.value); setAllowDup(false); }} onBlur={() => { if (f.id_type === "nida") set("id_number", formatNida(f.id_number)); }} className="h-12" /></Field>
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
      {match.active && <div role="alert" className="rounded-xl border-2 border-destructive/40 bg-destructive/10 p-3 space-y-2 text-sm">
        <p className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 font-medium"><AlertTriangle className="w-4 h-4 mt-0.5 text-destructive" /><span><span>This guest is already checked in. Room:</span> <b data-no-translate>{match.active.room_no}</b></span></p>
        {desk && <label className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2"><input type="checkbox" className="mt-1 h-4 w-4" checked={allowDup} onChange={(e) => setAllowDup(e.target.checked)} /><span>The same guest is taking another room</span></label>}
      </div>}
      {!match.active && earlier.length > 0 && (desk && match.last ? <div className="rounded-xl border-2 border-primary/40 bg-primary/5 p-3 space-y-2 text-sm">
        <p className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 font-semibold"><UserCheck className="w-4 h-4 mt-0.5 text-primary" /><span><span>Returning guest. Earlier stays:</span> <b data-no-translate>{earlier.length}</b></span></p>
        <p className="text-muted-foreground"><b data-no-translate className="text-foreground">{match.last.guest_name}</b> · <span>Last stay:</span> <span data-no-translate>{new Date(match.last.check_in_at).toLocaleDateString()} · {match.last.room_no}</span></p>
        <Button type="button" variant="outline" className="h-11 w-full sm:w-auto whitespace-normal" onClick={() => { const l = match.last; if (!l) return; setF((p) => ({ ...p, guest_name: p.guest_name || l.guest_name, phone: l.phone, email: l.email ?? p.email, occupation: l.occupation ?? p.occupation, nationality: l.nationality ?? p.nationality, given_names: p.given_names || (l.given_names ?? ""), last_name: p.last_name || (l.last_name ?? ""), dob: p.dob || (l.dob ?? ""), sex: p.sex || (l.sex ?? ""), id_expiry: p.id_expiry || (l.id_expiry ?? "") })); setMore(true); }}>Fill saved phone and details</Button>
      </div> : <p className="rounded-xl border-2 border-primary/40 bg-primary/5 p-3 text-sm font-medium">Welcome back.</p>)}
      {f.id_expiry !== "" && f.id_expiry < today && <p role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm"><AlertTriangle className="w-4 h-4 mt-0.5 text-destructive" /><span><span>This ID card has expired.</span> <span data-no-translate>{readableDate(f.id_expiry)}</span></span></p>}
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
      <details className="rounded-xl border p-4" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
        <summary className="cursor-pointer font-medium">Optional details</summary>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-4">
          <Field label="Email"><Input aria-label="Email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} className="h-12" /></Field>
          <Field label="Work / occupation"><Input aria-label="Work or occupation" value={f.occupation} onChange={(e) => set("occupation", e.target.value)} className="h-12" /></Field>
          <Field label="Nationality"><Input aria-label="Nationality" value={f.nationality} onChange={(e) => set("nationality", e.target.value)} className="h-12" /></Field>
          <Field label="Date of birth"><Input aria-label="Date of birth" type="date" max={today} value={f.dob} onChange={(e) => set("dob", e.target.value)} className="h-12" /></Field>
          <Field label="Sex"><select aria-label="Sex" value={f.sex} onChange={(e) => set("sex", e.target.value as "" | "M" | "F")} className="h-12 w-full min-w-0 rounded-md border bg-background px-3"><option value="">—</option><option value="M">Male</option><option value="F">Female</option></select></Field>
          <Field label="ID expiry date"><Input aria-label="ID expiry date" type="date" value={f.id_expiry} onChange={(e) => set("id_expiry", e.target.value)} className="h-12" /></Field>
          <Field label="ID issue date"><Input aria-label="ID issue date" type="date" max={today} value={f.id_issue} onChange={(e) => set("id_issue", e.target.value)} className="h-12" /></Field>
          <Field label="Issuing country"><Input aria-label="Issuing country" value={f.id_country} onChange={(e) => set("id_country", e.target.value)} className="h-12" /></Field>
          <Field label="Address / residence"><Input aria-label="Address or residence" value={f.residence} onChange={(e) => set("residence", e.target.value)} className="h-12" /></Field>
        </div>
        {Object.keys(f.id_details).length > 0 && <dl className="mt-4 grid gap-x-4 gap-y-1 sm:grid-cols-2 rounded-lg bg-muted p-3 text-sm">
          <div className="sm:col-span-2 text-xs font-semibold text-muted-foreground">Also read from the document</div>
          {Object.entries(f.id_details).map(([k, v]) => <div key={k} className="min-w-0 flex flex-wrap gap-x-2"><dt className="text-muted-foreground">{DETAIL_LABELS[k] ?? k}</dt><dd data-no-translate className="font-medium break-words">{v}</dd></div>)}
        </dl>}
      </details>
      {room && <p className="text-sm bg-muted rounded-lg p-3">Estimated room cost: <b>{cur} {(room.nightly_rate * f.nights).toLocaleString()}</b> for {f.nights} night{f.nights > 1 ? "s" : ""}. Check-out is at 11:00 and only the cashier can check you out.</p>}
      <label className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border p-3 text-sm">
        <input type="checkbox" aria-label="Guest agrees" className="mt-0.5 h-5 w-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>{selfService ? "I agree that the hotel keeps my ID details in its guest register." : "The guest agrees that the hotel keeps their ID details in its guest register."}</span>
      </label>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <Button type="submit" className="w-full h-14 text-base font-semibold">Check in</Button>
      {scan && <SmartIdScanner type={scan} onClose={() => setScan(null)} onScan={(r) => {
        setScan(null); setAllowDup(false);
        if (r.dob || r.sex || r.id_expiry || r.id_issue || r.nationality || r.residence || r.id_details) setMore(true);
        // A passport, voter card or licence scan replaces what an earlier document filled in.
        const clean = r.id_type != null && r.id_type !== "nida" ? { given_names: "", last_name: "", dob: "", sex: "" as const, id_expiry: "", id_issue: "", id_country: "", residence: "", nationality: "" } : {};
        setF((p) => ({ ...p, ...clean, ...(r.name ? { guest_name: r.name } : {}), ...(r.id_number ? { id_number: r.id_number } : {}), ...(r.id_type ? { id_type: r.id_type } : {}), ...(r.given_names ? { given_names: r.given_names } : {}), ...(r.last_name ? { last_name: r.last_name } : {}), ...(r.dob ? { dob: r.dob } : {}), ...(r.sex ? { sex: r.sex } : {}), ...(r.id_expiry ? { id_expiry: r.id_expiry } : {}), ...(r.nationality ? { nationality: r.nationality } : {}), ...(r.id_issue ? { id_issue: r.id_issue } : {}), ...(r.id_country ? { id_country: r.id_country } : {}), ...(r.residence ? { residence: r.residence } : {}), id_details: r.id_details ?? {} }));
      }} />}
    </form>
  );
}
