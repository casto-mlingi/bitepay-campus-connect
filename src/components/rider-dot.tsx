import { useRef, useState } from "react";
import { Bike } from "lucide-react";
import { LiveMap, type MapMarker } from "@/components/live-map";
import { useVisibleInterval } from "@/hooks/use-visible-interval";
import type { CustomerDot } from "@/lib/tracking";

type Fetched = { dot: CustomerDot | null; tiles: string | null };

/**
 * What a customer sees while their order is on the way: one moving dot, how far away it is, and a route line.
 * Draws nothing when the store has tracking off or the rider's phone has not reported.
 */
export function RiderDotCard({ fetchDot, riderName }: { fetchDot: (withTrail: boolean) => Promise<Fetched>; riderName?: string | null }) {
  const [dot, setDot] = useState<CustomerDot | null>(null);
  const [tiles, setTiles] = useState<string | null>(null);
  const trail = useRef<[number, number][]>([]);
  const first = useRef(true);
  const [version, setVersion] = useState(0);

  useVisibleInterval(async () => {
    const r = await fetchDot(first.current);
    if (r.dot) {
      if (first.current) trail.current = r.dot.trail;
      else {
        const last = trail.current[trail.current.length - 1];
        if (!last || last[0] !== r.dot.lat || last[1] !== r.dot.lng) trail.current = [...trail.current, [r.dot.lat, r.dot.lng] as [number, number]].slice(-300);
      }
      first.current = false;
    }
    setDot(r.dot); setTiles(r.tiles); setVersion((v) => v + 1);
  }, 10_000, true);

  if (!dot) return null;
  const markers: MapMarker[] = [{ id: "rider", kind: "rider", lat: dot.lat, lng: dot.lng, bearing: dot.bearing, label: riderName ?? "Rider", warn: dot.stale }];
  if (dot.to) markers.push({ id: "home", kind: "dest", lat: dot.to.lat, lng: dot.to.lng, label: "You" });
  const mins = Math.round(dot.age_s / 60);
  return (
    <div className="mt-4 rounded-2xl border p-3" data-testid="rider-dot-card" data-v={version}>
      <div className="flex items-center gap-2 font-semibold"><Bike className="w-4 h-4 text-primary" />{dot.stale ? "Your rider is on the way" : dot.away_km != null ? (dot.away_km < 0.1 ? "Your rider is almost there" : `Your rider is about ${dot.away_km.toFixed(1)} km away`) : "Your rider is on the way"}</div>
      <p className="mt-0.5 text-xs text-muted-foreground">{dot.stale ? `We have not had a location update for ${mins} min. Your order is still on its way.` : dot.age_s < 45 ? "Location updated just now." : `Location updated ${Math.max(1, Math.round(dot.age_s / 60))} min ago.`}</p>
      <div className="mt-2"><LiveMap markers={markers} trail={trail.current} tiles={tiles} height={220} label="Your rider's location" /></div>
    </div>
  );
}
