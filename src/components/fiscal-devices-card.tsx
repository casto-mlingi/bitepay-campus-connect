import { useCallback, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Cpu, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SheetDialog } from "@/components/sheet-dialog";
import { FiscalJobActions, JobChip, type JobView } from "@/components/fiscal-job";
import { useVisibleInterval } from "@/hooks/use-visible-interval";
import { useStore, type Store } from "@/lib/store";
import { TAX_CODES, type TaxCode } from "@/lib/vat";
import { PAY_KINDS, PAY_LABEL, defaultPayMap, defaultTaxMap, MAX_FIELDS, FISCAL_PULL_PATH, type FiscalMode, type PayKind } from "@/lib/fiscal";
import { fiscalOverview, saveFiscalDevice, issueFiscalKey, revokeFiscalKey, retireFiscalDevice, testFiscalDevice, fiscalJobStatus } from "@/lib/fiscal.functions";
import type { PublicDevice } from "@/lib/fiscal.server";

type Overview = { now: number; devices: (PublicDevice & { counts: { open: number; problems: number; done: number } })[]; attention: JobView[] };
type Test = { state: "running" | "ok" | "fail"; text: string };

const HEALTH: Record<string, { text: string; cls: string }> = {
  online: { text: "Bridge online", cls: "bg-emerald-100 text-emerald-800" },
  offline: { text: "Bridge not answering", cls: "bg-red-100 text-red-800" },
  never: { text: "Bridge not connected yet", cls: "bg-amber-100 text-amber-900" },
  manual: { text: "Number typed by hand", cls: "bg-muted text-muted-foreground" },
};

const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };

const CopyRow = ({ label, value, hint }: { label: string; value: string; hint?: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border p-3">
      <div className="text-[11px] uppercase tracking-wide font-bold text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="font-mono text-base font-bold break-all select-all">{value}</span>
        <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => { void navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}<span className="sr-only">Copy</span>
        </Button>
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
};

/** The pairing key, shown once, with what to type into the bridge program. */
function KeyDialog({ name, display, onClose }: { name: string; display: string; onClose: () => void }) {
  const server = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <SheetDialog title={`Pairing key · ${name}`} onClose={onClose}>
      <div className="mt-3 grid gap-3 text-sm">
        <p className="text-xs text-muted-foreground">Type these two into the bridge program on the shop computer. The key is shown only now. If it is lost, make a new key.</p>
        <CopyRow label="Server address" value={server} hint="The bridge adds the rest by itself." />
        <CopyRow label="Pairing key" value={display} hint="Capital letters and numbers. Dashes are optional." />
        <ol className="list-decimal pl-5 text-xs space-y-1 text-muted-foreground">
          <li>On the computer next to the machine, open the <b>efd-bridge</b> folder (see docs/efd-devices.md).</li>
          <li>Copy <b>config.example.json</b> to <b>config.json</b> and type the server address and the pairing key.</li>
          <li>Run <b>node bridge.mjs</b>. This page shows <b>Bridge online</b> within seconds.</li>
          <li>Press <b>Test the machine</b> to see that it answers.</li>
        </ol>
        <Button type="button" className="h-11 rounded-xl" onClick={onClose}>I have saved the key</Button>
      </div>
    </SheetDialog>
  );
}

type FieldRow = { name: string; value: string; secret: boolean; has_value: boolean };

function DeviceForm({ store, device, onClose, onSaved }: { store: Store; device: PublicDevice | null; onClose: () => void; onSaved: (key: { display: string; name: string } | null) => void }) {
  const save = useServerFn(saveFiscalDevice);
  const c = device?.config;
  const [label, setLabel] = useState(device?.label ?? "");
  const [brand, setBrand] = useState(device?.brand ?? "");
  const [model, setModel] = useState(device?.model ?? "");
  const [serial, setSerial] = useState(device?.serial ?? "");
  const [mode, setMode] = useState<FiscalMode>(device?.mode ?? "bridge");
  const [enabled, setEnabled] = useState(device?.enabled ?? true);
  const [host, setHost] = useState(c?.host ?? "");
  const [port, setPort] = useState(c?.port != null ? String(c.port) : "");
  const [driver, setDriver] = useState(c?.driver ?? "simulator");
  const [fields, setFields] = useState<FieldRow[]>(c?.fields ?? []);
  const [tax, setTax] = useState<Record<TaxCode, string>>(c?.tax_map ?? defaultTaxMap());
  const [pay, setPay] = useState<Record<PayKind, string>>(c?.pay_map ?? defaultPayMap());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const setField = (i: number, patch: Partial<FieldRow>) => setFields((p) => p.map((f, k) => (k === i ? { ...f, ...patch } : f)));

  const submit = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await save({ data: { store_id: store.id, id: device?.id ?? null, device: {
        label, brand, model, serial, mode, enabled,
        config: { host, port: port.trim() === "" ? null : port, driver, fields: fields.map((f) => ({ name: f.name, value: f.value, secret: f.secret })), tax_map: tax, pay_map: pay },
      } } });
      onSaved(r.key ? { display: r.key.display, name: r.device.label } : null);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not save the machine."); }
    setBusy(false);
  };

  const lbl = "text-xs font-semibold text-muted-foreground";
  return (
    <SheetDialog wide title={device ? `Edit ${device.label}` : "Add a fiscal machine"} onClose={onClose}>
      <div className="mt-3 grid gap-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2"><div className={lbl}>Name (shown to cashiers)</div><Input aria-label="Machine name" className="h-11" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Till 1 EFD" /></label>
          <label><div className={lbl}>Brand</div><Input aria-label="Brand" className="h-11" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="As written on the machine" /></label>
          <label><div className={lbl}>Model</div><Input aria-label="Model" className="h-11" value={model} onChange={(e) => setModel(e.target.value)} /></label>
          <label className="sm:col-span-2"><div className={lbl}>Serial number (optional)</div><Input aria-label="Serial number" className="h-11" value={serial} onChange={(e) => setSerial(e.target.value)} /></label>
        </div>

        <div role="radiogroup" aria-label="How BytePay works with this machine" className="grid gap-2 sm:grid-cols-2">
          {([["bridge", "Automatic, through a bridge program", "A small program on a shop computer sends each sale to the machine and brings back its receipt number."], ["manual", "Cashier types the receipt number", "Use this when the machine cannot take sales from a computer. BytePay keeps the number the cashier types from the slip."]] as const).map(([v, t, h]) => (
            <label key={v} className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer ${mode === v ? "border-primary bg-primary/5" : ""}`}>
              <input type="radio" name="fiscal-mode" checked={mode === v} onChange={() => setMode(v)} className="mt-1 w-4 h-4 accent-primary" />
              <span className="min-w-0"><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted-foreground">{h}</span></span>
            </label>
          ))}
        </div>

        {mode === "bridge" && <>
          <div className="rounded-xl border p-3 grid gap-3">
            <div>
              <div className="font-semibold">How the bridge reaches the machine</div>
              <p className="text-xs text-muted-foreground">Ask the supplier who installed the machine for its manual. It says which settings the machine needs. The bridge program on the shop computer uses them, not the browser.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
              <label><div className={lbl}>Address of the machine</div><Input aria-label="Address of the machine" className="h-11 font-mono" value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.50 or COM3" /></label>
              <label><div className={lbl}>Port</div><Input aria-label="Port" className="h-11 font-mono" inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="3999" /></label>
              <label className="sm:col-span-2"><div className={lbl}>Driver (the bridge's name for this machine's language)</div><Input aria-label="Driver" className="h-11 font-mono" value={driver} onChange={(e) => setDriver(e.target.value.toLowerCase())} placeholder="simulator" />
                <span className="mt-1 block text-xs text-muted-foreground"><b>simulator</b> only pretends to print, so you can test BytePay without a machine. For a real machine use the driver name your installer gives you.</span></label>
            </div>
            <div className="grid gap-2">
              <div className={lbl}>More settings from the manual (any you need)</div>
              {fields.map((f, i) => (
                <div key={i} className="grid gap-2 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center">
                  <Input aria-label={`Setting ${i + 1} name`} className="h-10" value={f.name} onChange={(e) => setField(i, { name: e.target.value })} placeholder="Name, e.g. Baud rate" />
                  <Input aria-label={`Setting ${i + 1} value`} className="h-10 font-mono" type={f.secret ? "password" : "text"} value={f.value} onChange={(e) => setField(i, { value: e.target.value })} placeholder={f.secret && f.has_value ? "Saved. Leave empty to keep" : "Value"} autoComplete="off" />
                  <button type="button" aria-label={`Remove setting ${i + 1}`} className="h-10 w-10 rounded-lg border flex items-center justify-center" onClick={() => setFields((p) => p.filter((_, k) => k !== i))}><Trash2 className="w-4 h-4" /></button>
                  <label className="col-span-3 -mt-1 flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" className="w-4 h-4" checked={f.secret} onChange={(e) => setField(i, { secret: e.target.checked })} />Hide this value after saving (for passwords). Only the bridge receives it.</label>
                </div>
              ))}
              {fields.length < MAX_FIELDS && <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setFields((p) => [...p, { name: "", value: "", secret: false, has_value: false }])}><Plus className="w-4 h-4 mr-1" />Add a setting</Button>}
            </div>
          </div>

          <details className="rounded-xl border p-3">
            <summary className="cursor-pointer font-semibold">Tax and payment names on this machine</summary>
            <p className="mt-2 text-xs text-muted-foreground">The machine has its own names or numbers for tax groups and payment types. Type what the manual says. The usual BytePay codes are already filled in.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {TAX_CODES.map((t) => (
                <label key={t.code} className="grid grid-cols-[minmax(0,1fr)_100px] items-center gap-2"><span className="text-xs">Code {t.code} · {t.label}</span><Input aria-label={`Machine name for tax code ${t.code}`} className="h-10 font-mono" value={tax[t.code]} onChange={(e) => setTax((p) => ({ ...p, [t.code]: e.target.value }))} /></label>
              ))}
              {PAY_KINDS.map((k) => (
                <label key={k} className="grid grid-cols-[minmax(0,1fr)_100px] items-center gap-2"><span className="text-xs">{PAY_LABEL[k]}</span><Input aria-label={`Machine name for ${PAY_LABEL[k]}`} className="h-10 font-mono" value={pay[k]} onChange={(e) => setPay((p) => ({ ...p, [k]: e.target.value }))} /></label>
              ))}
            </div>
          </details>
        </>}

        <div className="flex items-center justify-between gap-3 border rounded-lg p-3">
          <Label htmlFor="fiscal-enabled" className="grid gap-1 cursor-pointer"><span className="font-semibold text-sm">Use this machine</span><span className="text-xs font-normal text-muted-foreground">Off: tills stop sending receipts to it. Nothing is deleted.</span></Label>
          <Switch id="fiscal-enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>

        {msg && <p role="alert" className="text-xs font-semibold text-destructive">{msg}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" className="h-11 rounded-xl" disabled={busy || !label.trim()} onClick={() => void submit()}>{device ? "Save changes" : "Save machine"}</Button>
          <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </SheetDialog>
  );
}

/** Owner settings for fiscal machines (EFD): add any kind of machine, describe how to reach it, pair the bridge, test. */
export function FiscalDevicesCard({ store }: { store: Store }) {
  const { can } = useStore();
  const overview = useServerFn(fiscalOverview), issue = useServerFn(issueFiscalKey), revoke = useServerFn(revokeFiscalKey), retire = useServerFn(retireFiscalDevice), test = useServerFn(testFiscalDevice), status = useServerFn(fiscalJobStatus);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<PublicDevice | "new" | null>(null);
  const [key, setKey] = useState<{ display: string; name: string } | null>(null);
  const [tests, setTests] = useState<Record<string, Test>>({});
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try { setData((await overview({ data: { store_id: store.id } })) as unknown as Overview); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the machines."); }
  }, [overview, store.id]);
  useVisibleInterval(load, 5000, true, [store.id]);

  const runTest = async (d: PublicDevice) => {
    setTests((p) => ({ ...p, [d.id]: { state: "running", text: "Waiting for the bridge…" } }));
    try {
      const { job_id } = await test({ data: { store_id: store.id, device_id: d.id } });
      const end = Date.now() + 30_000;
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const { job } = await status({ data: { store_id: store.id, job_id } });
        if (job?.status === "done") { setTests((p) => ({ ...p, [d.id]: { state: "ok", text: `The machine answered${job.device_serial ? ` (serial ${job.device_serial})` : ""}.` } })); break; }
        if (job && (job.status === "failed" || job.status === "needs_check" || job.status === "cancelled")) { setTests((p) => ({ ...p, [d.id]: { state: "fail", text: job.error || "The machine did not answer." } })); break; }
        if (Date.now() > end) { setTests((p) => ({ ...p, [d.id]: { state: "fail", text: "No answer in 30 seconds. Is the bridge program running on the shop computer?" } })); break; }
      }
    } catch (e) { setTests((p) => ({ ...p, [d.id]: { state: "fail", text: e instanceof Error ? e.message : "The test could not start." } })); }
    void load();
  };

  const newKey = async (d: PublicDevice) => {
    if (!window.confirm(`Make a new pairing key for ${d.label}? The bridge stops working until you type the new key into it.`)) return;
    try { const r = await issue({ data: { store_id: store.id, device_id: d.id } }); setKey({ display: r.display, name: d.label }); void load(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Could not make a key."); }
  };
  const stopKey = async (d: PublicDevice) => {
    if (!window.confirm(`Stop the bridge of ${d.label}? Receipts wait until you make a new key.`)) return;
    try { await revoke({ data: { store_id: store.id, device_id: d.id } }); void load(); } catch (e) { setMsg(e instanceof Error ? e.message : "Could not stop the bridge."); }
  };
  const remove = async (d: PublicDevice) => {
    if (!window.confirm(`Remove ${d.label}? Receipts it already printed stay on record. Waiting receipts are cancelled.`)) return;
    try { await retire({ data: { store_id: store.id, device_id: d.id } }); void load(); } catch (e) { setMsg(e instanceof Error ? e.message : "Could not remove the machine."); }
  };

  const devices = data?.devices ?? [];
  const canSkip = can("team.manage_cashier");
  return (
    <section className="max-w-2xl bg-surface border rounded-2xl p-4 sm:p-6 space-y-4" aria-label="Fiscal machines">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><Cpu className="w-5 h-5 text-primary" /><h2 className="font-bold">Fiscal machines (EFD)</h2></div>
          <p className="text-sm text-muted-foreground mt-1">Add the fiscal machine of each till, whatever the brand. BytePay sends every finished sale to it and keeps the fiscal receipt number against the sale.</p>
        </div>
        <Button type="button" className="shrink-0 h-10 rounded-xl" onClick={() => setEditing("new")}><Plus className="w-4 h-4 mr-1" />Add</Button>
      </div>
      <p className="rounded-xl bg-amber-50 text-amber-900 p-3 text-xs">Before you rely on this, ask the supplier who installed the machine: <b>does this exact model accept sales from a computer</b>, and which driver or manual describes it? Many machines only report to TRA and cannot print what a computer sends. BytePay marks a sale as fiscal only after the machine gives back its receipt number.</p>

      {error && <p role="alert" className="text-xs font-semibold text-destructive">{error}</p>}
      {!data && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {data && !devices.length && <p className="text-sm text-muted-foreground rounded-xl border border-dashed p-4">No machine yet. Press Add, give it a name and say how it connects. You can try everything first with the <b>simulator</b> driver.</p>}

      <ul className="grid gap-3">
        {devices.map((d) => {
          const h = HEALTH[d.health];
          const t = tests[d.id];
          return (
            <li key={d.id} className="rounded-xl border p-3 grid gap-2" data-testid={`fiscal-device-${d.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{d.label}</span>
                <span className="text-xs text-muted-foreground">{[d.brand, d.model, d.serial && `SN ${d.serial}`].filter(Boolean).join(" · ")}</span>
                {!d.enabled && <span className="text-xs font-bold rounded-full bg-muted px-2 py-0.5">Switched off</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-1 font-bold ${h.cls}`}>{h.text}</span>
                {d.mode === "bridge" && d.last_seen != null && <span className="text-muted-foreground">last seen {ago(data!.now - d.last_seen)}{d.bridge_driver ? ` · driver ${d.bridge_driver}` : ""}{d.bridge_version ? ` · v${d.bridge_version}` : ""}</span>}
                {d.mode === "bridge" && !d.has_key && <span className="font-semibold text-amber-800">No pairing key. Make one.</span>}
                <span className="text-muted-foreground">{d.counts.done} printed{d.counts.open ? ` · ${d.counts.open} waiting` : ""}{d.counts.problems ? ` · ${d.counts.problems} need you` : ""}</span>
              </div>
              {t && <p role="status" className={`text-xs font-semibold ${t.state === "ok" ? "text-emerald-700" : t.state === "fail" ? "text-destructive" : "text-muted-foreground"}`}>{t.text}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setEditing(d)}>Edit</Button>
                {d.mode === "bridge" && <Button type="button" size="sm" variant="outline" disabled={!d.has_key || !d.enabled || t?.state === "running"} onClick={() => void runTest(d)}>Test the machine</Button>}
                {d.mode === "bridge" && <Button type="button" size="sm" variant="outline" onClick={() => void newKey(d)}>{d.has_key ? "New pairing key" : "Make pairing key"}</Button>}
                {d.mode === "bridge" && d.has_key && <Button type="button" size="sm" variant="outline" onClick={() => void stopKey(d)}>Stop the bridge</Button>}
                <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(d)}>Remove</Button>
              </div>
            </li>
          );
        })}
      </ul>

      {data && data.attention.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50/50 p-3 grid gap-3" aria-label="Receipts that need you">
          <div className="font-semibold text-sm text-red-900">Receipts that need you ({data.attention.length})</div>
          {data.attention.map((j) => (
            <div key={j.id} className="rounded-lg bg-background border p-3" data-testid={`fiscal-attention-${j.id}`}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <JobChip job={j} />
                <span className="font-mono text-muted-foreground">{j.kind === "refund" ? "Credit note" : "Sale"} {j.ref.slice(0, 8)}</span>
                <span className="text-muted-foreground">{devices.find((d) => d.id === j.device_id)?.label}</span>
              </div>
              {(j.status === "queued" || j.status === "sending") && <p className="mt-1 text-xs text-muted-foreground">Still waiting for the bridge. Check that the bridge program is running.</p>}
              <FiscalJobActions storeId={store.id} job={j} canSkip={canSkip} onChanged={() => void load()} />
            </div>
          ))}
        </div>
      )}

      {msg && <p role="alert" className="text-xs font-semibold text-destructive">{msg}</p>}
      <p className="text-xs text-muted-foreground">The bridge asks BytePay at <span className="font-mono">{FISCAL_PULL_PATH}</span>. BytePay never connects into your shop network. Full steps: docs/efd-devices.md.</p>

      {editing && <DeviceForm store={store} device={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(k) => { setEditing(null); if (k) setKey(k); void load(); }} />}
      {key && <KeyDialog name={key.name} display={key.display} onClose={() => setKey(null)} />}
    </section>
  );
}
