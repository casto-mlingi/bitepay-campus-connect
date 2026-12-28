import { useState } from "react";
import { uploadImage } from "@/lib/images.functions";
import { Input } from "@/components/ui/input";

export const SECTIONS = ["Tills", "Receiving (GRN)", "Shelves", "Fresh produce", "Bakery", "Butchery", "Security", "Cleaning", "Office"];
export const SHIFT_PATTERNS = ["Morning", "Afternoon", "Night", "Rotating"];
export type StaffExtras = { photo_url?: string; section?: string; shift_pattern?: string; hired_at?: string; emergency_contact?: string };

/** A person's picture, or their initials when there is none. */
export function Avatar({ name, url, size = "w-12 h-12" }: { name: string; url?: string; size?: string }) {
  return url ? <img src={url} alt="" className={`${size} rounded-full object-cover shrink-0 border`} />
    : <span aria-hidden className={`${size} rounded-full shrink-0 grid place-items-center bg-primary/10 text-primary font-bold`}>{name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>;
}

async function squarePhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 320 });
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 320, 320);
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** The supermarket details shared by the add and edit forms. */
export function StaffFields({ name, value, onChange }: { name: string; value: StaffExtras; onChange: (v: StaffExtras) => void }) {
  const [msg, setMsg] = useState("");
  const set = (patch: StaffExtras) => onChange({ ...value, ...patch });
  const pick = async (file: File) => {
    setMsg("Uploading photo…");
    try { set({ photo_url: (await uploadImage({ data: { dataUrl: await squarePhoto(file) } })).url }); setMsg(""); }
    catch { setMsg("The photo could not be uploaded. You can add it later."); }
  };
  const select = "block w-full h-10 border rounded-md bg-background px-2 text-sm";
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Avatar name={name || "?"} url={value.photo_url} size="w-16 h-16" />
        <label className="text-sm">Profile photo<input type="file" accept="image/*" className="block mt-1 text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} /></label>
      </div>
      {msg && <p role="status" className="text-xs">{msg}</p>}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>Section<select className={select} value={value.section ?? ""} onChange={(e) => set({ section: e.target.value })}><option value="">Choose…</option>{SECTIONS.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>Usual shift<select className={select} value={value.shift_pattern ?? ""} onChange={(e) => set({ shift_pattern: e.target.value })}><option value="">Choose…</option>{SHIFT_PATTERNS.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>Start date<Input type="date" value={value.hired_at ?? ""} onChange={(e) => set({ hired_at: e.target.value })} /></label>
        <label>Emergency contact<Input value={value.emergency_contact ?? ""} maxLength={60} placeholder="Name and phone" onChange={(e) => set({ emergency_contact: e.target.value })} /></label>
      </div>
    </div>
  );
}
