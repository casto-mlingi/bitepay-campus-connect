import { useMemo, useRef, useState } from "react";
import { Images, X, Check, AlertTriangle } from "lucide-react";
import { useStore } from "@/lib/store";
import { uploadImage } from "@/lib/images.functions";
import { matchPhotos, type PhotoMatch } from "@/lib/photo-match";

const MAX_FILES = 300;

/** Square 640px JPEG: small enough for phones and the shop page, cropped from the middle. */
export async function squarePhoto(file: Blob, size = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Inventory → Add pictures: pick many photos named by barcode, SKU or item name; each goes to its item. */
export function BulkPhotos() {
  const { products, store, updateProduct, isOnline } = useStore();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [skipExisting, setSkipExisting] = useState(true);
  const [done, setDone] = useState<Record<string, "ok" | "fail">>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const pick = useRef<HTMLInputElement>(null);

  const items = useMemo(() => products.filter((p) => p.store_id === store?.id && !p.archived_at), [products, store?.id]);
  const matches: PhotoMatch[] = useMemo(() => matchPhotos(files.map((f) => f.name), items), [files, items]);
  const todo = matches.filter((m) => m.itemId && !(skipExisting && m.replaces) && done[m.file] !== "ok");
  const unmatched = matches.filter((m) => !m.itemId);

  const start = async () => {
    if (!isOnline) { setMsg("Connect to the internet to upload pictures"); return; }
    setBusy(true); setMsg("");
    const queue = [...todo];
    let ok = 0, fail = 0;
    const work = async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        const file = files.find((f) => f.name === m.file);
        try {
          if (!file) throw new Error("missing");
          const { url } = await uploadImage({ data: { dataUrl: await squarePhoto(file) } });
          updateProduct(m.itemId!, { image: url });
          ok++; setDone((d) => ({ ...d, [m.file]: "ok" }));
        } catch {
          fail++; setDone((d) => ({ ...d, [m.file]: "fail" }));
        }
      }
    };
    await Promise.all([work(), work(), work()]);
    setBusy(false);
    setMsg(`${ok} picture${ok === 1 ? "" : "s"} added${fail ? ` · ${fail} failed — press Upload again to retry` : ""}. Items update right away; no need to press Save.`);
  };

  const close = () => { if (busy) return; setOpen(false); setFiles([]); setDone({}); setMsg(""); };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 h-10 px-3 rounded-lg border text-sm font-semibold bg-background hover:bg-muted">
        <Images className="size-4" /> Add pictures in bulk
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={close}>
          <div className="bg-background w-full sm:max-w-2xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="font-bold">Add pictures in bulk</h2>
              <button type="button" aria-label="Close" onClick={close} className="p-1"><X className="size-5" /></button>
            </div>
            <div className="p-4 overflow-y-auto grid gap-3 text-sm">
              <p className="text-muted-foreground">Name each photo by the item's <b>barcode</b>, <b>SKU</b> or <b>exact name</b> (for example <code>6201234567890.jpg</code> or <code>Azam Juice 1L.jpg</code>), then choose them all at once. Up to {MAX_FILES} photos at a time.</p>
              <input ref={pick} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { setFiles(Array.from(e.target.files ?? []).slice(0, MAX_FILES)); setDone({}); setMsg(""); e.target.value = ""; }} />
              <div className="flex flex-wrap gap-2 items-center">
                <button type="button" disabled={busy} onClick={() => pick.current?.click()} className="h-10 px-4 rounded-lg bg-foreground text-background font-semibold disabled:opacity-50">{files.length ? "Choose other photos" : "Choose photos"}</button>
                <label className="flex items-center gap-2"><input type="checkbox" checked={skipExisting} onChange={(e) => setSkipExisting(e.target.checked)} /> Keep pictures items already have</label>
              </div>
              {files.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <span className="px-2 py-1 rounded-full bg-emerald-100 text-emerald-800">{matches.filter((m) => m.itemId).length} matched</span>
                    <span className="px-2 py-1 rounded-full bg-amber-100 text-amber-800">{unmatched.length} not matched</span>
                    {skipExisting && <span className="px-2 py-1 rounded-full bg-muted">{matches.filter((m) => m.itemId && m.replaces).length} skipped (already have a picture)</span>}
                  </div>
                  <ul className="border rounded-lg divide-y max-h-72 overflow-y-auto">
                    {matches.map((m) => (
                      <li key={m.file} className="flex items-center gap-2 px-3 py-2">
                        {m.itemId ? (done[m.file] === "fail" ? <AlertTriangle className="size-4 text-destructive shrink-0" /> : <Check className={`size-4 shrink-0 ${done[m.file] === "ok" ? "text-emerald-600" : "text-muted-foreground"}`} />) : <AlertTriangle className="size-4 text-amber-600 shrink-0" />}
                        <span className="truncate flex-1">{m.file}</span>
                        <span className="text-xs text-muted-foreground text-right truncate max-w-[50%]">{m.itemId ? `→ ${m.itemName} (${m.by})${m.replaces ? skipExisting ? " · skipped" : " · replaces" : ""}` : m.reason}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {msg && <p className="text-sm">{msg}</p>}
            </div>
            <div className="p-4 border-t flex justify-end gap-2">
              <button type="button" onClick={close} disabled={busy} className="h-10 px-4 rounded-lg border font-semibold disabled:opacity-50">Close</button>
              <button type="button" onClick={start} disabled={busy || !todo.length} className="h-10 px-4 rounded-lg bg-primary text-primary-foreground font-semibold disabled:opacity-50">
                {busy ? `Uploading… ${Object.keys(done).length}/${todo.length + Object.values(done).filter((v) => v === "ok").length}` : `Upload ${todo.length} picture${todo.length === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
