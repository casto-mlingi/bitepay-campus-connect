import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Printer, Download, Save, Ban } from "lucide-react";
import { useStore, orgIdOf } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CHANNELS, CHANNEL_LABEL, CURRENCIES, GROUP_LABEL, ITEM_KINDS, KIND_LABEL, REGIONS, REGION_LABEL, REVENUE_GROUPS,
  buildQuote, cyclePrice, feeQuote, findItem, formatMoney, processorCostOf, regionFor, regionOfCountry, revenueReport,
  type BillingRecord, type CatalogItem, type Channel, type CommercialConfig, type Currency, type Cycle, type ItemKind, type ItemPer, type Money, type Quote, type Region,
} from "@/lib/commercial";

type View = "catalogs" | "costs" | "customers" | "offers" | "quotes" | "revenue";
const VIEWS: [View, string][] = [["catalogs", "Catalogs & fees"], ["costs", "Currencies, tax & costs"], ["customers", "Customers"], ["offers", "Offers"], ["quotes", "Quotations & billing"], ["revenue", "Revenue"]];
const PER_LABEL: Record<ItemPer, string> = { month: "per month", once: "one time", session: "per session", day: "per day", pack: "per pack" };
const PER_FOR: Record<ItemKind, ItemPer[]> = { plan: ["month"], addon: ["month"], service: ["once", "session", "day"], sms: ["pack"] };
const DAY = 86400000;
const num = (v: string) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const newId = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const sel = "h-10 rounded-lg border bg-surface px-2 text-sm min-w-0";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

function Card({ title, hint, children, action }: { title: string; hint?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="bg-surface border rounded-2xl p-4 sm:p-5 min-w-0">
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-3 mb-3">
        <div className="min-w-0"><h3 className="font-bold">{title}</h3>{hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}
function Num({ label, value, onChange, step = "any", className = "" }: { label: string; value: number; onChange: (n: number) => void; step?: string; className?: string }) {
  return <Input aria-label={label} type="number" min={0} step={step} inputMode="decimal" value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(num(e.target.value))} className={`h-10 ${className}`} />;
}
function RegionToggle({ value, onChange, label }: { value: Region; onChange: (r: Region) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl border bg-surface p-1">
      {REGIONS.map((r) => <button key={r} type="button" aria-pressed={value === r} onClick={() => onChange(r)} className={`h-8 px-3 rounded-lg text-xs font-bold ${value === r ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{REGION_LABEL[r]}</button>)}
    </div>
  );
}

export function CommercialPanel() {
  const { commercial, saveCommercial, stores, allProfiles, billingRecords, recordBilling, voidBilling, subscriptionPayments } = useStore();
  const [view, setView] = useState<View>("catalogs");
  const [draft, setDraft] = useState<CommercialConfig>(commercial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (!dirty) setDraft(commercial); }, [commercial, dirty]);
  const edit = (fn: (d: CommercialConfig) => void) => { const next = structuredClone(draft); fn(next); setDraft(next); setDirty(true); };
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3500); };
  const save = () => { const r = saveCommercial(draft, `Pricing settings saved (${VIEWS.find((v) => v[0] === view)?.[1] ?? view})`); if (r.ok) { setDirty(false); flash("Saved. Existing subscriptions and past billing keep their own prices."); } else flash(r.reason); };

  const accounts = useMemo(() => {
    const m = new Map<string, { id: string; name: string; owner: string; stores: number }>();
    for (const s of [...stores].sort((a, b) => a.created_at - b.created_at)) {
      const id = orgIdOf(s); const cur = m.get(id);
      if (cur) cur.stores++; else m.set(id, { id, name: s.name, owner: allProfiles.find((p) => p.id === id)?.full_name ?? "", stores: 1 });
    }
    return [...m.values()];
  }, [stores, allProfiles]);

  return (
    <div className="space-y-4">
      <div className="bg-surface border rounded-2xl p-4 sm:p-5">
        <h2 className="font-extrabold text-lg">International Pricing Management</h2>
        <p className="text-xs text-muted-foreground mt-1">One BitePay system with two price catalogs: Tanzania and international. Each customer's catalog follows their registered billing country unless you override it.</p>
        <div role="tablist" aria-label="Pricing sections" className="flex gap-1.5 flex-wrap mt-3">
          {VIEWS.map(([id, label]) => <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`px-3 h-9 rounded-full text-xs font-bold border ${view === id ? "bg-primary text-primary-foreground border-primary" : "bg-surface hover:bg-muted"}`}>{label}</button>)}
        </div>
      </div>
      {msg && <div role="status" className="bg-foreground text-primary-foreground text-sm rounded-xl px-4 py-3">{msg}</div>}

      {view === "catalogs" && <CatalogsView draft={draft} edit={edit} />}
      {view === "costs" && <CostsView draft={draft} edit={edit} />}
      {view === "customers" && <CustomersView draft={draft} edit={edit} accounts={accounts} />}
      {view === "offers" && <OffersView draft={draft} edit={edit} />}
      {view === "quotes" && <QuotesView cfg={commercial} accounts={accounts} records={billingRecords} onRecord={recordBilling} onVoid={voidBilling} flash={flash} unsaved={dirty} />}
      {view === "revenue" && <RevenueView records={billingRecords} legacy={subscriptionPayments.filter((p) => p.status === "approved").map((p) => ({ amount: p.amount, at: p.reviewed_at ?? p.created_at }))} />}

      {dirty && view !== "quotes" && view !== "revenue" && (
        <div className="sticky bottom-20 md:bottom-4 z-30 bg-surface border-2 border-primary rounded-2xl p-3 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 shadow-lg">
          <p className="text-sm font-semibold min-w-0">You have unsaved pricing changes.</p>
          <Button variant="outline" className="h-10" onClick={() => { setDraft(commercial); setDirty(false); }}>Discard</Button>
          <Button className="h-10" onClick={save}><Save className="w-4 h-4 mr-1.5" /> Save changes</Button>
        </div>
      )}
    </div>
  );
}

type EditProps = { draft: CommercialConfig; edit: (fn: (d: CommercialConfig) => void) => void };

function CatalogsView({ draft, edit }: EditProps) {
  const [region, setRegion] = useState<Region>("international");
  const cat = draft.catalogs[region];
  const setItem = (id: string, fn: (i: CatalogItem) => void) => edit((d) => { const it = d.catalogs[region].items.find((i) => i.id === id); if (it) fn(it); });
  const discount = Math.round((1 - cat.annual_months / 12) * 1000) / 10;
  return (
    <>
      <Card title={`${REGION_LABEL[region]} catalog`} hint="Changing a price affects new sales only. Customers keep the price they already pay." action={<RegionToggle value={region} onChange={setRegion} label="Catalog" />}>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-muted-foreground grid gap-1">Catalog currency
            <div className="h-10 flex items-center rounded-lg border px-3 font-bold">{cat.currency}</div>
          </label>
          <label className="text-xs font-semibold text-muted-foreground grid gap-1">Months charged for a yearly plan
            <Num label="Months charged for a yearly plan" value={cat.annual_months} step="1" onChange={(n) => edit((d) => { d.catalogs[region].annual_months = Math.min(12, Math.max(1, Math.round(n) || 1)); })} />
            <span className="font-normal text-muted-foreground">{discount > 0 ? `Yearly customers save ${discount}%.` : "No yearly discount."}</span>
          </label>
        </div>
      </Card>
      {ITEM_KINDS.map((kind) => {
        const items = cat.items.filter((i) => i.kind === kind);
        return (
          <Card key={kind} title={KIND_LABEL[kind]} action={
            <Button variant="outline" className="h-9" onClick={() => edit((d) => { d.catalogs[region].items.push({ id: newId(kind), kind, name: "", price: 0, per: PER_FOR[kind][0] ?? "once", active: true, ...(kind === "plan" ? { entitlement: "starter" as const } : {}) }); })}><Plus className="w-4 h-4 mr-1" /> Add</Button>}>
            {items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing here yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[560px]">
                  <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="pb-2 font-semibold">Name</th><th className="pb-2 font-semibold w-32">Price ({cat.currency})</th><th className="pb-2 font-semibold w-32">{kind === "plan" || kind === "addon" ? "Yearly" : "Charged"}</th><th className="pb-2 font-semibold w-16">From</th><th className="pb-2 font-semibold w-16">On sale</th><th className="w-10" /></tr></thead>
                  <tbody>
                    {items.map((it) => (
                      <tr key={it.id} className="border-t">
                        <td className="py-2 pr-2"><Input aria-label="Item name" value={it.name} onChange={(e) => setItem(it.id, (i) => { i.name = e.target.value.slice(0, 80); })} className="h-10" /></td>
                        <td className="py-2 pr-2"><Num label={`Price of ${it.name || "item"}`} value={it.price} onChange={(n) => setItem(it.id, (i) => { i.price = n; })} /></td>
                        <td className="py-2 pr-2 whitespace-nowrap text-muted-foreground">
                          {it.per === "month" ? formatMoney(cyclePrice(cat, it, "annual"), cat.currency) : PER_FOR[kind].length > 1 ? (
                            <select aria-label="Charged" className={sel} value={it.per} onChange={(e) => setItem(it.id, (i) => { i.per = e.target.value as ItemPer; })}>{PER_FOR[kind].map((p) => <option key={p} value={p}>{PER_LABEL[p]}</option>)}</select>
                          ) : PER_LABEL[it.per]}
                        </td>
                        <td className="py-2"><input aria-label={`${it.name} is a starting price`} type="checkbox" className="w-5 h-5" checked={!!it.from} onChange={(e) => setItem(it.id, (i) => { if (e.target.checked) i.from = true; else delete i.from; })} /></td>
                        <td className="py-2"><input aria-label={`${it.name} on sale`} type="checkbox" className="w-5 h-5" checked={it.active} onChange={(e) => setItem(it.id, (i) => { i.active = e.target.checked; })} /></td>
                        <td className="py-2 text-right"><button aria-label={`Remove ${it.name}`} className="p-2 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => edit((d) => { d.catalogs[region].items = d.catalogs[region].items.filter((i) => i.id !== it.id); })}><Trash2 className="w-4 h-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        );
      })}
      <Card title={`BitePay service fees · ${REGION_LABEL[region]}`} hint="BitePay's own fee on money a customer processes. What a payment processor charges BitePay is set separately under Currencies, tax & costs.">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {CHANNELS.map((c) => (
            <label key={c} className="text-xs font-semibold text-muted-foreground grid gap-1">{CHANNEL_LABEL[c]} (%)
              {c === "cash" || c === "manual" ? <div className="h-10 flex items-center rounded-lg border px-3 text-muted-foreground">0% · No fee</div> : <Num label={`${CHANNEL_LABEL[c]} fee percent`} value={cat.fees[c]} onChange={(n) => edit((d) => { d.catalogs[region].fees[c] = Math.min(100, n); })} />}
            </label>
          ))}
        </div>
      </Card>
    </>
  );
}

function CostsView({ draft, edit }: EditProps) {
  return (
    <>
      <Card title="Currencies and exchange rates" hint="Rates are how many units of each currency equal 1 US dollar. They are used only when a payment is received in a different currency, and each billing record keeps the rate it was made with.">
        <div className="grid sm:grid-cols-2 gap-3">
          {CURRENCIES.map((c) => (
            <div key={c} className="border rounded-xl p-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <label className="flex items-center gap-2 font-bold text-sm"><input type="checkbox" className="w-5 h-5" checked={draft.currencies[c]} onChange={(e) => edit((d) => { d.currencies[c] = e.target.checked; })} /> {c}</label>
              {c === "USD" ? <span className="text-xs text-muted-foreground">Reference currency</span> : (
                <label className="text-xs text-muted-foreground grid gap-1">{c} for 1 USD
                  <Num label={`${c} for 1 USD`} value={draft.rates[c] ?? 0} onChange={(n) => edit((d) => { if (n > 0) d.rates[c] = n; else delete d.rates[c]; })} />
                  {!draft.rates[c] && <span className="text-warning">Not set</span>}
                </label>
              )}
            </div>
          ))}
        </div>
      </Card>
      <Card title="Country tax" hint="Added on top of quotations and billing for customers in that country. Countries not listed are billed without tax." action={<Button variant="outline" className="h-9" onClick={() => edit((d) => { d.taxes.push({ country: "", name: "VAT", percent: 0 }); })}><Plus className="w-4 h-4 mr-1" /> Add</Button>}>
        {draft.taxes.length === 0 ? <p className="text-sm text-muted-foreground">No country tax set.</p> : (
          <div className="space-y-2">
            {draft.taxes.map((t, i) => (
              <div key={i} className="grid grid-cols-[5rem_minmax(0,1fr)_6rem_auto] gap-2 items-center">
                <Input aria-label="Country code" placeholder="KE" maxLength={2} value={t.country} onChange={(e) => edit((d) => { const r = d.taxes[i]; if (r) r.country = e.target.value.toUpperCase(); })} className="h-10" />
                <Input aria-label="Tax name" placeholder="VAT" value={t.name} onChange={(e) => edit((d) => { const r = d.taxes[i]; if (r) r.name = e.target.value.slice(0, 30); })} className="h-10" />
                <Num label="Tax percent" value={t.percent} onChange={(n) => edit((d) => { const r = d.taxes[i]; if (r) r.percent = Math.min(100, n); })} />
                <button aria-label="Remove tax" className="p-2 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => edit((d) => { d.taxes.splice(i, 1); })}><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Country code, tax name, percent.</p>
          </div>
        )}
      </Card>
      <Card title="Payment processing costs" hint="What each payment processor charges BitePay. Kept separate from BitePay's service fees and reported as a cost, never as revenue." action={<Button variant="outline" className="h-9" onClick={() => edit((d) => { d.processor_costs.push({ id: newId("proc"), name: "", channel: "card", percent: 0, fixed: 0, currency: "USD" }); })}><Plus className="w-4 h-4 mr-1" /> Add</Button>}>
        {draft.processor_costs.length === 0 ? <p className="text-sm text-muted-foreground">No processor added. Add each one you use with its own charges.</p> : (
          <div className="space-y-3">
            {draft.processor_costs.map((p, i) => {
              const set = (fn: (r: typeof p) => void) => edit((d) => { const r = d.processor_costs[i]; if (r) fn(r); });
              return (
                <div key={p.id} className="border rounded-xl p-3 grid grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_6rem_6rem_5.5rem_auto] gap-2 items-end">
                  <label className="text-xs text-muted-foreground grid gap-1 col-span-2 lg:col-span-1">Processor name<Input aria-label="Processor name" value={p.name} onChange={(e) => set((r) => { r.name = e.target.value.slice(0, 40); })} className="h-10" /></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Used for<select aria-label="Used for" className={sel} value={p.channel} onChange={(e) => set((r) => { r.channel = e.target.value as Channel; })}>{CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Percent<Num label="Processor percent" value={p.percent} onChange={(n) => set((r) => { r.percent = Math.min(100, n); })} /></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Fixed<Num label="Processor fixed charge" value={p.fixed} onChange={(n) => set((r) => { r.fixed = n; })} /></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Currency<select aria-label="Fixed charge currency" className={sel} value={p.currency} onChange={(e) => set((r) => { r.currency = e.target.value as Currency; })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
                  <button aria-label="Remove processor" className="p-2 rounded-lg hover:bg-muted text-muted-foreground justify-self-end" onClick={() => edit((d) => { d.processor_costs.splice(i, 1); })}><Trash2 className="w-4 h-4" /></button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </>
  );
}

type Account = { id: string; name: string; owner: string; stores: number };

function CustomersView({ draft, edit, accounts }: EditProps & { accounts: Account[] }) {
  const [q, setQ] = useState("");
  const shown = accounts.filter((a) => `${a.name} ${a.owner}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 100);
  return (
    <Card title="Customer pricing regions" hint="Enter each customer's registered billing country (two-letter code, e.g. TZ, KE, GB). Customers with no country stay on the Tanzania catalog. A location or IP address is never used.">
      <Input aria-label="Search customers" placeholder="Search business or owner…" value={q} onChange={(e) => setQ(e.target.value)} className="h-10 mb-3" />
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">No customers found.</p> : (
        <div className="space-y-2">
          {shown.map((a) => {
            const cur = draft.accounts[a.id] ?? {};
            const set = (fn: (r: { country?: string; region?: Region }) => void) => edit((d) => { const r = { ...(d.accounts[a.id] ?? {}) }; fn(r); if (r.country || r.region) d.accounts[a.id] = r; else delete d.accounts[a.id]; });
            return (
              <div key={a.id} className="border rounded-xl p-3 grid sm:grid-cols-[minmax(0,1fr)_6rem_11rem_auto] gap-2 items-center">
                <div className="min-w-0"><div className="font-semibold truncate">{a.name}</div><div className="text-xs text-muted-foreground truncate">{a.owner || "Owner"} · {a.stores} store{a.stores === 1 ? "" : "s"}</div></div>
                <Input aria-label={`Billing country of ${a.name}`} placeholder="TZ" maxLength={2} value={cur.country ?? ""} onChange={(e) => set((r) => { const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, ""); if (v) r.country = v; else delete r.country; })} className="h-10" />
                <select aria-label={`Catalog for ${a.name}`} className={sel} value={cur.region ?? ""} onChange={(e) => set((r) => { if (e.target.value) r.region = e.target.value as Region; else delete r.region; })}>
                  <option value="">By billing country</option>
                  {REGIONS.map((r) => <option key={r} value={r}>Always {REGION_LABEL[r]}</option>)}
                </select>
                <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-muted text-foreground whitespace-nowrap justify-self-start">{REGION_LABEL[regionFor(draft, a.id)]}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function OffersView({ draft, edit }: EditProps) {
  return (
    <Card title="Promotional offers" hint="A percentage off, applied when its code is entered on a quotation. Leave the item types unticked to discount everything." action={<Button variant="outline" className="h-9" onClick={() => edit((d) => { d.promos.push({ id: newId("promo"), code: "", name: "", percent: 10, region: "international", kinds: [], active: true }); })}><Plus className="w-4 h-4 mr-1" /> New offer</Button>}>
      {draft.promos.length === 0 ? <p className="text-sm text-muted-foreground">No offers yet.</p> : (
        <div className="space-y-3">
          {draft.promos.map((p, i) => {
            const set = (fn: (r: typeof p) => void) => edit((d) => { const r = d.promos[i]; if (r) fn(r); });
            return (
              <div key={p.id} className="border rounded-xl p-3 space-y-2">
                <div className="grid grid-cols-2 lg:grid-cols-[8rem_minmax(0,1fr)_6rem_10rem_10rem] gap-2">
                  <label className="text-xs text-muted-foreground grid gap-1">Code<Input aria-label="Offer code" value={p.code} onChange={(e) => set((r) => { r.code = e.target.value.toUpperCase().replace(/\s/g, "").slice(0, 20); })} className="h-10" /></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Name<Input aria-label="Offer name" value={p.name} onChange={(e) => set((r) => { r.name = e.target.value.slice(0, 60); })} className="h-10" /></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Percent off<Num label="Percent off" value={p.percent} onChange={(n) => set((r) => { r.percent = Math.min(100, n); })} /></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Catalog<select aria-label="Offer catalog" className={sel} value={p.region} onChange={(e) => set((r) => { r.region = e.target.value as Region | "all"; })}><option value="all">Both catalogs</option>{REGIONS.map((r) => <option key={r} value={r}>{REGION_LABEL[r]}</option>)}</select></label>
                  <label className="text-xs text-muted-foreground grid gap-1">Ends (optional)<Input aria-label="Offer end date" type="date" value={p.ends_at ? new Date(p.ends_at).toISOString().slice(0, 10) : ""} onChange={(e) => set((r) => { const t = Date.parse(`${e.target.value}T23:59:59Z`); if (Number.isFinite(t)) r.ends_at = t; else delete r.ends_at; })} className="h-10" /></label>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                  {ITEM_KINDS.map((k) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" className="w-4 h-4" checked={p.kinds.includes(k)} onChange={(e) => set((r) => { r.kinds = e.target.checked ? [...r.kinds, k] : r.kinds.filter((x) => x !== k); })} /> {KIND_LABEL[k]}</label>)}
                  <label className="flex items-center gap-1.5 font-semibold ml-auto"><input type="checkbox" className="w-4 h-4" checked={p.active} onChange={(e) => set((r) => { r.active = e.target.checked; })} /> Active</label>
                  <button aria-label="Remove offer" className="p-2 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => edit((d) => { d.promos.splice(i, 1); })}><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function QuoteTotals({ q }: { q: Quote }) {
  const row = (l: string, v: string, bold = false) => <div className={`flex justify-between gap-3 ${bold ? "font-extrabold text-base border-t pt-2" : ""}`}><span>{l}</span><span className="whitespace-nowrap">{v}</span></div>;
  return (
    <div className="text-sm space-y-1 bg-muted/50 rounded-xl p-3">
      {q.lines.map((l, i) => <div key={i}>{row(`${l.name}${l.cycle ? ` · ${l.cycle === "annual" ? "yearly" : "monthly"}` : ""} × ${l.qty}`, formatMoney(l.total, q.currency))}</div>)}
      {q.discount > 0 && row(`Offer ${q.promo_code ?? ""}`, `-${formatMoney(q.discount, q.currency)}`)}
      {q.tax > 0 && row(`${q.tax_name} ${q.tax_percent}%`, formatMoney(q.tax, q.currency))}
      {row("Total", formatMoney(q.total, q.currency), true)}
    </div>
  );
}

function printQuotation(q: Quote, customer: string, invoice?: BillingRecord) {
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return false;
  const m = (n: number) => esc(formatMoney(n, q.currency));
  const rows = q.lines.map((l) => `<tr><td>${esc(l.name)}${l.cycle ? ` (${l.cycle === "annual" ? "yearly" : "monthly"})` : ""}</td><td class="r">${l.qty}</td><td class="r">${m(l.unit_price)}</td><td class="r">${m(l.total)}</td></tr>`).join("");
  const today = invoice ? new Date(invoice.created_at) : new Date();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>BitePay quotation</title><style>
    body{font-family:system-ui,Arial,sans-serif;color:#111;margin:40px;font-size:14px}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin-top:24px}
    th,td{padding:8px 6px;border-bottom:1px solid #ddd;text-align:left}.r{text-align:right}.t td{border:0}.b{font-weight:700;font-size:16px}.s{color:#555;font-size:12px}
  </style></head><body>
    <h1>BitePay — ${invoice ? `Invoice ${esc(invoice.number)}` : "Quotation"}</h1><p class="s">Computerized Africa Company Limited · ${esc(REGION_LABEL[q.region])} price list · ${today.toLocaleDateString("en-GB")}</p>
    <p><b>Prepared for:</b> ${esc(customer || "—")}${q.country ? ` · ${esc(q.country)}` : ""}</p>
    <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <table class="t" style="margin-top:12px"><tr><td class="r">Subtotal</td><td class="r" style="width:160px">${m(q.subtotal)}</td></tr>
    ${q.discount > 0 ? `<tr><td class="r">Offer ${esc(q.promo_code ?? "")}</td><td class="r">-${m(q.discount)}</td></tr>` : ""}
    ${q.tax > 0 ? `<tr><td class="r">${esc(q.tax_name ?? "Tax")} ${q.tax_percent}%</td><td class="r">${m(q.tax)}</td></tr>` : ""}
    <tr class="b"><td class="r">Total (${q.currency})</td><td class="r">${m(q.total)}</td></tr></table>
    <p class="s" style="margin-top:32px">${invoice ? `Paid ${esc(invoice.reference)} · Received ${esc(formatMoney(invoice.settlement_amount, invoice.settlement_currency))} · ${esc(invoice.status)}` : "Valid for 30 days from the date above."} Prices are in ${q.currency}.</p>
  </body></html>`);
  w.document.close();
  setTimeout(() => w.print(), 250);
  return true;
}

type DraftLine = { item_id: string; qty: number; cycle: Cycle; unit_price?: number };

function QuotesView({ cfg, accounts, records, onRecord, onVoid, flash, unsaved }: {
  cfg: CommercialConfig; accounts: Account[]; records: BillingRecord[];
  onRecord: ReturnType<typeof useStore>["recordBilling"]; onVoid: ReturnType<typeof useStore>["voidBilling"]; flash: (m: string) => void; unsaved: boolean;
}) {
  const [orgId, setOrgId] = useState("");
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState<Region>("international");
  const [mode, setMode] = useState<"items" | "fee">("items");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [promo, setPromo] = useState("");
  const [feeChannel, setFeeChannel] = useState<Channel>("card");
  const [volume, setVolume] = useState(0);
  const [method, setMethod] = useState<Channel>("bank");
  const [reference, setReference] = useState("");
  const [settleCur, setSettleCur] = useState<Currency | "">("");
  const [settleAmt, setSettleAmt] = useState(0);
  const [procId, setProcId] = useState("");
  const [procCost, setProcCost] = useState(0);
  const cat = cfg.catalogs[region];
  const pickAccount = (id: string) => {
    setOrgId(id);
    const a = accounts.find((x) => x.id === id);
    if (!a) return;
    setName(a.name); setCountry(cfg.accounts[id]?.country ?? ""); setRegion(regionFor(cfg, id)); setLines([]);
  };
  const result = mode === "fee" ? feeQuote(cfg, region, feeChannel, volume, country || undefined)
    : buildQuote(cfg, { region, ...(country ? { country } : {}), ...(promo.trim() ? { promo_code: promo } : {}), lines: lines.map((l) => ({ item_id: l.item_id, qty: l.qty, cycle: l.cycle, ...(l.unit_price != null ? { unit_price: l.unit_price } : {}) })) });
  const quote = result.ok ? result.quote : null;
  const sc: Currency = settleCur || cat.currency;
  const proc = cfg.processor_costs.find((p) => p.id === procId);
  const pickProc = (id: string) => { setProcId(id); const p = cfg.processor_costs.find((x) => x.id === id); setProcCost(p && quote ? processorCostOf(cfg, p, sc === quote.currency ? quote.total : settleAmt, sc) : 0); };
  const addLine = (id: string) => { if (id && !lines.some((l) => l.item_id === id)) setLines([...lines, { item_id: id, qty: 1, cycle: "monthly" }]); };
  const setLine = (i: number, patch: Partial<DraftLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const record = () => {
    if (!quote) return;
    const r = onRecord({ org_id: orgId, customer_name: name, quote, method, reference,
      ...(mode === "fee" ? { volume } : {}), ...(sc !== quote.currency ? { settlement_currency: sc, settlement_amount: settleAmt } : {}),
      ...(proc ? { processor_name: proc.name } : {}), ...(procCost > 0 ? { processor_cost: procCost } : {}) });
    if (!r.ok) { flash(r.reason); return; }
    flash(`${r.value.number} recorded.`); setLines([]); setReference(""); setVolume(0); setSettleAmt(0); setProcCost(0); setProcId(""); setPromo("");
  };
  return (
    <>
      {unsaved && <p className="text-sm bg-warning/10 border border-warning/40 text-foreground rounded-xl px-4 py-3">Save your pricing changes first. Quotations use the saved prices.</p>}
      <Card title="New quotation or billing record" hint="Prices come from the customer's catalog. Recording a payment is for money you have already received and checked; nothing is charged from here.">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="text-xs font-semibold text-muted-foreground grid gap-1">Customer
            <select aria-label="Customer" className={sel} value={orgId} onChange={(e) => pickAccount(e.target.value)}>
              <option value="">New prospect (quotation only)</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted-foreground grid gap-1">Business name<Input aria-label="Business name" value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} className="h-10" /></label>
          <label className="text-xs font-semibold text-muted-foreground grid gap-1">Billing country
            <Input aria-label="Billing country" placeholder="KE" maxLength={2} value={country} onChange={(e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, ""); setCountry(v); if (!orgId && v.length === 2) { setRegion(regionOfCountry(cfg, v)); setLines([]); } }} className="h-10" />
          </label>
          <div className="text-xs font-semibold text-muted-foreground grid gap-1">Catalog<RegionToggle label="Quotation catalog" value={region} onChange={(r) => { setRegion(r); setLines([]); }} /></div>
        </div>
        <div role="group" aria-label="What to bill" className="inline-flex rounded-xl border bg-surface p-1 mt-4">
          {([["items", "Plans, add-ons, services, SMS"], ["fee", "Transaction service fee"]] as const).map(([id, l]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={`h-8 px-3 rounded-lg text-xs font-bold ${mode === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>)}
        </div>

        {mode === "items" ? (
          <div className="mt-3 space-y-2">
            <select aria-label="Add item" className={`${sel} w-full`} value="" onChange={(e) => addLine(e.target.value)}>
              <option value="">+ Add an item…</option>
              {ITEM_KINDS.map((k) => <optgroup key={k} label={KIND_LABEL[k]}>{cat.items.filter((i) => i.kind === k && i.active).map((i) => <option key={i.id} value={i.id}>{i.name} — {i.from ? "from " : ""}{formatMoney(i.price, cat.currency)} {PER_LABEL[i.per]}</option>)}</optgroup>)}
            </select>
            {lines.map((l, i) => {
              const it = findItem(cat, l.item_id);
              if (!it) return null;
              const listed = cyclePrice(cat, it, l.cycle);
              return (
                <div key={l.item_id} className="border rounded-xl p-3 grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_7rem_5rem_8rem_auto] gap-2 items-center">
                  <div className="font-semibold text-sm min-w-0 truncate col-span-2 sm:col-span-1">{it.name}</div>
                  {it.per === "month" ? <select aria-label={`Billing period for ${it.name}`} className={sel} value={l.cycle} onChange={(e) => { const { unit_price: _u, ...rest } = l; setLines(lines.map((x, j) => (j === i ? { ...rest, cycle: e.target.value as Cycle } : x))); }}><option value="monthly">Monthly</option><option value="annual">Yearly</option></select> : <span className="text-xs text-muted-foreground">{PER_LABEL[it.per]}</span>}
                  <Num label={`Quantity of ${it.name}`} step="1" value={l.qty} onChange={(n) => setLine(i, { qty: Math.max(1, Math.round(n)) })} />
                  {it.from ? <Num label={`Agreed price for ${it.name}`} value={l.unit_price ?? listed} onChange={(n) => setLine(i, { unit_price: n })} /> : <span className="text-sm font-semibold whitespace-nowrap">{formatMoney(listed, cat.currency)}</span>}
                  <button aria-label={`Remove ${it.name}`} className="p-2 rounded-lg hover:bg-muted text-muted-foreground justify-self-end" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></button>
                </div>
              );
            })}
            <label className="text-xs font-semibold text-muted-foreground grid gap-1 max-w-xs">Offer code (optional)<Input aria-label="Offer code for quotation" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} className="h-10" /></label>
          </div>
        ) : (
          <div className="mt-3 grid sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-muted-foreground grid gap-1">Payment type<select aria-label="Payment type" className={sel} value={feeChannel} onChange={(e) => setFeeChannel(e.target.value as Channel)}>{CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]} — {cat.fees[c]}%</option>)}</select></label>
            <label className="text-xs font-semibold text-muted-foreground grid gap-1">Amount the customer processed ({cat.currency})<Num label="Processed amount" value={volume} onChange={setVolume} /><span className="font-normal text-muted-foreground">This amount is the customer's money, not BitePay revenue. Only the fee is revenue.</span></label>
          </div>
        )}

        <div className="mt-4">
          {quote ? <QuoteTotals q={quote} /> : (lines.length > 0 || mode === "fee") && !result.ok && <p role="alert" className="text-sm text-destructive">{result.reason}</p>}
        </div>
        {quote && (
          <>
            <div className="mt-3"><Button variant="outline" className="h-10" onClick={() => { if (!printQuotation(quote, name)) flash("Allow pop-ups to print the quotation."); }}><Printer className="w-4 h-4 mr-1.5" /> Print quotation</Button></div>
            <div className="mt-4 border-t pt-4">
              <h4 className="font-bold text-sm">Record as paid</h4>
              {!orgId ? <p className="text-xs text-muted-foreground mt-1">Choose an existing customer above to record a payment.</p> : (
                <>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-2">
                    <label className="text-xs font-semibold text-muted-foreground grid gap-1">Paid by<select aria-label="Paid by" className={sel} value={method} onChange={(e) => setMethod(e.target.value as Channel)}><option value="bank">Bank transfer</option><option value="mobile_money">Mobile money</option><option value="card">Card</option><option value="cash">Cash</option><option value="manual">Other</option></select></label>
                    <label className="text-xs font-semibold text-muted-foreground grid gap-1">Payment reference<Input aria-label="Payment reference" value={reference} onChange={(e) => setReference(e.target.value.slice(0, 60))} className="h-10" /></label>
                    <label className="text-xs font-semibold text-muted-foreground grid gap-1">Received in<select aria-label="Received in" className={sel} value={sc} onChange={(e) => setSettleCur(e.target.value as Currency)}>{CURRENCIES.filter((c) => cfg.currencies[c] || c === quote.currency).map((c) => <option key={c}>{c}</option>)}</select></label>
                    {sc !== quote.currency && <label className="text-xs font-semibold text-muted-foreground grid gap-1">Amount received ({sc})<Num label="Amount received" value={settleAmt} onChange={setSettleAmt} /><span className="font-normal text-muted-foreground">The invoice stays in {quote.currency}.</span></label>}
                    <label className="text-xs font-semibold text-muted-foreground grid gap-1">Processor (optional)<select aria-label="Processor" className={sel} value={procId} onChange={(e) => pickProc(e.target.value)}><option value="">None</option>{cfg.processor_costs.map((p) => <option key={p.id} value={p.id}>{p.name || "Unnamed"}</option>)}</select></label>
                    <label className="text-xs font-semibold text-muted-foreground grid gap-1">Processing cost ({sc})<Num label="Processing cost" value={procCost} onChange={setProcCost} /></label>
                  </div>
                  <Button className="h-11 mt-3" onClick={record}>Record payment of {formatMoney(quote.total, quote.currency)}</Button>
                  {quote.lines.some((l) => l.kind === "plan") && <p className="text-xs text-muted-foreground mt-2">This activates the package for the paid period on every store of this customer.</p>}
                </>
              )}
            </div>
          </>
        )}
      </Card>

      <Card title={`Billing records (${records.length})`} hint="Each record keeps its own currency, prices, tax and exchange rate. Records are never deleted; a wrong one is cancelled with a reason." action={<Button variant="outline" className="h-9" onClick={() => exportBilling(records)}><Download className="w-4 h-4 mr-1" /> CSV</Button>}>
        {records.length === 0 ? <p className="text-sm text-muted-foreground">No billing recorded yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="pb-2">Number</th><th className="pb-2">Date</th><th className="pb-2">Customer</th><th className="pb-2">Catalog</th><th className="pb-2 text-right">Total</th><th className="pb-2 text-right">Received</th><th /></tr></thead>
              <tbody>
                {records.slice(0, 200).map((r) => (
                  <tr key={r.id} className={`border-t ${r.status === "void" ? "text-muted-foreground line-through" : ""}`}>
                    <td className="py-2 pr-2 font-semibold whitespace-nowrap">{r.number}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{new Date(r.created_at).toLocaleDateString("en-GB")}</td>
                    <td className="py-2 pr-2">{r.customer_name}<div className="text-xs text-muted-foreground no-underline">{r.lines.map((l) => l.name).join(", ")}</div></td>
                    <td className="py-2 pr-2 whitespace-nowrap">{REGION_LABEL[r.region]}</td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">{formatMoney(r.total, r.currency)}</td>
                    <td className="py-2 pr-2 text-right whitespace-nowrap">{formatMoney(r.settlement_amount, r.settlement_currency)}</td>
                    <td className="py-2 text-right whitespace-nowrap"><Button size="icon" variant="ghost" aria-label={`Print ${r.number}`} onClick={() => printQuotation(r, r.customer_name, r)}><Printer className="w-4 h-4" /></Button>{r.status === "paid" && <button aria-label={`Cancel ${r.number}`} className="p-2 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => { const why = window.prompt(`Why is ${r.number} being cancelled? The package days already given are not removed.`); if (why != null) { const x = onVoid(r.id, why); flash(x.ok ? `${r.number} cancelled.` : x.reason); } }}><Ban className="w-4 h-4" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function RevenueView({ records, legacy }: { records: BillingRecord[]; legacy: { amount: number; at: number }[] }) {
  const [days, setDays] = useState(30);
  const from = days === 0 ? 0 : Date.now() - days * DAY;
  const rep = useMemo(() => revenueReport(records, legacy, from), [records, legacy, from]);
  const rows: [string, Money][] = [
    ...REGIONS.flatMap((r) => REVENUE_GROUPS.map((g): [string, Money] => [`${r === "local" ? (g === "subscription" ? "Tanzania" : "Local") : "International"} ${GROUP_LABEL[g]}`, rep.revenue[r][g]])),
  ];
  const costs: [string, Money][] = [["Gateway processing costs", rep.gateway_costs], ["Foreign exchange gain or loss", rep.fx], ["Tax collected (not revenue)", rep.tax]];
  const volume: [string, Money][] = REGIONS.map((r) => [`${r === "local" ? "Local" : "International"} transaction volume`, rep.volume[r]]);
  const csv = () => {
    const all = [["line", ...CURRENCIES], ...[...rows, ...costs, ...volume].map(([l, m]) => [l, ...CURRENCIES.map((c) => m[c] ?? 0)])];
    const url = URL.createObjectURL(new Blob([all.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `bitepay-revenue-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const table = (list: [string, Money][]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[520px]">
        <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="pb-2" />{CURRENCIES.map((c) => <th key={c} className="pb-2 text-right">{c}</th>)}</tr></thead>
        <tbody>{list.map(([l, m]) => <tr key={l} className="border-t"><td className="py-2 pr-2 font-medium">{l}</td>{CURRENCIES.map((c) => <td key={c} className="py-2 text-right whitespace-nowrap">{m[c] ? formatMoney(m[c] ?? 0, c) : "—"}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
  return (
    <>
      <Card title="Recognised BitePay revenue" hint="After offers and before tax, each amount in the currency it was billed in. Currencies are never added together." action={
        <div className="flex gap-2 items-center">
          <select aria-label="Period" className={sel} value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option><option value={0}>All time</option></select>
          <Button variant="outline" className="h-10" onClick={csv}><Download className="w-4 h-4 mr-1" /> CSV</Button>
        </div>}>
        {table(rows)}
        <p className="text-xs text-muted-foreground mt-3">{rep.records} payment{rep.records === 1 ? "" : "s"} in this period, including Lipa Namba package payments you approved.</p>
      </Card>
      <Card title="Costs and adjustments" hint="Processing costs and exchange differences are shown in the currency the money was received in.">{table(costs)}</Card>
      <Card title="Transaction volume" hint="Money customers processed that a service fee was charged on. This is not BitePay revenue; only the fee above is.">{table(volume)}</Card>
    </>
  );
}

function exportBilling(records: BillingRecord[]) {
  const header = ["Invoice", "Date", "Customer", "Region", "Country", "Status", "Item", "Kind", "Quantity", "Period", "Currency", "Unit price", "Discount", "Net revenue", "Invoice tax", "Invoice total", "Paid via", "Reference", "Settlement currency", "Settlement amount", "Rate", "Processor", "Processor cost", "Processed volume"];
  const rows = records.flatMap((r) => r.lines.map((l, i) => [r.number, new Date(r.created_at).toISOString(), r.customer_name, r.region, r.country ?? "", r.status, l.name, l.kind, l.qty, l.cycle ?? "", r.currency, l.unit_price, l.discount, l.net, i === 0 ? r.tax : "", i === 0 ? r.total : "", r.method, r.reference, r.settlement_currency, i === 0 ? r.settlement_amount : "", r.rate_used ?? "", r.processor_name ?? "", i === 0 ? r.processor_cost : "", i === 0 ? r.volume ?? "" : ""]));
  const text = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" })); const a = document.createElement("a"); a.href = url; a.download = "bitepay-commercial-billing.csv"; a.click(); URL.revokeObjectURL(url);
}
