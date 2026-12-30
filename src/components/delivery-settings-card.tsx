import { useState } from "react";
import { Bike, LocateFixed, Save } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useStore, formatTZS, type Store } from "@/lib/store";
import { storeFeatures } from "@/lib/store-modules";
import { isRetail } from "@/lib/business-rules";
import { parseLocation, storePoint, DEFAULT_FREE_KM, DEFAULT_RIDER_CASH_HOURS, ROAD_ALERT_RANGE, ROAD_BASE_RANGE, ROAD_PER_KM_RANGE, roadRule, roadLimitMin, mapsLink, type GeoPoint } from "@/lib/delivery";
import { activeLipaNumbers } from "@/lib/lipa-numbers";
import { shopPath } from "@/lib/public-shop";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isTileTemplate } from "@/lib/map-math";

const whole = (v: string) => Math.max(0, Math.round(Number(v) || 0));

/** Owner settings for online orders: switch, store pin, distance pricing, pay-on-delivery limit. */
export function DeliverySettingsCard({ store }: { store: Store }) {
  const { updateStore } = useStore();
  const retail = isRetail(store.business_type);
  const [on, setOn] = useState(storeFeatures(store).onlineOrders);
  const [pin, setPin] = useState<GeoPoint | null>(storePoint(store));
  const [link, setLink] = useState("");
  const [freeKm, setFreeKm] = useState(String(store.delivery_free_km ?? DEFAULT_FREE_KM));
  const [perKm, setPerKm] = useState(String(store.delivery_per_km ?? 0));
  const [maxKm, setMaxKm] = useState(String(store.delivery_max_km ?? 0));
  const [podLimit, setPodLimit] = useState(String(store.pod_limit ?? 0));
  const [minOrder, setMinOrder] = useState(String(store.delivery_min_order ?? 0));
  const [liveOn, setLiveOn] = useState(store.live_tracking === true);
  const [tileUrl, setTileUrl] = useState(store.map_tile_url ?? "");
  const road0 = roadRule(store);
  const [roadBy, setRoadBy] = useState<"fixed" | "distance">(road0.mode);
  const [roadMode, setRoadMode] = useState<"30" | "60" | "custom">(road0.fixed === 30 ? "30" : road0.fixed === 60 ? "60" : "custom");
  const [roadCustom, setRoadCustom] = useState(String(road0.fixed));
  const [roadBase, setRoadBase] = useState(String(road0.base));
  const [roadPerKm, setRoadPerKm] = useState(String(road0.perKm));
  const [riderLimit, setRiderLimit] = useState(String(store.rider_cash_limit ?? 0));
  const [riderHours, setRiderHours] = useState(String(store.rider_cash_hours ?? DEFAULT_RIDER_CASH_HOURS));
  const [msg, setMsg] = useState("");
  const free = Math.max(0, Number(freeKm) || 0);
  const per = whole(perKm);

  const locate = () => {
    if (!navigator.geolocation) { setMsg("This device cannot share location. Paste a Google Maps link of the store."); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setPin({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }); setMsg("Location taken. Save to keep it."); },
      () => setMsg("Location was not shared. Paste a Google Maps link of the store instead."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const save = () => {
    if (on && retail && !pin) { setMsg("Set the store location first: delivery cost is measured from it."); return; }
    const roadMin = roadBy === "distance" ? road0.fixed : roadMode === "custom" ? Math.round(Number(roadCustom)) : Number(roadMode);
    if (!Number.isFinite(roadMin) || roadMin < ROAD_ALERT_RANGE.min || roadMin > ROAD_ALERT_RANGE.max) { setMsg(`Type the minutes for "too long on the road" between ${ROAD_ALERT_RANGE.min} and ${ROAD_ALERT_RANGE.max}.`); return; }
    const baseMin = Math.round(Number(roadBase)), perKmMin = Number(roadPerKm);
    if (roadBy === "distance") {
      if (!Number.isFinite(baseMin) || baseMin < ROAD_BASE_RANGE.min || baseMin > ROAD_BASE_RANGE.max) { setMsg(`Minutes allowed for every order must be between ${ROAD_BASE_RANGE.min} and ${ROAD_BASE_RANGE.max}.`); return; }
      if (!Number.isFinite(perKmMin) || perKmMin < ROAD_PER_KM_RANGE.min || perKmMin > ROAD_PER_KM_RANGE.max) { setMsg(`Extra minutes for each km must be between ${ROAD_PER_KM_RANGE.min} and ${ROAD_PER_KM_RANGE.max}.`); return; }
    }
    const tiles = tileUrl.trim();
    if (tiles && !isTileTemplate(tiles)) { setMsg("The map address must start with https:// and contain {z}, {x} and {y}. Leave it empty to use the free map."); return; }
    updateStore({
      modules: { ...(store.modules ?? {}), delivery: on },
      store_lat: pin?.lat, store_lng: pin?.lng,
      delivery_free_km: Math.min(100, Math.round(free * 10) / 10), delivery_per_km: per, delivery_max_km: Math.min(500, whole(maxKm)),
      pod_limit: whole(podLimit), delivery_min_order: whole(minOrder),
      rider_cash_limit: whole(riderLimit), rider_cash_hours: Math.min(168, whole(riderHours)) || DEFAULT_RIDER_CASH_HOURS,
      live_tracking: liveOn, map_tile_url: tiles,
      road_alert_min: roadMin, road_alert_mode: roadBy,
      ...(roadBy === "distance" ? { road_alert_base_min: baseMin, road_alert_per_km: Math.round(perKmMin * 10) / 10 } : {}),
    });
    setMsg("Online order settings saved");
  };

  return (
    <section className="mt-4 max-w-2xl bg-surface border rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="flex items-center gap-2"><Bike className="w-5 h-5 text-primary" /><h2 className="font-bold">Online orders & delivery</h2></div>
      <div className="flex items-center justify-between gap-3 border rounded-lg p-3">
        <Label htmlFor="online-orders" className="grid gap-1"><span>Take online orders</span><span className="text-xs font-normal text-muted-foreground">Customers shop from their phone, pay by wallet, Lipa Namba or on delivery, and riders deliver. Adds the Online orders screen and the Delivery rider role.</span></Label>
        <Switch id="online-orders" checked={on} onCheckedChange={setOn} />
      </div>
      {on && <ShopLinkBox store={store} saved={storeFeatures(store).onlineOrders} />}
      {on && <>
        <div className="border rounded-lg p-3 grid gap-2">
          <div className="font-semibold text-sm">Store location</div>
          <p className="text-xs text-muted-foreground">Delivery distance is measured in a straight line from here to the customer's location.</p>
          <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
            <Button type="button" variant="outline" className="h-11" onClick={locate}><LocateFixed className="w-4 h-4 mr-2" />Use this device's location</Button>
            <Input className="h-11" placeholder="…or paste a Google Maps link of the store" value={link} onChange={(e) => { setLink(e.target.value); const p = parseLocation(e.target.value); if (p) { setPin(p); setMsg(""); } }} />
          </div>
          <div className="text-sm">{pin ? <>Set: {pin.lat}, {pin.lng} · <a className="text-primary underline" href={mapsLink(pin)} target="_blank" rel="noopener noreferrer">check on map</a></> : <span className="text-amber-700">Not set yet</span>}</div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Free delivery within (km)" hint="Default 3 km"><Input type="number" min={0} step="0.5" inputMode="decimal" className="h-11" value={freeKm} onChange={(e) => setFreeKm(e.target.value)} /></Field>
          <Field label="Charge per km beyond that (TZS)" hint="0 = delivery always free"><Input type="number" min={0} step={100} inputMode="numeric" className="h-11" value={perKm} onChange={(e) => setPerKm(e.target.value)} /></Field>
          <Field label="Furthest delivery (km)" hint="0 = no limit"><Input type="number" min={0} inputMode="numeric" className="h-11" value={maxKm} onChange={(e) => setMaxKm(e.target.value)} /></Field>
          <Field label="Smallest online order (TZS)" hint="0 = any amount"><Input type="number" min={0} step={500} inputMode="numeric" className="h-11" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} /></Field>
          <Field label="Pay on delivery up to (TZS)" hint="Only customers with an account; guests pay first by Lipa Namba. 0 = off"><Input type="number" min={0} step={1000} inputMode="numeric" className="h-11" value={podLimit} onChange={(e) => setPodLimit(e.target.value)} /></Field>
        </div>
        <div className="border rounded-lg p-3 grid gap-2">
          <div className="font-semibold text-sm">Warn me when an order is on the road too long</div>
          <p className="text-xs text-muted-foreground">The Online orders board shows an amber warning once a rider has been out with an order longer than allowed.</p>
          <div className="grid grid-cols-2 gap-2">
            {([["fixed", "Same for every order"], ["distance", "Depends on distance"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={roadBy === k} onClick={() => setRoadBy(k)}
                className={`min-h-11 rounded-xl border-2 px-3 text-sm font-semibold ${roadBy === k ? "border-primary bg-primary/5" : "bg-card"}`}>{label}</button>
            ))}
          </div>
          {roadBy === "fixed" ? (
            <div className="flex flex-wrap items-center gap-2">
              {(["30", "60", "custom"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={roadMode === m} onClick={() => setRoadMode(m)}
                  className={`h-11 min-w-24 rounded-xl border-2 px-4 text-sm font-semibold ${roadMode === m ? "border-primary bg-primary/5" : "bg-card"}`}>
                  {m === "custom" ? "Custom" : `${m} minutes`}
                </button>
              ))}
              {roadMode === "custom" && (
                <span className="inline-flex items-center gap-2">
                  <Input type="number" min={ROAD_ALERT_RANGE.min} max={ROAD_ALERT_RANGE.max} inputMode="numeric" aria-label="Minutes on the road before the warning" className="h-11 w-28" value={roadCustom} onChange={(e) => setRoadCustom(e.target.value)} />
                  <span className="text-sm text-muted-foreground">minutes</span>
                </span>
              )}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Minutes allowed for every order" hint="Leaving the store, parking, handing over. Default 15"><Input type="number" min={ROAD_BASE_RANGE.min} max={ROAD_BASE_RANGE.max} inputMode="numeric" className="h-11" value={roadBase} onChange={(e) => setRoadBase(e.target.value)} /></Field>
                <Field label="Extra minutes for each km" hint="Default 4. Distance is in a straight line, so allow for the roads"><Input type="number" min={ROAD_PER_KM_RANGE.min} max={ROAD_PER_KM_RANGE.max} step="0.5" inputMode="decimal" className="h-11" value={roadPerKm} onChange={(e) => setRoadPerKm(e.target.value)} /></Field>
              </div>
              <p className="text-sm rounded-lg bg-muted p-3">
                {[2, 5, 8].map((km) => `${km} km → ${roadLimitMin({ delivery_km: km }, { mode: "distance", fixed: 60, base: Math.round(Number(roadBase)) || 0, perKm: Number(roadPerKm) || 0 })} min`).join(" · ")}. An order with no known distance uses {road0.fixed} minutes.
              </p>
            </>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Most cash one rider may hold (TZS)" hint="The cash desk turns red above this. 0 = no limit"><Input type="number" min={0} step={10000} inputMode="numeric" className="h-11" value={riderLimit} onChange={(e) => setRiderLimit(e.target.value)} /></Field>
          <Field label="Hours a rider may keep cash" hint="The cash desk turns red after this. Default 12"><Input type="number" min={1} max={168} inputMode="numeric" className="h-11" value={riderHours} onChange={(e) => setRiderHours(e.target.value)} /></Field>
        </div>
        <div className="rounded-lg border p-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="live-tracking" className="grid gap-1"><span className="font-semibold text-sm">Live tracking of riders</span><span className="text-xs font-normal text-muted-foreground">Counter staff see riders on a map and customers see their rider's dot while the order is on the way.</span></Label>
            <Switch id="live-tracking" checked={liveOn} onCheckedChange={setLiveOn} />
          </div>
          {liveOn && <Field label="Map provider address (optional)" hint="Empty = free OpenStreetMap pictures, fine for a small shop. For many customers use a paid map provider and paste its tile address, e.g. https://…/{z}/{x}/{y}.png?key=YOURKEY"><Input className="h-11" inputMode="url" placeholder="https://…/{z}/{x}/{y}.png" value={tileUrl} onChange={(e) => setTileUrl(e.target.value)} /></Field>}
          {liveOn && <p className="text-xs text-muted-foreground">A rider's position is kept only from "Picked up" until "Delivered", and routes are deleted after 30 days. Customers never see a phone number. Set up each rider's phone in <Link to="/team" className="underline">Team</Link> (the pin icon on a rider). Riders on their own phones must agree first.</p>}
        </div>
        <p className="text-sm rounded-lg bg-muted p-3">Example: a customer {(free + 2.3).toFixed(1)} km away pays {per ? formatTZS(3 * per) : "nothing"} for delivery (free for the first {free} km, then {formatTZS(per)} for each started km).</p>
        {!activeLipaNumbers(store.lipa_numbers).length && <p className="text-sm text-amber-700">Add a Lipa Namba below so customers can pay before delivery.</p>}
        <p className="text-xs text-muted-foreground">Wallet customers get the loyalty reward set above on every online order. Add riders in <Link to="/team" className="underline">Team</Link> with the role "Delivery rider".</p>
      </>}
      {msg && <p className="text-sm text-primary">{msg}</p>}
      <Button type="button" className="w-full h-11 rounded-xl" onClick={save}><Save className="w-4 h-4 mr-2" />Save online order settings</Button>
    </section>
  );
}

/** The public shop link and its QR code (public-shop.ts): share on WhatsApp, Instagram or print at the door. */
function ShopLinkBox({ store, saved }: { store: Store; saved: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? shopPath(store) : `${window.location.origin}${shopPath(store)}`;
  const qrId = `shop-qr-${store.id}`;
  const downloadQr = () => {
    const svg = document.getElementById(qrId)?.outerHTML;
    if (!svg) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    a.download = `${store.name.replace(/[^a-z0-9]+/gi, "-")}-shop-qr.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="border rounded-lg p-3 grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] items-start">
      <div className="bg-white p-2 rounded-lg border justify-self-center"><QRCodeSVG id={qrId} value={url} size={132} level="M" marginSize={1} /></div>
      <div className="min-w-0 grid gap-2">
        <div className="font-semibold text-sm">Your shop link</div>
        <p className="text-xs text-muted-foreground">Anyone can open it, see your products and order without an account (they pay first by Lipa Namba). Share it on WhatsApp or Instagram, or print the QR code for the door.</p>
        <code className="block text-xs break-all rounded bg-muted px-2 py-1.5">{url}</code>
        {!saved && <p className="text-xs text-amber-700">Save these settings first; the link works once online orders are on.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy link"}</Button>
          <Button type="button" size="sm" variant="outline" asChild><a href={`https://wa.me/?text=${encodeURIComponent(`Order from ${store.name} online: ${url}`)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></Button>
          <Button type="button" size="sm" variant="outline" onClick={downloadQr}>Download QR</Button>
          <Button type="button" size="sm" variant="outline" asChild><a href={url} target="_blank" rel="noopener noreferrer">Open</a></Button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-sm"><span className="font-medium">{label}</span>{children}{hint && <span className="text-xs text-muted-foreground">{hint}</span>}</label>;
}
