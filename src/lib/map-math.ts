/**
 * Slippy-map maths (Web Mercator, 256 px tiles) for the small live map. Pure, no DOM.
 * Zoom may be fractional: tiles are drawn at the nearest whole zoom and scaled.
 */
export const TILE_SIZE = 256;
export const MIN_ZOOM = 2;
export const MAX_ZOOM = 19;
/** OpenStreetMap's own tiles are free for light use only; big shops should set a paid provider in Settings. */
export const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const DEFAULT_ATTRIBUTION = "© OpenStreetMap contributors";

export type Pt = { lat: number; lng: number };
export type View = Pt & { zoom: number };

const MAX_LAT = 85.0511287798;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Size of the whole world in pixels at this zoom. */
export const worldSize = (zoom: number) => TILE_SIZE * 2 ** zoom;

/** Pixel position of a point in the world at this zoom (origin top-left of the world). */
export function project(p: Pt, zoom: number): { x: number; y: number } {
  const lat = clamp(p.lat, -MAX_LAT, MAX_LAT);
  const sin = Math.sin((lat * Math.PI) / 180);
  const size = worldSize(zoom);
  return { x: ((p.lng + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

export function unproject(x: number, y: number, zoom: number): Pt {
  const size = worldSize(zoom);
  const lng = (x / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng };
}

/** Where a point sits inside a w×h box showing `view` in the middle. */
export function toScreen(p: Pt, view: View, w: number, h: number): { x: number; y: number } {
  const c = project(view, view.zoom);
  const q = project(p, view.zoom);
  return { x: w / 2 + (q.x - c.x), y: h / 2 + (q.y - c.y) };
}

/** Move the view by a pixel drag. */
export function panBy(view: View, dx: number, dy: number): View {
  const c = project(view, view.zoom);
  const next = unproject(c.x - dx, c.y - dy, view.zoom);
  return { lat: clamp(next.lat, -MAX_LAT, MAX_LAT), lng: ((((next.lng + 180) % 360) + 360) % 360) - 180, zoom: view.zoom };
}

/** Zoom to `zoom` keeping the point under pixel (px, py) of a w×h box where it is. */
export function zoomAt(view: View, zoom: number, px: number, py: number, w: number, h: number): View {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const under = unproject(project(view, view.zoom).x + (px - w / 2), project(view, view.zoom).y + (py - h / 2), view.zoom);
  const u = project(under, z);
  const center = unproject(u.x - (px - w / 2), u.y - (py - h / 2), z);
  return { lat: clamp(center.lat, -MAX_LAT, MAX_LAT), lng: center.lng, zoom: z };
}

/** The view that shows every point with a margin. One point (or none close together) gets a street-level zoom. */
export function fitView(points: Pt[], w: number, h: number, pad = 48, maxZoom = 17): View {
  if (!points.length) return { lat: -6.8, lng: 39.25, zoom: 11 };
  const lats = points.map((p) => p.lat), lngs = points.map((p) => p.lng);
  const mid = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 };
  const availW = Math.max(40, w - pad * 2), availH = Math.max(40, h - pad * 2);
  for (let z = maxZoom; z >= MIN_ZOOM; z -= 0.25) {
    const a = project({ lat: Math.max(...lats), lng: Math.min(...lngs) }, z);
    const b = project({ lat: Math.min(...lats), lng: Math.max(...lngs) }, z);
    if (Math.abs(b.x - a.x) <= availW && Math.abs(b.y - a.y) <= availH) return { ...mid, zoom: z };
  }
  return { ...mid, zoom: MIN_ZOOM };
}

export type TileRef = { key: string; src: string; left: number; top: number; size: number };

/** The tiles that cover a w×h box showing `view`, with their pixel box. Wraps around the world sideways. */
export function visibleTiles(view: View, w: number, h: number, template: string): TileRef[] {
  const z = clamp(Math.round(view.zoom), 0, MAX_ZOOM);
  const scale = 2 ** (view.zoom - z);
  const size = TILE_SIZE * scale;
  const c = project(view, z);
  const originX = w / 2 - c.x * scale, originY = h / 2 - c.y * scale;
  const n = 2 ** z;
  const x0 = Math.floor(-originX / size), x1 = Math.floor((w - originX) / size);
  const y0 = Math.max(0, Math.floor(-originY / size)), y1 = Math.min(n - 1, Math.floor((h - originY) / size));
  const out: TileRef[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const wrapped = ((x % n) + n) % n;
    out.push({
      key: `${z}/${x}/${y}`,
      src: template.replace("{z}", String(z)).replace("{x}", String(wrapped)).replace("{y}", String(y)),
      left: originX + x * size, top: originY + y * size, size,
    });
  }
  return out;
}

/** A tile address a store may use: https, with {z}, {x} and {y}. */
export function isTileTemplate(url: string): boolean {
  if (url.length > 300 || !/^https:\/\//i.test(url)) return false;
  return ["{z}", "{x}", "{y}"].every((t) => url.includes(t)) && !/\s/.test(url);
}

export const tileTemplate = (custom?: string | null) => (custom && isTileTemplate(custom) ? custom : DEFAULT_TILE_URL);
