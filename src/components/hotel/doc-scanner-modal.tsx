import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X, Camera, Loader2, ImageUp, SwitchCamera, RotateCcw, CheckCircle2, AlertTriangle, ShieldAlert, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { IdType } from "@/lib/hotel";
import type { FieldState, OcrWord } from "@/lib/nida-ocr";
import { DOC_FIELDS, SCAN_DOCS, guestFromDoc, isDocType, parseDrivingLicence, parsePassport, parseVoterQr, valueBox, type DocScan, type DocType, type GuestScan } from "@/lib/id-docs";
import { scanBeep } from "@/lib/scan-feedback";
import { IdScannerModal } from "./id-scanner-modal";

/** Opens the scanner made for the chosen document and lets staff change the document without closing it. The NIDA card keeps its own scanner. */
export function SmartIdScanner({ type, onClose, onScan }: { type: IdType; onClose: () => void; onScan: (r: GuestScan) => void }) {
  const [doc, setDoc] = useState<IdType>(type);
  const switcher = (
    <div role="group" aria-label="Document type" className="grid grid-cols-2 gap-1.5 mb-3">
      {SCAN_DOCS.map((d) => <button key={d.v} type="button" aria-pressed={doc === d.v} onClick={() => setDoc(d.v)} className={`min-h-11 px-2 py-1 rounded-lg border-2 text-xs sm:text-sm font-semibold leading-tight ${doc === d.v ? "border-primary bg-primary/10" : "border-border text-muted-foreground"}`}>{d.l}</button>)}
    </div>
  );
  // The key gives each document a fresh camera and reader.
  if (isDocType(doc)) return <DocScannerModal key={doc} type={doc} switcher={switcher} onClose={onClose} onScan={onScan} />;
  return <IdScannerModal switcher={switcher} onClose={onClose} onScan={onScan} />;
}

const TITLE: Record<DocType, string> = { passport: "Scan international passport", voter: "Scan voter ID", driving: "Scan driving licence" };
const GUIDE: Record<DocType, string> = {
  passport: "Hold the photo page flat. Keep the two lines of letters at the bottom in the picture.",
  voter: "Point the camera at the QR code on the front of the voter card.",
  driving: "Hold the front of the licence flat, with all the printed lines in the picture.",
};
const STATE: Record<FieldState, { label: string; cls: string }> = {
  ok: { label: "Read", cls: "bg-success/15 text-foreground" },
  check: { label: "Please check", cls: "bg-warning/20 text-foreground" },
  missing: { label: "Not read", cls: "bg-destructive/15 text-destructive" },
};
const QR_ID = "bitepay-voter-qr", QR_FILE_ID = "bitepay-voter-qr-file";
type Worker = { recognize: (img: HTMLCanvasElement, o: object, out: object) => Promise<{ data: { text: string; blocks?: unknown } }>; terminate: () => Promise<unknown> };
type Qr = { start: (cam: object, cfg: object, ok: (text: string) => void, fail: () => void) => Promise<unknown>; stop: () => Promise<void>; clear: () => void; getState: () => number; scanFile: (f: File, show: boolean) => Promise<string> };
type Shot = { url: string; width: number; height: number; boxes: { key: string; color: string; x: number; y: number; w: number; h: number }[] };

function turned(src: HTMLCanvasElement, angle: number): HTMLCanvasElement {
  if (!angle) return src;
  const c = document.createElement("canvas");
  const side = angle !== 180;
  c.width = side ? src.height : src.width; c.height = side ? src.width : src.height;
  const ctx = c.getContext("2d");
  if (!ctx) return src;
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate((angle * Math.PI) / 180); ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

/** The whole picture, then enlarged parts of it: a small code on a large photo is easier to read when it fills the picture. */
async function qrPictures(file: File): Promise<File[]> {
  const out = [file];
  try {
    const bmp = await createImageBitmap(file);
    const parts: [number, number, number, number][] = [[0.5, 0, 0.5, 1], [0, 0, 0.5, 1], [0.25, 0.1, 0.5, 0.8], [0, 0, 1, 1]];
    for (const [x, y, w, h] of parts) {
      const sw = bmp.width * w, sh = bmp.height * h, k = Math.min(2, 2400 / Math.max(sw, sh));
      const c = document.createElement("canvas"); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      const ctx = c.getContext("2d");
      if (!ctx) continue;
      ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, bmp.width * x, bmp.height * y, sw, sh, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
      if (blob) out.push(new File([blob], "part.png", { type: "image/png" }));
    }
    bmp.close();
  } catch { /* the original picture is still tried */ }
  return out;
}

/** Reads a passport or driving licence with the text reader, or a voter card from its QR code, then lets staff check every field. */
function DocScannerModal({ type, switcher, onClose, onScan }: { type: DocType; switcher?: ReactNode; onClose: () => void; onScan: (r: GuestScan) => void }) {
  const defs = DOC_FIELDS[type];
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const qrRef = useRef<Qr | null>(null);
  const busyRef = useRef(false);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<DocScan | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [shot, setShot] = useState<Shot | null>(null);
  const [text, setText] = useState("");
  const [round, setRound] = useState(0);
  const reviewing = scan !== null;

  const show = useCallback((found: DocScan, picture: Shot | null, read: string) => {
    scanBeep();
    setDraft(Object.fromEntries(DOC_FIELDS[type].map((d) => [d.key, found.fields[d.key]?.value ?? ""])));
    setShot(picture); setText(read); setError(""); setScan(found);
  }, [type]);

  // Passport and licence: plain camera picture for the text reader.
  useEffect(() => {
    if (type === "voter" || reviewing) return;
    let cancelled = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
      } catch { if (!cancelled) setError("Camera unavailable. Allow camera access or upload a photo of the document."); }
    })();
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  }, [type, facing, reviewing]);

  useEffect(() => () => { void workerRef.current?.terminate().catch(() => {}); }, []);

  const onQr = useCallback((decoded: string): boolean => {
    const found = parseVoterQr(decoded);
    if (!found.found) { setError(found.reviewMessage ?? "This QR code is not from a voter card. Point the camera at the code on the voter card."); return false; }
    show(found, null, decoded);
    return true;
  }, [show]);

  // Voter card: the QR code is read directly; no text reading.
  useEffect(() => {
    if (type !== "voter" || reviewing) return;
    let cancelled = false;
    // The library throws when asked to stop a scanner that is not running.
    const stop = async (s: Qr | null) => { if (!s) return; try { if (s.getState() === 2 || s.getState() === 3) { await s.stop(); s.clear(); } } catch { /* already stopped */ } };
    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        const s = new Html5Qrcode(QR_ID) as unknown as Qr;
        qrRef.current = s;
        await s.start({ facingMode: "environment" }, { fps: 10, aspectRatio: 1, qrbox: (w: number, h: number) => { const side = Math.max(160, Math.floor(Math.min(w, h) * 0.75)); return { width: side, height: side }; } }, (decoded) => { if (!cancelled) onQr(decoded); }, () => {});
        if (cancelled) await stop(s);
      } catch { if (!cancelled) setError("Camera unavailable. Allow camera access or upload a photo of the voter card."); }
    })();
    return () => { cancelled = true; void stop(qrRef.current); qrRef.current = null; };
  }, [type, reviewing, round, onQr]);

  const readQrFile = async (file: File) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const reader = new Html5Qrcode(QR_FILE_ID) as unknown as Qr;
      let decoded = "";
      for (const picture of await qrPictures(file)) { try { decoded = await reader.scanFile(picture, false); if (decoded) break; } catch { /* try the next part */ } }
      try { reader.clear(); } catch { /* nothing shown */ }
      if (!decoded) setError("No QR code could be read in that picture. Take a closer, sharper photo of the code or type the details.");
      else onQr(decoded);
    } catch { setError("Could not read the picture. Try again or type the details."); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const readText = useCallback(async (input: HTMLCanvasElement | File) => {
    if (busyRef.current || type === "voter") return;
    busyRef.current = true; setBusy(true); setError("");
    try {
      let source: HTMLCanvasElement;
      if (input instanceof HTMLCanvasElement) source = input;
      else {
        // An uploaded photo is cleaned up like a camera picture and is never kept.
        const bmp = await createImageBitmap(input);
        const w = Math.min(1800, bmp.width);
        source = document.createElement("canvas"); source.width = w; source.height = Math.round((w * bmp.height) / bmp.width);
        const ctx = source.getContext("2d");
        if (!ctx) throw new Error("no canvas");
        ctx.filter = "grayscale(1) contrast(1.3)"; ctx.drawImage(bmp, 0, 0, source.width, source.height); bmp.close();
      }
      if (!workerRef.current) { const { createWorker } = await import("tesseract.js"); workerRef.current = (await createWorker("eng")) as unknown as Worker; }
      // A document photographed sideways or upside down is turned and read again.
      for (const angle of input instanceof File ? [0, 90, 270, 180] : [0]) {
        const picture = turned(source, angle);
        const { data } = await workerRef.current.recognize(picture, {}, { text: true, blocks: true });
        const words: OcrWord[] = [];
        const walk = (n: unknown) => {
          if (!n || typeof n !== "object") return;
          const o = n as Record<string, unknown>;
          if (Array.isArray(o["symbols"]) && typeof o["text"] === "string" && typeof o["confidence"] === "number") { const b = o["bbox"] as OcrWord["bbox"] | undefined; words.push({ text: o["text"], confidence: o["confidence"], ...(b && typeof b.x0 === "number" ? { bbox: b } : {}) }); return; }
          for (const k of ["paragraphs", "lines", "words"]) { const kids = o[k]; if (Array.isArray(kids)) kids.forEach(walk); }
        };
        if (Array.isArray(data.blocks)) data.blocks.forEach(walk);
        const found = type === "passport" ? parsePassport(data.text, words) : parseDrivingLicence(data.text, words);
        if (!found.found) continue;
        const boxes = DOC_FIELDS[type].flatMap((d) => { const b = valueBox(found.fields[d.key]?.raw, words); return b ? [{ key: d.key, color: d.color, x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }] : []; });
        show(found, { url: picture.toDataURL("image/jpeg", 0.8), width: picture.width, height: picture.height, boxes }, data.text);
        return;
      }
      setError(type === "passport" ? "The passport could not be read. Hold the photo page flat, avoid glare and try again, or type the details." : "The licence could not be read. Hold it flat, avoid glare and try again, or type the details.");
    } catch { setError("Could not read the picture. Try again or type the details."); }
    finally { busyRef.current = false; setBusy(false); }
  }, [type, show]);

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const w = Math.min(1800, v.videoWidth);
    const c = document.createElement("canvas"); c.width = w; c.height = Math.round((w * v.videoHeight) / v.videoWidth);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.filter = "grayscale(1) contrast(1.3)"; ctx.drawImage(v, 0, 0, c.width, c.height);
    void readText(c);
  };
  const again = () => { setScan(null); setShot(null); setError(""); setRound((r) => r + 1); };

  const today = new Date().toISOString().slice(0, 10);
  const expired = (draft["expiry"] ?? "") !== "" && (draft["expiry"] ?? "") < today;
  const stateOf = (k: string): FieldState => {
    const f = scan?.fields[k], v = draft[k] ?? "";
    if (!f) return "missing";
    return v !== f.value ? (v.trim() ? "check" : "missing") : f.state;
  };
  const edit = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <div className="fixed inset-0 z-[60] bg-foreground/70 grid place-items-center p-3" onClick={onClose}>
      <div role="dialog" aria-label={TITLE[type]} className="bg-background rounded-lg w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4" onClick={(e) => e.stopPropagation()}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 mb-3">
          <h3 className="font-bold flex items-center gap-2 min-w-0">{type === "voter" ? <QrCode className="w-5 h-5 shrink-0 text-primary" /> : <Camera className="w-5 h-5 shrink-0 text-primary" />}<span className="truncate">{reviewing ? "Check the details" : TITLE[type]}</span></h3>
          <Button variant="ghost" size="icon" aria-label="Close ID scanner" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>

        {!reviewing && <>
          {switcher}
          {type === "voter" ? <div className="relative w-full aspect-square bg-muted rounded-xl overflow-hidden"><div id={QR_ID} key={round} className="w-full h-full" /></div> : <div className="relative w-full aspect-[4/3] bg-muted rounded-xl overflow-hidden">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div aria-hidden className={`pointer-events-none absolute left-[4%] right-[4%] top-1/2 -translate-y-1/2 rounded-xl border-2 border-primary shadow-[0_0_0_9999px_rgb(0_0_0/0.35)] ${type === "passport" ? "aspect-[1.42]" : "aspect-[1.586]"}`} />
            {busy && <div className="absolute inset-0 grid place-items-center bg-foreground/40"><span className="inline-flex items-center gap-2 rounded-full bg-background px-3 py-2 text-sm font-medium"><Loader2 className="w-4 h-4 motion-safe:animate-spin" /><span>Reading the document…</span></span></div>}
          </div>}
          <div id={QR_FILE_ID} className="hidden" />
          <p role="status" className="mt-2 text-sm font-medium text-center">{GUIDE[type]}</p>
          {error && <p role="alert" className="text-sm text-destructive mt-3">{error}</p>}
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 mt-3">
            {type !== "voter" && <Button onClick={capture} disabled={busy} className="h-12">{busy ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" /> : <Camera className="w-4 h-4" />} Read document</Button>}
            <label className={`h-12 inline-flex items-center justify-center gap-2 rounded-md border text-sm font-medium cursor-pointer ${type === "voter" ? "min-[360px]:col-span-2" : ""}`}>
              {busy && type === "voter" ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" /> : <ImageUp className="w-4 h-4" />} Upload photo
              <input type="file" accept="image/*" aria-label="Upload photo of the document" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void (type === "voter" ? readQrFile(f) : readText(f)); e.target.value = ""; }} />
            </label>
            {type !== "voter" && <Button type="button" variant="outline" className="h-11 min-[360px]:col-span-2" onClick={() => setFacing(facing === "environment" ? "user" : "environment")}><SwitchCamera className="w-4 h-4" />Switch camera</Button>}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">The picture is read on this device and is not saved. The signature is never read or stored.</p>
        </>}

        {reviewing && <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Compare each line with the document and correct anything that is wrong. Empty lines could not be read.</p>
          {scan.reviewMessage && <p role="alert" className="text-sm text-destructive">{scan.reviewMessage}</p>}
          {shot && <div className="relative w-full overflow-hidden rounded-lg border" style={{ aspectRatio: `${shot.width} / ${shot.height}` }}>
            <img src={shot.url} alt="The document as it was read, with the values that were found marked" className="absolute inset-0 w-full h-full" />
            {shot.boxes.map((b) => <span key={b.key} aria-hidden className="absolute rounded-xs" style={{ left: `${(b.x / shot.width) * 100}%`, top: `${(b.y / shot.height) * 100}%`, width: `${(b.w / shot.width) * 100}%`, height: `${(b.h / shot.height) * 100}%`, outline: `2px solid ${b.color}`, outlineOffset: "2px" }} />)}
          </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            {defs.map((d) => {
              const st = stateOf(d.key), f = scan?.fields[d.key], v = draft[d.key] ?? "";
              const same = f != null && v === f.value;
              return (
                <label key={d.key} className="block min-w-0 rounded-lg border bg-surface p-2.5 pl-3 space-y-1.5" style={{ borderLeft: `6px solid ${d.color}` }}>
                  <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm font-medium"><span className="min-w-0">{d.label}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATE[st].cls}`}><span>{STATE[st].label}</span>{same && f.confidence != null && <span data-no-translate> · {f.confidence}%</span>}</span></span>
                  {d.kind === "sex" ? <select aria-label={d.label} value={v} onChange={(e) => edit(d.key, e.target.value)} className="h-12 w-full min-w-0 rounded-md border bg-background px-3"><option value="">Not read</option><option value="M">Male</option><option value="F">Female</option></select>
                    : <Input aria-label={d.label} type={d.kind === "date" ? "date" : "text"} value={v} onChange={(e) => edit(d.key, e.target.value)} className="h-12" />}
                  {same && f.note && <span className="block text-xs text-muted-foreground">{f.note}</span>}
                </label>
              );
            })}
          </div>
          {expired && <p role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"><AlertTriangle className="w-4 h-4 mt-0.5 text-destructive" /><span>This document has expired. You can still register the guest.</span></p>}
          <p className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground"><ShieldAlert className="w-4 h-4 mt-0.5" /><span>Reading a document does not prove it is genuine. Compare the photo on the document with the guest.</span></p>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={again}><RotateCcw className="w-4 h-4" />Scan again</Button>
            <Button type="button" className="h-12" onClick={() => onScan(guestFromDoc(type, draft, text))}><CheckCircle2 className="w-4 h-4" />Use these details</Button>
          </div>
        </div>}
      </div>
    </div>
  );
}
