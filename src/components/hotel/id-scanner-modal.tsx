import { useCallback, useEffect, useRef, useState } from "react";
import { X, Camera, Loader2, ImageUp, SwitchCamera, Flashlight, RotateCcw, CheckCircle2, AlertTriangle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseIdText, type IdType } from "@/lib/hotel";
import { parseNidaCard, nidaRegions, applyRegion, formatNida, isNidaNumber, type NidaKey, type NidaScan, type FieldState, type OcrWord } from "@/lib/nida-ocr";
import { frameIssue, frameQuality, type FrameIssue } from "@/lib/scan-quality";
import { scanBeep } from "@/lib/scan-feedback";

export type IdScan = { name?: string; id_number?: string; id_type?: IdType; given_names?: string; last_name?: string; dob?: string; sex?: "M" | "F"; id_expiry?: string };

/** Field colours follow the NIDA card guide the hotel uses to train staff. */
const ZONES: { key: NidaKey | "signature"; label: string; color: string; box: [number, number, number, number] }[] = [
  { key: "nida_number", label: "NIDA number", color: "#ef4444", box: [3, 20.5, 54.5, 8.5] },
  { key: "given_names", label: "First and second name", color: "#2563eb", box: [11, 29.5, 30.5, 8.5] },
  { key: "last_name", label: "Last name", color: "#eab308", box: [26.5, 41.5, 15, 8.5] },
  { key: "dob", label: "Date of birth", color: "#111827", box: [35.5, 54, 25, 9.5] },
  { key: "sex", label: "Sex", color: "#ec4899", box: [10.5, 65, 12.5, 9.5] },
  { key: "signature", label: "Signature", color: "#f97316", box: [39, 75, 25, 14.5] },
];
const COLOR: Record<NidaKey, string> = { nida_number: "#ef4444", given_names: "#2563eb", last_name: "#eab308", dob: "#111827", sex: "#ec4899", expiry: "#f97316" };
const HINT: Record<FrameIssue, string> = { dark: "Too dark. Move to better light.", glare: "Too much glare. Tilt the card slightly.", blurry: "Hold the card steady inside the frame." };
const STATE: Record<FieldState, { label: string; cls: string }> = {
  ok: { label: "Read", cls: "bg-success/15 text-foreground" },
  check: { label: "Please check", cls: "bg-warning/20 text-foreground" },
  missing: { label: "Not read", cls: "bg-destructive/15 text-destructive" },
};
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();
type Draft = Record<NidaKey, string>;
/** Where the card frame sits inside a captured picture. */
type CardRect = { x: number; y: number; w: number; h: number };

/** Reads a guest's NIDA card (or a passport or licence) with the camera, then lets staff check every field before it is used. */
export function IdScannerModal({ onClose, onScan, switcher }: { onClose: () => void; onScan: (r: IdScan) => void; /** Document choice shown above the camera. */ switcher?: React.ReactNode }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<{ recognize: (img: HTMLCanvasElement, o: object, out: object) => Promise<{ data: { text: string; blocks?: unknown } }>; setParameters: (p: Record<string, string>) => Promise<unknown>; terminate: () => Promise<unknown> } | null>(null);
  const busyRef = useRef(false);
  const steady = useRef(0);
  const autoTries = useRef(0);
  const waitUntil = useRef(0);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [torch, setTorch] = useState(false);
  const [torchOk, setTorchOk] = useState(false);
  const [auto, setAuto] = useState(true);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<NidaScan | null>(null);
  const [draft, setDraft] = useState<Draft>({ nida_number: "", given_names: "", last_name: "", dob: "", sex: "", expiry: "" });
  const reviewing = scan !== null;

  useEffect(() => {
    if (reviewing) return;
    let cancelled = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        const caps = s.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchOk(!!caps?.torch); setTorch(false);
        if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
      } catch { if (!cancelled) setError("Camera unavailable. Allow camera access or upload a photo of the ID."); }
    })();
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  }, [facing, reviewing]);

  useEffect(() => () => { void workerRef.current?.terminate().catch(() => {}); }, []);

  const toggleTorch = async () => {
    try { await streamRef.current?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); } catch { setTorchOk(false); }
  };

  /** The part of the camera picture that sits inside the card frame, at the size asked for. */
  const grab = useCallback((maxWidth: number): { canvas: HTMLCanvasElement; card: CardRect } | null => {
    const v = videoRef.current, box = boxRef.current, guide = guideRef.current;
    if (!v || !box || !guide || !v.videoWidth) return null;
    const b = box.getBoundingClientRect(), g = guide.getBoundingClientRect();
    if (!b.width || !b.height) return null;
    const scale = Math.max(b.width / v.videoWidth, b.height / v.videoHeight);
    const ox = (v.videoWidth * scale - b.width) / 2, oy = (v.videoHeight * scale - b.height) / 2;
    const pad = g.width * 0.03;
    const sx = Math.max(0, (g.left - b.left - pad + ox) / scale), sy = Math.max(0, (g.top - b.top - pad + oy) / scale);
    const sw = Math.min(v.videoWidth - sx, (g.width + 2 * pad) / scale), sh = Math.min(v.videoHeight - sy, (g.height + 2 * pad) / scale);
    if (sw <= 0 || sh <= 0) return null;
    const w = Math.round(Math.min(maxWidth, Math.max(sw, 1))), h = Math.round((w * sh) / sw);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    if (maxWidth > 400) ctx.filter = "grayscale(1) contrast(1.35)";
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
    const k = w / sw, gx = (g.left - b.left + ox) / scale, gy = (g.top - b.top + oy) / scale;
    return { canvas: c, card: { x: (gx - sx) * k, y: (gy - sy) * k, w: (g.width / scale) * k, h: (g.height / scale) * k } };
  }, []);

  const read = useCallback(async (input: HTMLCanvasElement | File, fromAuto: boolean, cardRect?: CardRect) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError("");
    try {
      let source: HTMLCanvasElement;
      if (input instanceof HTMLCanvasElement) source = input;
      else {
        // An uploaded photo gets the same clean-up as a camera picture and is never kept.
        const bmp = await createImageBitmap(input);
        const w = Math.min(1600, bmp.width);
        source = document.createElement("canvas"); source.width = w; source.height = Math.round((w * bmp.height) / bmp.width);
        const ctx = source.getContext("2d");
        if (!ctx) throw new Error("no canvas");
        ctx.filter = "grayscale(1) contrast(1.35)"; ctx.drawImage(bmp, 0, 0, source.width, source.height); bmp.close();
      }
      if (!workerRef.current) { const { createWorker } = await import("tesseract.js"); workerRef.current = (await createWorker("eng")) as unknown as NonNullable<typeof workerRef.current>; }
      const { data } = await workerRef.current.recognize(source, {}, { text: true, blocks: true });
      const words: OcrWord[] = [];
      const walk = (n: unknown) => {
        if (!n || typeof n !== "object") return;
        const o = n as Record<string, unknown>;
        if (Array.isArray(o["symbols"]) && typeof o["text"] === "string" && typeof o["confidence"] === "number") { const b = o["bbox"] as OcrWord["bbox"] | undefined; words.push({ text: o["text"], confidence: o["confidence"], ...(b && typeof b.x0 === "number" ? { bbox: b } : {}) }); return; }
        for (const k of ["paragraphs", "lines", "words"]) { const kids = o[k]; if (Array.isArray(kids)) kids.forEach(walk); }
      };
      if (Array.isArray(data.blocks)) data.blocks.forEach(walk);
      let card = parseNidaCard(data.text, words);
      if (card.found) {
        // Lines that did not come through are read once more on their own, limited to the characters they can hold.
        const regions = nidaRegions(card, words, source.width, source.height, cardRect);
        if (regions.length) {
          try {
            for (const r of regions) {
              await workerRef.current.setParameters({ tessedit_char_whitelist: r.whitelist, tessedit_pageseg_mode: r.mode });
              const part = await workerRef.current.recognize(source, { rectangle: r.rect }, { text: true });
              card = applyRegion(card, r.key, part.data.text);
            }
          } finally { await workerRef.current.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "6" }); }
        }
        scanBeep();
        setDraft({ nida_number: card.fields.nida_number.value, given_names: card.fields.given_names.value, last_name: card.fields.last_name.value, dob: card.fields.dob.value, sex: card.fields.sex.value, expiry: card.fields.expiry.value });
        setScan(card);
        return;
      }
      const other = parseIdText(data.text);
      if (!fromAuto && (other.id_number || other.name)) { scanBeep(); onScan(other); return; }
      if (fromAuto) { autoTries.current += 1; waitUntil.current = Date.now() + 3500; if (autoTries.current >= 4) { setAuto(false); setError("The card could not be read automatically. Line it up and tap Read card, or type the details."); } }
      else setError("Could not read the ID. Hold it flat, avoid glare and try again — or type the details.");
    } catch { setError("Could not read the picture. Try again or type the details."); if (fromAuto) setAuto(false); }
    finally { busyRef.current = false; setBusy(false); }
  }, [onScan]);

  // Checks light and focus twice a second and reads the card by itself once the picture is good.
  useEffect(() => {
    if (reviewing) return;
    const id = window.setInterval(() => {
      if (busyRef.current) return;
      const small = grab(320)?.canvas;
      const ctx = small?.getContext("2d");
      if (!small || !ctx) return;
      const issue = frameIssue(frameQuality(ctx.getImageData(0, 0, small.width, small.height).data, small.width, small.height));
      setHint(issue ? HINT[issue] : "");
      steady.current = issue ? 0 : steady.current + 1;
      if (auto && steady.current >= 3 && Date.now() > waitUntil.current) { steady.current = 0; const c = grab(1600); if (c) void read(c.canvas, true, c.card); }
    }, 500);
    return () => window.clearInterval(id);
  }, [auto, grab, read, reviewing]);

  const capture = () => { const c = grab(1600); if (c) void read(c.canvas, false, c.card); };
  const again = () => { setScan(null); setError(""); autoTries.current = 0; steady.current = 0; waitUntil.current = Date.now() + 1500; };

  const stateOf = (k: NidaKey): FieldState => {
    if (!scan) return "missing";
    if (draft[k] !== scan.fields[k].value) return draft[k].trim() ? "check" : "missing";
    return scan.fields[k].state;
  };
  const today = new Date().toISOString().slice(0, 10);
  const expired = draft.expiry !== "" && draft.expiry < today;
  const numberOk = isNidaNumber(draft.nida_number);
  const use = () => {
    const name = titleCase(`${draft.given_names} ${draft.last_name}`);
    onScan({
      id_type: "nida", ...(draft.nida_number.trim() ? { id_number: formatNida(draft.nida_number) } : {}), ...(name ? { name } : {}),
      ...(draft.given_names.trim() ? { given_names: draft.given_names.trim().toUpperCase() } : {}), ...(draft.last_name.trim() ? { last_name: draft.last_name.trim().toUpperCase() } : {}),
      ...(draft.dob ? { dob: draft.dob } : {}), ...(draft.sex === "M" || draft.sex === "F" ? { sex: draft.sex } : {}), ...(draft.expiry ? { id_expiry: draft.expiry } : {}),
    });
  };
  const row = (k: NidaKey, label: string, control: React.ReactNode) => {
    const st = stateOf(k); const note = scan && draft[k] === scan.fields[k].value ? scan.fields[k].note : undefined;
    return (
      <label key={k} className="block min-w-0 rounded-lg border bg-surface p-2.5 pl-3 space-y-1.5" style={{ borderLeft: `6px solid ${COLOR[k]}` }}>
        <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm font-medium"><span className="min-w-0">{label}</span><span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATE[st].cls}`}>{STATE[st].label}</span></span>
        {control}
        {note && <span className="block text-xs text-muted-foreground">{note}</span>}
      </label>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] bg-foreground/70 grid place-items-center p-3" onClick={onClose}>
      <div role="dialog" aria-label="Scan NIDA card" className="bg-background rounded-lg w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4" onClick={(e) => e.stopPropagation()}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 mb-3">
          <h3 className="font-bold flex items-center gap-2 min-w-0"><Camera className="w-5 h-5 shrink-0 text-primary" /><span className="truncate">{reviewing ? "Check the details" : "Scan NIDA card"}</span></h3>
          <Button variant="ghost" size="icon" aria-label="Close ID scanner" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>

        {!reviewing && <>
          {switcher}
          <div ref={boxRef} className="relative w-full aspect-[4/3] bg-muted rounded-xl overflow-hidden">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div ref={guideRef} className="pointer-events-none absolute left-[4%] right-[4%] top-1/2 -translate-y-1/2 aspect-[1.586] rounded-xl border-2 border-primary shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]">
              {ZONES.map((z) => <div key={z.key} aria-hidden className="absolute rounded-sm" style={{ left: `${z.box[0]}%`, top: `${z.box[1]}%`, width: `${z.box[2]}%`, height: `${z.box[3]}%`, border: `2px solid ${z.color}`, boxShadow: "0 0 0 1px rgb(255 255 255 / 0.7)" }} />)}
            </div>
            {busy && <div className="absolute inset-0 grid place-items-center bg-foreground/40"><span className="inline-flex items-center gap-2 rounded-full bg-background px-3 py-2 text-sm font-medium"><Loader2 className="w-4 h-4 motion-safe:animate-spin" /><span>Reading the card…</span></span></div>}
          </div>
          <p role="status" className="mt-2 min-h-5 text-sm font-medium text-center">{busy ? "" : hint || (auto ? "Fit the front of the card inside the frame. It is read automatically." : "Fit the front of the card inside the frame, then tap Read card.")}</p>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">{ZONES.map((z) => <li key={z.key} className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block w-3 h-3 rounded-sm border border-border" style={{ background: z.color }} /><span>{z.label}</span></li>)}</ul>
          {error && <p role="alert" className="text-sm text-destructive mt-3">{error}</p>}
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 mt-3">
            <Button onClick={capture} disabled={busy} className="h-12">{busy ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" /> : <Camera className="w-4 h-4" />} Read card</Button>
            <label className="h-12 inline-flex items-center justify-center gap-2 rounded-md border text-sm font-medium cursor-pointer">
              <ImageUp className="w-4 h-4" /> Upload photo
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f, false); e.target.value = ""; }} />
            </label>
            <Button type="button" variant="outline" className="h-11" onClick={() => setFacing(facing === "environment" ? "user" : "environment")}><SwitchCamera className="w-4 h-4" />Switch camera</Button>
            {torchOk && <Button type="button" variant="outline" className="h-11" aria-pressed={torch} onClick={toggleTorch}><Flashlight className="w-4 h-4" />Light</Button>}
            <Button type="button" variant="outline" className={`h-11 ${torchOk ? "min-[360px]:col-span-2" : ""}`} aria-pressed={auto} onClick={() => { autoTries.current = 0; setAuto(!auto); }}>{auto ? "Automatic reading: on" : "Automatic reading: off"}</Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">The picture is read on this device and is not saved. The signature is never read or stored.</p>
        </>}

        {reviewing && <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Compare each line with the card and correct anything that is wrong. Empty lines could not be read.</p>
          {row("nida_number", "NIDA number", <Input aria-label="NIDA number" inputMode="numeric" value={draft.nida_number} onChange={(e) => setDraft({ ...draft, nida_number: e.target.value })} className="h-12 font-mono" />)}
          {draft.nida_number.trim() !== "" && !numberOk && <p role="alert" className="text-sm text-destructive">A NIDA number has 20 digits and starts with the date of birth.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {row("given_names", "First and second name", <Input aria-label="First and second name" value={draft.given_names} onChange={(e) => setDraft({ ...draft, given_names: e.target.value })} className="h-12" />)}
            {row("last_name", "Last name", <Input aria-label="Last name" value={draft.last_name} onChange={(e) => setDraft({ ...draft, last_name: e.target.value })} className="h-12" />)}
            {row("dob", "Date of birth", <Input aria-label="Date of birth" type="date" max={today} value={draft.dob} onChange={(e) => setDraft({ ...draft, dob: e.target.value })} className="h-12" />)}
            {row("sex", "Sex", <select aria-label="Sex" value={draft.sex} onChange={(e) => setDraft({ ...draft, sex: e.target.value })} className="h-12 w-full min-w-0 rounded-md border bg-background px-3"><option value="">Not read</option><option value="M">Male</option><option value="F">Female</option></select>)}
          </div>
          {row("expiry", "ID expiry date", <Input aria-label="ID expiry date" type="date" value={draft.expiry} onChange={(e) => setDraft({ ...draft, expiry: e.target.value })} className="h-12" />)}
          {expired && <p role="alert" className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"><AlertTriangle className="w-4 h-4 mt-0.5 text-destructive" /><span>This ID card has expired.</span></p>}
          <p className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground"><ShieldAlert className="w-4 h-4 mt-0.5" /><span>Reading a card does not prove it is genuine. Compare the photo on the card with the guest.</span></p>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={again}><RotateCcw className="w-4 h-4" />Scan again</Button>
            <Button type="button" className="h-12" onClick={use}><CheckCircle2 className="w-4 h-4" />Use these details</Button>
          </div>
        </div>}
      </div>
    </div>
  );
}
