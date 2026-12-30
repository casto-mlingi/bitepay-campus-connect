import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, MapPin, MessageCircle, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetDialog } from "@/components/sheet-dialog";
import { issueRiderTracker, revokeRiderTracker, trackerOverview } from "@/lib/tracking.functions";
import { SILENT_AFTER_MS, TRACKING_PATH } from "@/lib/tracking";
import type { Store } from "@/lib/store";

type Status = { rider_id: string; created_at: number; last_seen: number | null };

/** Which riders have a tracking code, and when each phone last connected. Refreshes while `live`. */
export function useTrackerStatus(storeId: string, enabled: boolean, live = false) {
  const overview = useServerFn(trackerOverview);
  const [rows, setRows] = useState<Map<string, Status>>(new Map());
  const [error, setError] = useState("");
  const load = useCallback(() => {
    if (!enabled) return Promise.resolve();
    return overview({ data: { store_id: storeId } })
      .then((r) => { setRows(new Map(r.riders.map((x) => [x.rider_id, x]))); setError(""); })
      .catch((e: Error) => setError(e.message));
  }, [overview, storeId, enabled]);
  useEffect(() => {
    void load();
    if (!live) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [load, live]);
  return { rows, error, reload: load };
}

export const agoText = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} seconds ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

/** One line for the Team list. */
export function TrackerBadge({ status, now }: { status?: Status; now: number }) {
  if (!status) return <span className="text-xs text-muted-foreground">Tracking: not set up</span>;
  const fresh = status.last_seen != null && now - status.last_seen < SILENT_AFTER_MS;
  return (
    <span className={`text-xs font-semibold ${fresh ? "text-emerald-700" : "text-muted-foreground"}`}>
      <MapPin className="inline w-3 h-3 mr-0.5 -mt-0.5" />
      {status.last_seen == null ? "Code made, phone not connected yet" : fresh ? "Phone connected" : `Phone last seen ${agoText(now - status.last_seen)}`}
    </span>
  );
}

const Row = ({ label, value, copy, hint }: { label: string; value: string; copy?: string; hint?: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border p-3">
      <div className="text-[11px] uppercase tracking-wide font-bold text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="font-mono text-base font-bold break-all select-all">{value}</span>
        <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => { void navigator.clipboard?.writeText(copy ?? value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}<span className="sr-only">Copy</span>
        </Button>
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
};

/** Manager's screen for one rider: make the code, see the steps to type into the phone, check it connects. */
export function RiderTrackingDialog({ store, rider, onClose }: { store: Store; rider: { id: string; full_name: string; phone: string }; onClose: () => void }) {
  const issue = useServerFn(issueRiderTracker), revoke = useServerFn(revokeRiderTracker);
  const { rows, reload } = useTrackerStatus(store.id, true, true);
  const [code, setCode] = useState<{ code: string; display: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const status = rows.get(rider.id);
  const server = `${typeof window !== "undefined" ? window.location.origin : ""}${TRACKING_PATH}`;

  const make = async () => {
    if (status && !window.confirm(`Make a new code for ${rider.full_name}? The old code stops working, so the app on his phone must be changed too.`)) return;
    setBusy(true); setMsg("");
    try { setCode(await issue({ data: { store_id: store.id, rider_id: rider.id } })); await reload(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Could not make a code."); }
    setBusy(false);
  };
  const stop = async () => {
    if (!window.confirm(`Stop tracking ${rider.full_name}? His phone will no longer be accepted.`)) return;
    setBusy(true); setMsg("");
    try { await revoke({ data: { store_id: store.id, rider_id: rider.id } }); setCode(null); await reload(); setMsg("Tracking stopped for this rider."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Could not stop tracking."); }
    setBusy(false);
  };

  const shareText = code ? [
    `${store.name}: set up delivery tracking on your phone`,
    "1. Install the free app \"Traccar Client\" (Play Store or App Store).",
    `2. Device identifier: ${code.display}`,
    `3. Server URL: ${server}`,
    "4. Location accuracy: Highest. Interval: 20 seconds. Offline buffering: on.",
    "5. Allow location \"All the time\" and let the app run in the background. Switch the service on.",
    "The app only shares your position while you are delivering an order.",
  ].join("\n") : "";

  return (
    <SheetDialog title={`Phone tracking · ${rider.full_name}`} onClose={onClose}>
      <div className="mt-3 grid gap-3 text-sm">
        {!store.live_tracking && (
          <p className="rounded-xl bg-amber-50 text-amber-900 p-3 text-xs">Live tracking is switched off for this store. Turn it on in Settings → Online orders & delivery, or no position will be kept.</p>
        )}
        <div className="flex items-center gap-2 rounded-xl bg-muted/50 p-3">
          <Smartphone className="w-5 h-5 text-primary shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold">{!status ? "Not set up yet" : status.last_seen == null ? "Code made. Waiting for the phone…" : now - status.last_seen < SILENT_AFTER_MS ? "Phone connected" : `Phone last seen ${agoText(now - status.last_seen)}`}</div>
            <div className="text-xs text-muted-foreground">{status?.last_seen != null ? "A position is kept only while he has an order on the road." : "This turns green by itself when the app on his phone connects."}</div>
          </div>
        </div>

        {code ? (
          <>
            <p className="text-xs text-muted-foreground">Type these into the free <b>Traccar Client</b> app on the rider's phone. The code is shown only now. If it is lost, make a new one.</p>
            <Row label="Device identifier" value={code.display} copy={code.code} hint="Capital letters and numbers. Dashes are optional." />
            <Row label="Server URL" value={server} hint="Type the whole address, starting with https://" />
            <ol className="list-decimal pl-5 text-xs space-y-1 text-muted-foreground">
              <li>Install <b>Traccar Client</b> (free) from the Play Store or App Store.</li>
              <li>Enter the two values above.</li>
              <li>Location accuracy <b>Highest</b>, interval <b>20</b> seconds, offline buffering <b>on</b>.</li>
              <li>Allow location <b>all the time</b> and switch battery saving off for the app.</li>
              <li>Switch the service <b>on</b>. This page turns green when it connects.</li>
            </ol>
            <Button asChild variant="outline" className="h-11 rounded-xl"><a href={`https://wa.me/${rider.phone.replace(/\D/g, "")}?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="w-4 h-4 mr-2" />Send to rider on WhatsApp</a></Button>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">{status ? "The code was shown when it was made and is not kept. Make a new code to set up another phone." : "Make a code, then type it into the Traccar Client app on the rider's phone (the company phone is best)."}</p>
        )}

        {msg && <p className="text-xs font-semibold text-primary">{msg}</p>}
        <div className="grid gap-2">
          <Button type="button" className="h-11 rounded-xl" disabled={busy} onClick={() => void make()}>{status ? "Make a new code" : "Make tracking code"}</Button>
          {status && <Button type="button" variant="outline" className="h-11 rounded-xl text-destructive" disabled={busy} onClick={() => void stop()}>Stop tracking this rider</Button>}
          <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={onClose}>Close</Button>
        </div>
      </div>
    </SheetDialog>
  );
}
