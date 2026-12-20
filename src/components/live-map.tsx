import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, Minus, Plus } from "lucide-react";
import { DEFAULT_ATTRIBUTION, MAX_ZOOM, MIN_ZOOM, fitView, panBy, tileTemplate, toScreen, visibleTiles, zoomAt, type View } from "@/lib/map-math";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  kind: "rider" | "dest" | "store";
  label?: string;
  /** Direction of travel in degrees (riders). */
  bearing?: number | null;
  /** Rider whose phone has gone quiet. */
  warn?: boolean;
  selected?: boolean;
};

/**
 * A small map: picture tiles, drag to move, pinch or wheel or +/- to zoom, markers and one route line.
 * No outside map library. Until the person moves the map it keeps every marker in view.
 */
export function LiveMap({ markers, trail, tiles, height = 280, fitKey, onSelect, label = "Map" }: {
  markers: MapMarker[];
  trail?: [number, number][];
  tiles?: string | null;
  height?: number;
  /** Changing this puts the map back on "show everything". */
  fitKey?: string;
  onSelect?: (id: string) => void;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: height });
  const [view, setView] = useState<View | null>(null);
  const moved = useRef(false);
  const [showCentre, setShowCentre] = useState(false);
  const template = tileTemplate(tiles);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const points = useMemo(() => markers.map((m) => ({ lat: m.lat, lng: m.lng })), [markers]);
  const fit = useCallback(() => { if (size.w) { setView(fitView(points, size.w, size.h)); moved.current = false; setShowCentre(false); } }, [points, size.w, size.h]);

  // First draw, and whenever the caller asks for "show everything" again.
  useEffect(() => { moved.current = false; fit(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [fitKey, size.w]);
  // Keep following: if a marker walks out of sight (and nobody moved the map), fit again.
  useEffect(() => {
    if (!view || !size.w || moved.current) return;
    const out = points.some((p) => { const s = toScreen(p, view, size.w, size.h); return s.x < 12 || s.y < 12 || s.x > size.w - 12 || s.y > size.h - 12; });
    if (out || !points.length) fit();
  }, [points, view, size.w, size.h, fit]);

  const apply = (next: View) => { moved.current = true; setShowCentre(true); setView(next); };
  const zoomBy = (d: number, px = size.w / 2, py = size.h / 2) => view && apply(zoomAt(view, Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom + d)), px, py, size.w, size.h));

  // Wheel needs a non-passive listener so the page does not scroll while zooming the map.
  const viewRef = useRef(view); viewRef.current = view;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      if (!v) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      moved.current = true; setShowCentre(true);
      setView(zoomAt(v, v.zoom + (e.deltaY < 0 ? 0.5 : -0.5), e.clientX - r.left, e.clientY - r.top, el.clientWidth, el.clientHeight));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Dragging with one finger or the mouse, pinching with two.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const onDown = (e: React.PointerEvent) => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); start.current = { x: e.clientX, y: e.clientY }; dragging.current = false; };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !view) return;
    const cur = { x: e.clientX, y: e.clientY };
    if (!dragging.current && start.current && Math.hypot(cur.x - start.current.x, cur.y - start.current.y) < 5 && pointers.current.size < 2) return;
    if (!dragging.current) { dragging.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      pointers.current.set(e.pointerId, cur);
      const [c, d] = [...pointers.current.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 10 && after > 10) {
        const r = box.current!.getBoundingClientRect();
        apply(zoomAt(view, view.zoom + Math.log2(after / before), (c.x + d.x) / 2 - r.left, (c.y + d.y) / 2 - r.top, size.w, size.h));
      }
      return;
    }
    pointers.current.set(e.pointerId, cur);
    apply(panBy(view, cur.x - prev.x, cur.y - prev.y));
  };
  const onUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); if (!pointers.current.size) start.current = null; };

  const tilesNow = view && size.w ? visibleTiles(view, size.w, size.h, template) : [];
  const line = view && trail && trail.length > 1 ? trail.map(([lat, lng]) => { const s = toScreen({ lat, lng }, view, size.w, size.h); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" ") : "";

  return (
    <div ref={box} role="application" aria-label={label} data-testid="live-map" style={{ height, touchAction: "none" }}
      className="relative overflow-hidden rounded-xl border bg-muted select-none cursor-grab active:cursor-grabbing"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {tilesNow.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={t.key} src={t.src} alt="" draggable={false} loading="eager" decoding="async"
          style={{ position: "absolute", left: t.left, top: t.top, width: t.size + 0.5, height: t.size + 0.5, maxWidth: "none" }} />
      ))}
      {line && <svg className="absolute inset-0 pointer-events-none" width={size.w} height={size.h} aria-hidden="true"><polyline points={line} fill="none" stroke="#1d4ed8" strokeOpacity="0.85" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" /></svg>}
      {view && markers.map((m) => {
        const s = toScreen(m, view, size.w, size.h);
        if (s.x < -40 || s.y < -40 || s.x > size.w + 40 || s.y > size.h + 40) return null;
        return <Marker key={m.id} m={m} x={s.x} y={s.y} onSelect={onSelect} />;
      })}
      <div className="absolute top-2 right-2 grid gap-1">
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1)} className="h-9 w-9 rounded-lg bg-background/95 border shadow grid place-items-center"><Plus className="w-4 h-4" /></button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(-1)} className="h-9 w-9 rounded-lg bg-background/95 border shadow grid place-items-center"><Minus className="w-4 h-4" /></button>
        {showCentre && <button type="button" aria-label="Show everything" onClick={fit} className="h-9 w-9 rounded-lg bg-background/95 border shadow grid place-items-center"><Crosshair className="w-4 h-4" /></button>}
      </div>
      <div className="absolute bottom-0 right-0 bg-background/80 px-1.5 py-0.5 text-[10px] text-muted-foreground rounded-tl">{template.includes("openstreetmap.org") ? DEFAULT_ATTRIBUTION : "Map data © provider and contributors"}</div>
    </div>
  );
}

function Marker({ m, x, y, onSelect }: { m: MapMarker; x: number; y: number; onSelect?: (id: string) => void }) {
  if (m.kind === "dest") {
    return (
      <div className="absolute pointer-events-none" style={{ transform: `translate(${x - 10}px, ${y - 26}px)` }} data-marker="dest">
        <svg width="20" height="26" viewBox="0 0 20 26" aria-hidden="true"><path d="M10 0C4.5 0 0 4.4 0 9.8 0 17 10 26 10 26s10-9 10-16.2C20 4.4 15.5 0 10 0z" fill="#dc2626" stroke="#fff" strokeWidth="1.5" /><circle cx="10" cy="10" r="3.5" fill="#fff" /></svg>
        {m.label && <span className="absolute left-5 top-0 whitespace-nowrap rounded bg-background/90 px-1 text-[10px] font-semibold shadow">{m.label}</span>}
      </div>
    );
  }
  if (m.kind === "store") {
    return <div className="absolute pointer-events-none" style={{ transform: `translate(${x - 11}px, ${y - 11}px)` }} data-marker="store"><div className="h-[22px] w-[22px] rounded-md bg-amber-500 border-2 border-white shadow grid place-items-center text-[11px] font-bold text-white">S</div></div>;
  }
  const colour = m.warn ? "#d97706" : "#16a34a";
  return (
    <button type="button" data-marker="rider" aria-label={`${m.label ?? "Rider"}${m.warn ? ", phone silent" : ""}`} aria-pressed={m.selected} onClick={() => onSelect?.(m.id)}
      className="absolute p-0 border-0 bg-transparent" style={{ transform: `translate(${x - 15}px, ${y - 15}px)`, zIndex: m.selected ? 5 : 3, cursor: onSelect ? "pointer" : "inherit" }}>
      <span className="relative block h-[30px] w-[30px]">
        <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" style={{ transform: `rotate(${m.bearing ?? 0}deg)` }}>
          {m.bearing != null && <path d="M15 0.5 L22 11 L8 11 Z" fill={colour} stroke="#fff" strokeWidth="1" />}
          <circle cx="15" cy="15" r="9.5" fill={colour} stroke={m.selected ? "#1d4ed8" : "#fff"} strokeWidth={m.selected ? 3 : 2.5} />
        </svg>
        <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] font-bold text-white">{(m.label ?? "R").charAt(0).toUpperCase()}</span>
      </span>
      {m.label && <span className="absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap rounded bg-background/90 px-1 text-[10px] font-semibold shadow">{m.label}</span>}
    </button>
  );
}
