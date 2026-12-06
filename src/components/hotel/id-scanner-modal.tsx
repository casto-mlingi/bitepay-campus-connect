import { useEffect, useRef, useState } from "react";
import { X, Camera, Loader2, ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseIdText, type IdType } from "@/lib/hotel";
import { scanBeep } from "@/lib/scan-feedback";

export type IdScan = { name?: string; id_number?: string; id_type?: IdType };

/** Reads a guest's NIDA card, passport or licence with the camera and fills name and number. */
export function IdScannerModal({ onClose, onScan }: { onClose: () => void; onScan: (r: IdScan) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } });
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = s;
        if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
      } catch { if (!cancelled) setError("Camera unavailable. Allow camera access or upload a photo of the ID."); }
    })();
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((t) => t.stop()); };
  }, []);

  const read = async (source: HTMLCanvasElement | File) => {
    setBusy(true); setError("");
    try {
      const { recognize } = await import("tesseract.js");
      const { data } = await recognize(source, "eng");
      const r = parseIdText(data.text);
      if (r.id_number || r.name) { scanBeep(); onScan(r); } else setError("Could not read the ID. Hold it flat, avoid glare and try again — or type the details.");
    } catch { setError("Could not read the picture. Try again or type the details."); }
    finally { setBusy(false); }
  };

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.filter = "grayscale(1) contrast(1.4)";
    ctx.drawImage(v, 0, 0);
    void read(c);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-foreground/70 grid place-items-center p-3" onClick={onClose}>
      <div role="dialog" aria-label="Scan ID or passport" className="bg-background rounded-lg w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold flex items-center gap-2 min-w-0"><Camera className="w-5 h-5 text-primary" /> Scan ID or passport</h3>
          <Button variant="ghost" size="icon" aria-label="Close ID scanner" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>
        <div className="relative w-full aspect-[4/3] bg-muted rounded-xl overflow-hidden">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
          <div className="pointer-events-none absolute inset-[10%] border-2 border-primary rounded-lg" />
        </div>
        {error && <p role="alert" className="text-sm text-destructive mt-3">{error}</p>}
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 mt-3">
          <Button onClick={capture} disabled={busy} className="h-12">{busy ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" /> : <Camera className="w-4 h-4" />} Read ID</Button>
          <label className="h-12 inline-flex items-center justify-center gap-2 rounded-md border text-sm font-medium cursor-pointer">
            <ImageUp className="w-4 h-4" /> Upload photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} />
          </label>
        </div>
      </div>
    </div>
  );
}
