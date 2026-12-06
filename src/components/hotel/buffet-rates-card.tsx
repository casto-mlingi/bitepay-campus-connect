import { useState } from "react";
import { UtensilsCrossed, Pencil } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { HotelField } from "./form-field";

/** Owner-set buffet / per-person rates by venue standard and season. */
export function BuffetRatesCard() {
  const { buffetRates, saveBuffetRate, can, store } = useStore();
  const [id, setId] = useState<string | undefined>();
  const [name, setName] = useState(""); const [price, setPrice] = useState(0); const [season, setSeason] = useState(""); const [active, setActive] = useState(true);
  const [msg, setMsg] = useState("");
  const manage = can("settings.manage");
  const reset = () => { setId(undefined); setName(""); setPrice(0); setSeason(""); setActive(true); };
  const save = () => { const r = saveBuffetRate({ ...(id ? { id } : {}), name, price, season, active }); setMsg(r.ok ? "Saved" : r.reason); if (r.ok) reset(); };
  return (
    <section className="max-w-2xl min-w-0 border-b py-5 space-y-4">
      <div className="flex items-center gap-2"><UtensilsCrossed className="w-5 h-5 text-primary" /><h2 className="font-bold">Buffet & per-person rates</h2></div>
      <p className="text-sm text-muted-foreground">Owner-managed prices per guest and season.</p>
      <ul className="divide-y rounded-xl border">
        {buffetRates.length === 0 && <li className="p-3 text-sm text-muted-foreground">No rates yet.</li>}
        {buffetRates.map((r) => (
          <li key={r.id} className="p-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <div className="min-w-0"><div className="font-medium break-words">{r.name}{!r.active && <span className="ml-2 text-xs text-muted-foreground">(off)</span>}</div><div className="text-xs text-muted-foreground">{store?.currency ?? "TZS"} {r.price.toLocaleString()} / person{r.season ? ` · ${r.season}` : ""}</div></div>
            {manage && <Button variant="ghost" size="icon" title={`Edit ${r.name}`} aria-label={`Edit ${r.name}`} onClick={() => { setId(r.id); setName(r.name); setPrice(r.price); setSeason(r.season ?? ""); setActive(r.active); }}><Pencil className="w-4 h-4" /></Button>}
          </li>
        ))}
      </ul>
      {manage && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <HotelField label="Rate name"><Input aria-label="Rate name" placeholder="e.g. Standard buffet" value={name} onChange={(e) => setName(e.target.value)} className="h-12" /></HotelField>
        <HotelField label="Price per person"><Input aria-label="Price per person" type="number" min={0} inputMode="numeric" placeholder="8000" value={price || ""} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} className="h-12" /></HotelField>
        <HotelField label="Season"><Input aria-label="Season" placeholder="Season (optional)" value={season} onChange={(e) => setSeason(e.target.value)} className="h-12" /></HotelField>
        <label className="flex items-center gap-2 text-sm"><Switch checked={active} onCheckedChange={setActive} aria-label="Rate active" /> Show in POS</label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-2 sm:justify-end">{id && <Button className="min-h-11" variant="outline" onClick={reset}>Cancel</Button>}<Button className="min-h-11" onClick={save}>{id ? "Update rate" : "Add rate"}</Button></div>
      </div>}
      {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
    </section>
  );
}
