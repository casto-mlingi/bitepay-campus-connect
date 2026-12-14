import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { storeFeatures } from "@/lib/store-modules";
import { useEffect, useMemo, useState } from "react";
import { ChefHat, Trash2, Lock, ClipboardList } from "lucide-react";
import { useStore } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PotCloseDialog } from "@/components/pot-close-dialog";
import { KitchenDisposalSummary } from "@/components/kitchen-disposal-summary";
import { pendingCarryOvers, isNextKitchenDay } from "@/lib/pot-closure";
import { potRemaining } from "@/lib/cooked-availability";
import { useT } from "@/lib/i18n";
import { PotRecipeCook } from "@/components/pot-recipe-cook";

export const Route = createFileRoute("/kitchen")({
  component: KitchenPage,
  head: () => ({ meta: [
    { title: "Kitchen Production — BitePay Staff" },
    { name: "description", content: "Log cooked pots in seconds, watch portions left live and record leftovers at closing." },
    { property: "og:title", content: "Kitchen Production — BitePay Staff" },
    { property: "og:description", content: "Log cooked pots in seconds, watch portions left live and record leftovers at closing." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

type Unit = "kg" | "liters" | "pcs";

function KitchenPage() {
  const { currentUser, sessionReady, can, cookedCommodityBatches, cookedCommodityUsages, orders,
    store, cookedPotRecipes, releaseCookedCarryOver, logCookedCommodityWaste } = useStore();
  const { t } = useT();
  const navigate = useNavigate();
  const [closeId, setCloseId] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState("");
  const [waste, setWaste] = useState<{ id: string; qty: string; reason: string } | null>(null);

  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [sessionReady, currentUser, navigate]);

  const pots = useMemo(() => {
    const groups = new Map<string, { name: string; unit: Unit; made: number; left: number; ids: string[]; oldest: string }>();
    for (const b of cookedCommodityBatches.filter((x) => x.active && !cookedCommodityUsages.some((u) => u.batch_id === x.id && u.closes_batch)).sort((a, c) => a.created_at - c.created_at)) {
      const key = `${b.name.toLowerCase()}|${b.unit}`;
      const g = groups.get(key) ?? { name: b.name, unit: b.unit, made: 0, left: 0, ids: [], oldest: b.id };
      g.made += b.initial_quantity; g.left += potRemaining(b, cookedCommodityUsages); g.ids.push(b.id);
      groups.set(key, g);
    }
    return [...groups.values()];
  }, [cookedCommodityBatches, cookedCommodityUsages]);

  const carryOvers = pendingCarryOvers(cookedCommodityUsages);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const queue = orders.filter((o) => o.status === "new" || o.status === "in-progress").length;
  if (!currentUser || currentUser.role !== "staff") return null;
  if (!storeFeatures(store).kitchen) return <StaffShell active="kitchen"><p className="text-sm text-muted-foreground">{t("The kitchen is switched off for this store. The owner can turn it on in Settings → Modules.")}</p></StaffShell>;
  if (!can("kitchen.produce")) return <StaffShell active="kitchen"><p className="text-sm text-muted-foreground">{t("Only kitchen staff, a supervisor or owner can open this page.")}</p></StaffShell>;

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 3500); };
  return (
    <StaffShell active="kitchen">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2"><ChefHat className="w-6 h-6 text-primary" /><h1 className="text-xl font-bold">{t("Kitchen production")}</h1></div>
        <Link to="/staff" className="inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm font-semibold"><ClipboardList className="w-4 h-4" />{t("Live orders")} <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">{queue}</span></Link>
      </div>
      {msg && <div role="status" className="mb-3 rounded-lg bg-muted px-3 py-2 text-sm">{msg}</div>}
      {!cookedPotRecipes.some((r) => !r.archived_at) && <div role="status" className="mb-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{t("No approved recipes yet. Ask the manager to add pot recipes in Inventory.")}</div>}
      <PotRecipeCook />

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
        {pots.length === 0 && <p className="text-sm text-muted-foreground">{t("No pots cooked yet. Tap a recipe above to cook.")}</p>}
        {pots.map((g) => {
          const pct = g.made ? g.left / g.made : 0;
          const tone = g.left <= 0 ? "border-destructive bg-destructive/5" : pct < 0.2 ? "border-amber-500 bg-amber-500/5" : "border-border bg-card";
          return (
            <div key={g.name + g.unit} className={`rounded-xl border-2 p-4 ${tone}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-lg">{g.name}</div>
                {g.left <= 0 ? <span className="text-xs font-bold text-destructive">{t("Sold out")}</span> : pct < 0.2 ? <span className="text-xs font-bold text-amber-600">{t("Running low")}</span> : null}
              </div>
              <div className="text-3xl font-black tabular-nums my-1">{+g.left.toFixed(2)} <span className="text-sm font-medium text-muted-foreground">/ {+g.made.toFixed(2)} {g.unit}</span></div>
              <div className="h-2 rounded-full bg-muted overflow-hidden mb-3"><div className="h-full bg-primary" style={{ width: `${Math.round(pct * 100)}%` }} /></div>
              <div className="mt-2 flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setWaste({ id: g.ids[0], qty: "", reason: "Leftover" })}><Trash2 className="w-4 h-4" />{t("Leftover / waste")}</Button>
                <div className="grid gap-1 min-w-0">{g.ids.map((id, index) => <div key={id}>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCloseId(id)}><Lock className="w-4 h-4" />{t("Close / Waste")}{g.ids.length > 1 ? ` #${index + 1}` : ""}</Button>
                  {cookedCommodityBatches.find((b) => b.id === id)?.carried_from && <span className="block text-xs text-primary">{t("Carried-over portions")}</span>}
                </div>)}</div>
              </div>
              {waste && g.ids.includes(waste.id) && (
                <form className="mt-2 grid gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  let qty = Number(waste.qty);
                  // Spread across this item's open pots, oldest first.
                  for (const id of g.ids) {
                    if (qty <= 0) break;
                    const b = cookedCommodityBatches.find((x) => x.id === id);
                    const left = b ? potRemaining(b, cookedCommodityUsages) : 0;
                    const take = Math.min(left, qty);
                    if (take > 0) { const r = logCookedCommodityWaste(id, take, waste.reason); if (!r.ok) { flash(r.reason); return; } qty -= take; }
                  }
                  flash(t("Recorded")); setWaste(null);
                }}>
                  <Input required type="number" min={0.01} step="any" max={g.left} inputMode="decimal" placeholder={`${t("Quantity")} (${g.unit})`} value={waste.qty} onChange={(e) => setWaste({ ...waste, qty: e.target.value })} />
                  <select aria-label={t("Reason")} className="h-10 rounded-lg border bg-background px-3 text-sm" value={waste.reason} onChange={(e) => setWaste({ ...waste, reason: e.target.value })}>
                    {["Leftover", "Spoiled", "Burnt", "Dropped", "Staff meal"].map((r) => <option key={r} value={r}>{t(r)}</option>)}
                  </select>
                  <div className="flex gap-2"><Button type="submit" size="sm">{t("Save")}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setWaste(null)}>{t("Cancel")}</Button></div>
                </form>
              )}
            </div>
          );
        })}
      </section>

      {closeId && <PotCloseDialog batchId={closeId} onClose={() => setCloseId(null)} />}
      <KitchenDisposalSummary from={today.getTime()} />
      {carryOvers.length > 0 && <section className="mb-5 border-t pt-4">
        <h2 className="font-bold mb-2">{t("Stored for next day")}</h2>
        <div className="grid sm:grid-cols-2 gap-3">{carryOvers.map((u) => {
          const b = cookedCommodityBatches.find((p) => p.id === u.batch_id);
          if (!b) return null;
          const later = isNextKitchenDay(u.created_at);
          return <div key={u.id} className="border rounded-lg p-3 space-y-2">
            <p className="font-semibold">{b.name} · {u.quantity} {b.unit}</p>
            <p className="text-xs text-muted-foreground">{new Date(u.created_at).toLocaleString()} · {u.by_name} · {t(u.reason ?? "")}</p>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checked[u.id] ?? false} onChange={(e) => setChecked({ ...checked, [u.id]: e.target.checked })} />{t("Food was stored safely and checked before serving")}</label>
            {!later && <p className="text-xs text-muted-foreground">{t("Available to return next day")}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={!later || !checked[u.id] || !store?.allow_safe_carry_over} onClick={() => { const r = releaseCookedCarryOver(u.id, "sell", checked[u.id]); flash(r.ok ? t("Returned to sale") : t(r.reason)); }}>{t("Return to sale")}</Button>
              <Button type="button" variant="outline" onClick={() => { if (!confirm(t("Discard stored portions?"))) return; const r = releaseCookedCarryOver(u.id, "waste"); flash(r.ok ? t("Recorded") : t(r.reason)); }}>{t("Discard")}</Button>
            </div>
          </div>;
        })}</div>
      </section>}
      <section className="mb-5 border-t pt-3"><h2 className="font-bold mb-2">{t("Closure history")}</h2>
        <ul className="space-y-1 text-sm">{cookedCommodityUsages.filter((u) => u.kind && u.kind !== "sale").slice(0, 20).map((u) => <li key={u.id} className="border-b py-2 break-words">{cookedCommodityBatches.find((b) => b.id === u.batch_id)?.name} · {u.kind === "carry_over_release" ? u.carried_quantity : u.quantity} · {t(u.kind === "waste" ? "Wastage" : u.kind === "carry_over" ? "Safe Carry-Over" : "Carry-over handled")} · {t(u.reason ?? "")} · {u.by_name} {u.by_role ? `(${t(u.by_role)})` : ""} · {new Date(u.created_at).toLocaleString()}</li>)}</ul>
      </section>
    </StaffShell>
  );
}
