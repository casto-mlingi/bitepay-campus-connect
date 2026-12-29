import { code128 } from "./code128";

/** Used when the owner has not chosen a colour and the logo has none to offer. */
export const DEFAULT_BADGE_COLOR = "#d71920";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A colour typed or picked by the owner, as #rrggbb, or null when it is not one. */
export function badgeAccent(raw?: string | null): string | null {
  const v = (raw ?? "").trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(v) ? v : null;
}

const toHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("");

/** White or near-black, whichever is easier to read on top of `hex`. */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#1f2023" : "#ffffff";
}

/**
 * The main colour of a logo, from its RGBA pixels: the hue most of the colourful pixels share.
 * White, black and grey are ignored (they are the background and the lettering). Returns null when
 * the logo has no real colour, so the caller falls back to the default.
 */
export function dominantColor(rgba: ArrayLike<number>): string | null {
  const BINS = 24;
  const bins = Array.from({ length: BINS }, () => ({ n: 0, r: 0, g: 0, b: 0 }));
  let seen = 0, coloured = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 128) continue;
    seen++;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max < 70 || (max - min) / max < 0.45) continue; // too dark, or grey/white
    const d = max - min;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const bin = bins[Math.min(BINS - 1, Math.floor((h / 6) * BINS))];
    bin.n++; bin.r += r; bin.g += g; bin.b += b; coloured++;
  }
  if (!seen || coloured / seen < 0.02) return null;
  const top = bins.reduce((m, x) => (x.n > m.n ? x : m), bins[0]);
  if (!top.n) return null;
  let [r, g, b] = [top.r / top.n, top.g / top.n, top.b / top.n];
  const light = Math.max(r, g, b);
  if (light > 235) { const k = 235 / light; r *= k; g *= k; b *= k; } // keep it printable
  return toHex(r, g, b);
}

export type BadgeInput = {
  name: string;
  code: string;
  shop: string;
  role: string;
  photo?: string;
  logo?: string;
  /** #rrggbb. Defaults to the red of DEFAULT_BADGE_COLOR. */
  accent?: string;
  /** A wide logo that already holds the shop's name is shown alone instead of "mark | name". */
  logoWide?: boolean;
};

/** "grn_manager" -> "GRN Manager", "supervisor" -> "Supervisor". */
export function roleLabel(role: string): string {
  return role.split(/[\s_]+/).filter(Boolean).map((w) => (w.toLowerCase() === "grn" ? "GRN" : w[0]!.toUpperCase() + w.slice(1).toLowerCase())).join(" ");
}

const nameSize = (n: string) => (n.length <= 14 ? 5.2 : n.length <= 18 ? 4.6 : n.length <= 22 ? 3.9 : 3.1);

function initialsOf(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

/** The card as one HTML document (54 x 85.6 mm, a bank-card size), ready to print. */
export function badgeHtml(i: BadgeInput): string {
  const accent = badgeAccent(i.accent) ?? DEFAULT_BADGE_COLOR;
  const ink = readableOn(accent);
  const bits = code128(i.code);
  const bars = [...bits.matchAll(/1+/g)].map((r) => `<rect x="${r.index! + 10}" width="${r[0].length}" height="1"/>`).join("");
  const words = i.shop.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? "";
  const rest = words.slice(1).join(" ");
  const restSize = Math.round(Math.max(2.4, Math.min(3.6, 27 / (Math.max(1, rest.length) * 0.62))) * 10) / 10;
  const mark = i.logo
    ? `<img class="mark" src="${esc(i.logo)}" alt="">`
    : `<span class="mark disc">${esc((first[0] ?? "").toUpperCase())}</span>`;
  const header = i.logo && i.logoWide
    ? `<img class="wide" src="${esc(i.logo)}" alt="">`
    : `${mark}<i class="rule"></i><span class="word"><b class="w1">${esc(first)}</b>${rest ? `<b class="w2" style="font-size:${restSize}mm">${esc(rest)}</b>` : ""}</span>`;
  const photo = i.photo
    ? `<img class="photo" src="${esc(i.photo)}" alt="">`
    : `<span class="photo none">${esc(initialsOf(i.name))}</span>`;
  const art = `<svg class="art" viewBox="0 0 540 856" xmlns="http://www.w3.org/2000/svg"><path d="M0 0H200Q30 30 0 170Z" fill="${accent}"/><path d="M0 828C170 852 370 848 540 786V856H0Z" fill="#d5d8dc"/><path d="M0 846C200 866 400 858 540 768V856H0Z" fill="${accent}"/></svg>`;
  return `<!doctype html><meta charset="utf-8"><title>${esc(i.name)}</title><style>
@page{margin:6mm}
*{box-sizing:border-box}
html,body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Arial,"Helvetica Neue",Helvetica,sans-serif;color:#2b2d33}
.card{position:relative;width:54mm;height:85.6mm;border:.2mm solid #c9ccd1;border-radius:4mm;overflow:hidden;background:#fff;text-align:center}
.art{position:absolute;inset:0;width:100%;height:100%}
.slot{position:absolute;left:21.5mm;top:3.2mm;width:11mm;height:3.2mm;border:.25mm solid #cfd2d6;border-radius:2mm;background:#f3f4f6}
.head{position:absolute;left:0;right:0;top:8mm;height:11.5mm;display:flex;align-items:center;justify-content:center;gap:2mm}
.mark{width:11mm;height:11mm;object-fit:contain;flex:none}
.disc{display:flex;align-items:center;justify-content:center;border-radius:50%;background:${accent};color:${ink};font-weight:700;font-size:6mm}
.rule{display:block;width:.25mm;height:10mm;background:#3b3d42;flex:none}
.word{display:flex;flex-direction:column;align-items:flex-start;line-height:1.05;max-width:27mm;text-align:left}
.w1{font-size:5.2mm;font-style:italic;color:${accent}}
.w2{font-style:italic;color:#3b3d42}
.wide{max-width:42mm;max-height:12mm;object-fit:contain}
.photo{position:absolute;left:12mm;top:21.5mm;width:30mm;height:30mm;border:.6mm solid ${accent};border-radius:4.5mm;object-fit:cover;background:#fff}
.photo.none{display:flex;align-items:center;justify-content:center;font-size:11mm;font-weight:700;color:${accent};background:${accent}1f}
.name{position:absolute;left:2mm;right:2mm;top:53.6mm;height:6.8mm;display:flex;align-items:center;justify-content:center;font-weight:700;line-height:1.02;font-size:${nameSize(i.name)}mm}
.role{position:absolute;left:0;right:0;top:61mm;display:flex;justify-content:center}
.role span{min-width:24mm;max-width:46mm;padding:.9mm 4mm;border-radius:5mm;background:${accent};color:${ink};font-weight:700;font-size:3.3mm;line-height:1.25}
.bars{position:absolute;left:8mm;top:67.3mm;width:38mm;height:7.5mm}
.bars svg{width:100%;height:100%;shape-rendering:crispEdges}
.code{position:absolute;left:0;right:0;top:75.3mm;font-size:3.1mm;font-weight:700;letter-spacing:.2mm}
</style>
<div class="card">${art}<span class="slot"></span><div class="head">${header}</div>${photo}<div class="name">${esc(i.name)}</div><div class="role"><span>${esc(roleLabel(i.role))}</span></div>${bits ? `<div class="bars"><svg viewBox="0 0 ${bits.length + 20} 1" preserveAspectRatio="none" fill="#000">${bars}</svg></div>` : ""}<div class="code">${esc(i.code)}</div></div>`;
}

/** Loads a picture to learn its shape and main colour. Never throws; null when it cannot be read. */
async function readLogo(src: string): Promise<{ wide: boolean; color: string | null } | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await Promise.race([img.decode(), new Promise((_, no) => setTimeout(no, 4000))]);
    const wide = img.naturalWidth / Math.max(1, img.naturalHeight) >= 2.2;
    let color: string | null = null;
    try {
      const w = 64, h = Math.max(1, Math.round((64 * img.naturalHeight) / Math.max(1, img.naturalWidth)));
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0, w, h);
      color = dominantColor(g.getImageData(0, 0, w, h).data);
    } catch { /* a picture from another site cannot be read pixel by pixel */ }
    return { wide, color };
  } catch { return null; }
}

/**
 * Prints a card-sized badge. The barcode only identifies; approvals still need the PIN.
 * The colour is the owner's choice (Settings → Receipts), else the logo's main colour, else red.
 */
export async function printBadge(i: Omit<BadgeInput, "accent" | "logoWide"> & { color?: string }) {
  const abs = (u?: string) => (u && !u.startsWith("data:") ? new URL(u, location.origin).href : u);
  const logo = abs(i.logo);
  const info = logo ? await readLogo(logo) : null;
  const html = badgeHtml({ ...i, photo: abs(i.photo), logo, accent: badgeAccent(i.color) ?? info?.color ?? DEFAULT_BADGE_COLOR, logoWide: info?.wide });
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  const w = frame.contentWindow!;
  w.document.write(html);
  w.document.close();
  const pictures = [...w.document.images];
  await Promise.race([Promise.all(pictures.map((p) => p.decode().catch(() => undefined))), new Promise((r) => setTimeout(r, 5000))]);
  w.focus();
  w.print();
  setTimeout(() => frame.remove(), 60_000);
}
