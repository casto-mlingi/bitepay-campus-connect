import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BatteryLow, ChevronDown, ChevronUp, MapPin, PhoneOff, Satellite } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { LiveMap, type MapMarker } from "@/components/live-map";
import { useVisibleInterval } from "@/hooks/use-visible-interval";
import { liveRidersFn } from "@/lib/tracking.functions";
import { agoText } from "@/components/rider-tracking";
import { SILENT_AFTER_MS } from "@/lib/tracking";
import type { Store } from "@/lib/store";

type Data = Awaited<ReturnType<typeof liveRidersFn>>;

/**
 * Counter view of the riders on the road: a map with each rider's dot, and one line per rider that says
 * how fast he is going, when his phone last reported, and whether it has gone quiet.
 * Only drawn when the store has live tracking on and an order is on the road.
 */
export function LiveRidersCard({ store, onTheRoad }: { store: Store; onTheRoad: number }) {
  const fetchLive = useServerFn(liveRidersFn);
  const on = store.live_tracking === true && onTheRoad > 0;
  const [open, setOpen] = useState(() => typeof window === "undefined" || window.matchMedia("(min-width: 768px)").matches);
  const [pick, setPick] = useState<string | undefined>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [at, setAt] = useState(() => Date.now());
  const [tick, setTick] = useState(() => Date.now());

  useVisibleInterval(async () => {
    try {
      const r = await fetchLive({ data: { store_id: store.id, trail_for: open ? pick : undefined } });
      setData(r); setAt(Date.now()); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load rider positions."); }
  }, 10_000, on, [store.id, pick, open]);
  useVisibleInterval(() => setTick(Date.now()), 1000, on && !!data);

  const riders = data?.riders ?? [];
  const selected = riders.find((r) => r.rider_id === pick);
  const markers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = [];
    if (typeof store.store_lat === "number" && typeof store.store_lng === "number") out.push({ id: "store", kind: "store", lat: store.store_lat, lng: store.store_lng });
    for (const r of riders) if (r.pos) out.push({ id: r.rider_id, kind: "rider", lat: r.pos.lat, lng: r.pos.lng, label: r.name, bearing: r.pos.bearing, warn: r.silent, selected: r.rider_id === pick });
    if (selected) for (const o of selected.orders) if (o.to) out.push({ id: `d-${o.id}`, kind: "dest", lat: o.to.lat, lng: o.to.lng, label: o.receipt_no });
    return out;
  }, [riders, selected, pick, store.store_lat, store.store_lng]);

  if (!on) return null;
  const silent = riders.filter((r) => r.silent).length;
  const trackedAny = riders.some((r) => r.pos);
  const elapsed = Math.max(0, tick - at);

  return (
    <section className="mb-4 rounded-2xl border bg-surface p-3 sm:p-4" aria-label="Live riders">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center gap-2 font-bold"><Satellite className="w-4 h-4 text-primary" />Live riders
          {data && <span className="text-sm font-normal text-muted-foreground">{riders.length} on the road{silent ? ` · ${silent} phone${silent > 1 ? "s" : ""} not reporting` : ""}</span>}
        </span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      {open && data && (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div>
            {trackedAny ? <LiveMap markers={markers} trail={selected ? data.trail : undefined} tiles={data.tiles} height={300} fitKey={pick ?? "all"} onSelect={(id) => setPick((p) => (p === id ? undefined : id))} label="Riders on the road" />
              : <p className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">No rider phone is sending its position yet. Set up each rider's phone in <Link to="/team" className="underline">Team</Link> (pin icon on the rider).</p>}
          </div>
          <ul className="grid content-start gap-2" data-testid="live-rider-list">
            {riders.map((r) => {
              const age = r.age_ms == null ? null : r.age_ms + elapsed;
              const quiet = age == null || age > SILENT_AFTER_MS;
              return (
                <li key={r.rider_id}>
                  <button type="button" onClick={() => setPick((p) => (p === r.rider_id ? undefined : r.rider_id))} aria-pressed={pick === r.rider_id}
                    className={`w-full rounded-xl border-2 p-2.5 text-left text-sm ${pick === r.rider_id ? "border-primary bg-primary/5" : "bg-card"} ${quiet ? "border-amber-300" : ""}`}>
                    <div className="flex items-center justify-between gap-2">
                      <b className="truncate">{r.name}</b>
                      <span className="shrink-0 text-xs text-muted-foreground">{r.orders.length} order{r.orders.length > 1 ? "s" : ""}</span>
                    </div>
                    <div className={`mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs ${quiet ? "text-amber-700 font-semibold" : "text-muted-foreground"}`}>
                      {age == null
                        ? <span className="inline-flex items-center gap-1"><PhoneOff className="w-3 h-3" />Phone not reporting. Call him.</span>
                        : quiet
                          ? <span className="inline-flex items-center gap-1"><PhoneOff className="w-3 h-3" />Silent for {agoText(age).replace(" ago", "")}. Call him.</span>
                          : <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" />Seen {agoText(age)}</span>}
                      {r.pos?.speed_kmh != null && !quiet && <span>{Math.round(r.pos.speed_kmh)} km/h</span>}
                      {r.pos?.battery != null && <span className={`inline-flex items-center gap-0.5 ${r.pos.battery <= 15 ? "text-destructive font-semibold" : ""}`}>{r.pos.battery <= 15 && <BatteryLow className="w-3 h-3" />}Battery {r.pos.battery}%</span>}
                    </div>
                    {pick === r.rider_id && <ul className="mt-1.5 text-xs text-muted-foreground">{r.orders.map((o) => <li key={o.id} className="truncate">{o.receipt_no}{o.address ? ` · ${o.address}` : ""}</li>)}</ul>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
