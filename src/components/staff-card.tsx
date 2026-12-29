import { useState } from "react";
import { printBadge } from "@/lib/staff-badge";
import { StaffRecords } from "@/components/staff-records";
import { accountability } from "@/lib/staff-accountability";
import { staffDebtBalances, STAFF_CREDIT_LIMIT } from "@/lib/staff-debts";
import { staffPerformance, progress } from "@/lib/staff-performance";
import { useStore, type Profile } from "@/lib/store";
import { uploadImage } from "@/lib/images.functions";
import { nextStaffCode } from "@/lib/staff-code";
import { Button } from "@/components/ui/button";

/** Shrinks a picked photo to a small square before it is uploaded. */
async function squarePhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 320 });
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 320, 320);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function StaffCard({ id, onClose }: { id: string; onClose: () => void }) {
  const { profiles, store, updateStaff, can, orders, shifts, goodsReceipts, purchases, staffDebtPayments } = useStore();
  const [period, setPeriod] = useState("month");
  const [msg, setMsg] = useState("");
  const p: Profile | undefined = profiles.find((x) => x.id === id);
  if (!p || !store) return null;
  const role = p.memberships?.find((m) => m.store_id === store.id)?.staff_role ?? p.staff_role ?? "cashier";
  const save = (patch: { photo_url?: string; staff_code?: string }) => { const r = updateStaff(p.id, patch); setMsg(r.ok ? "Saved" : r.reason); };
  const pick = async (file: File) => {
    setMsg("Uploading…");
    try { save({ photo_url: (await uploadImage({ data: { dataUrl: await squarePhoto(file) } })).url }); }
    catch { setMsg("The photo could not be uploaded. Check the connection."); }
  };
  const now = new Date();
  const from = period === "month" ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : new Date(now.getFullYear(), now.getMonth(), now.getDate() - (period === "week" ? 6 : 89)).getTime();
  const mine = <T extends { store_id?: string }>(list: T[]) => list.filter((x) => x.store_id === store.id);
  const performance = staffPerformance({ id: p.id, name: p.full_name, role }, from, Date.now() + 1, { orders: mine(orders), shifts: mine(shifts), grns: mine(goodsReceipts), purchases: mine(purchases) });
  const trend = progress({ id: p.id, name: p.full_name, role }, { orders: mine(orders), shifts: mine(shifts), grns: mine(goodsReceipts), purchases: mine(purchases) }, p.created_at);
  const short = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 1 }));
  const a = accountability(p.id, from, Date.now() + 1, mine(orders), mine(shifts));
  const debt = staffDebtBalances(mine(shifts), mine(staffDebtPayments), mine(orders)).get(p.id)?.balance ?? 0;
  const thisMonth = new Date().toISOString().slice(0, 7);
  const credit = mine(orders).filter((o) => o.staff_debtor_id === p.id && new Date(o.created_at).toISOString().slice(0, 7) === thisMonth).reduce((n, o) => n + o.total_amount, 0);
  const tzs = (n: number) => `TZS ${Math.round(n).toLocaleString("en-US")}`;
  const rate = (n: number | null) => (n === null ? "" : ` · ${n.toFixed(1)}% of sales`);
  const checks: [string, string][] = [
    ["Shifts closed", String(a.closedShifts)],
    ["Cash short", `${a.shortCount} times · ${tzs(a.shortValue)}`],
    ["Cash over", `${a.overCount} times · ${tzs(a.overValue)}`],
    ["Voided items", `${a.voidCount} · ${tzs(a.voidValue)}${rate(a.voidRate)}`],
    ["Returns handled", `${a.returnCount} · ${tzs(a.returnValue)}${rate(a.returnRate)}`],
    ["Owes now (all time)", tzs(Math.max(0, debt))],
    ["Staff credit this month", `${tzs(credit)} of ${tzs(STAFF_CREDIT_LIMIT)}`],
  ];
  const facts: [string, string][] = [
    ["Section", p.section || "—"], ["Usual shift", p.shift_pattern || "—"], ["Emergency contact", p.emergency_contact || "—"],
    ["Role", role.replace("_", " ")], ["Branch", store.name], ["Phone", p.phone],
    ["Started", p.hired_at ?? (p.created_at ? new Date(p.created_at).toLocaleDateString() : "—")],
    ["Last sign-in", p.last_login ? new Date(p.last_login).toLocaleString() : "—"], ["Status", p.disabled ? "Suspended" : "Active"],
  ];
  return (
    <div role="dialog" aria-modal="true" aria-label={p.full_name} className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-surface border rounded-2xl p-5 w-full max-w-sm max-h-[85dvh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-4">
          {p.photo_url ? <img src={p.photo_url} alt={p.full_name} className="w-24 h-24 rounded-2xl object-cover" />
            : <div aria-hidden className="w-24 h-24 rounded-2xl bg-muted grid place-items-center text-3xl font-bold">{p.full_name.slice(0, 1).toUpperCase()}</div>}
          <div className="min-w-0">
            <h2 className="font-bold text-lg break-words">{p.full_name}</h2>
            <p className="font-mono text-sm">{p.staff_code ?? "No staff code yet"}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium capitalize break-words">{v}</dd></div>)}</dl>
        <section className="border-t pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Performance</h3>
            <select aria-label="Period" className="h-9 border rounded-md bg-background px-2 text-sm" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="week">Last 7 days</option><option value="month">This month</option><option value="quarter">Last 90 days</option></select>
          </div>
          <dl className="grid grid-cols-2 gap-2">{performance.map(([k, v]) => <div key={k} className="rounded-xl border p-2"><dd className="text-lg font-bold tabular-nums">{v}</dd><dt className="text-xs text-muted-foreground">{k}</dt></div>)}</dl>
        </section>
        <section className="border-t pt-3 space-y-2">
          <h3 className="font-semibold">Progress</h3>
          <p className="text-xs text-muted-foreground">This month so far against the same days of the last 3 months.</p>
          <table className="w-full text-xs">
            <thead className="text-muted-foreground"><tr><th className="text-left font-normal">Measure</th><th className="text-right font-normal">Now</th><th className="text-right font-normal">Before</th><th className="text-right font-normal">Change</th></tr></thead>
            <tbody>{trend.map((t) => <tr key={t.label} className="border-t"><td className="py-1">{t.label}</td><td className="text-right tabular-nums font-semibold">{short(t.value)}</td><td className="text-right tabular-nums">{short(t.average)}</td>
              <td className="text-right tabular-nums whitespace-nowrap">{t.change === null ? "—" : `${t.change >= 0 ? "▲" : "▼"} ${Math.abs(t.change).toFixed(0)}%`}</td></tr>)}</tbody>
          </table>
        </section>
        <section className="border-t pt-3 space-y-2">
          <h3 className="font-semibold">Accountability</h3>
          <p className="text-xs text-muted-foreground">Cash, voids and returns follow the period chosen under Performance.</p>
          <dl className="text-sm">{checks.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-t py-1"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd></div>)}</dl>
        </section>
        <StaffRecords key={p.id} person={p} role={role} />
        {can("team.view") && <label className="block text-sm">Photo<input type="file" accept="image/*" className="block mt-1" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} /></label>}
        {can("team.view") && !p.staff_code && <Button variant="outline" className="w-full" onClick={() => save({ staff_code: nextStaffCode(store.name, role, profiles.map((x) => x.staff_code)) })}>Give staff code</Button>}
        {can("team.view") && p.staff_code && <Button variant="outline" className="w-full" onClick={() => void printBadge({ name: p.full_name, code: p.staff_code!, shop: store.name, role: role.replace("_", " "), photo: p.photo_url, logo: store.receipt_logo, color: store.badge_color })}>Print badge</Button>}
        {msg && <p role="status" className="text-sm">{msg}</p>}
        <Button className="w-full" onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}
