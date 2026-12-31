import { useMemo, useState } from "react";
import { Eraser } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { previewClear, type ClearScope } from "@/lib/loss-clear";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useT } from "@/lib/i18n";

const todayIso = () => new Date().toLocaleDateString("en-CA");
const endOfDay = (iso: string) => new Date(`${iso}T23:59:59.999`).getTime();
const when = (at: number) => new Date(at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Owner only. After stock was corrected in bulk, the money value of those corrections lands in Losses and profit
 * (stock found again even counts as a gain). This clears it: the stock stays exactly as counted, nothing is deleted,
 * and the owner can take a clear back.
 */
export function LossClearButton() {
  const { t } = useT();
  const { currentUser, currentStoreId, purchases, lossClears, clearLosses, undoLossClear } = useStore();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<ClearScope>("stocktake");
  const [upTo, setUpTo] = useState(todayIso);
  const [note, setNote] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const preview = useMemo(() => (open && currentStoreId ? previewClear(purchases, lossClears, { storeId: currentStoreId, scope, to: endOfDay(upTo) }) : null), [open, currentStoreId, purchases, lossClears, scope, upTo]);
  if (currentUser?.role !== "staff" || currentUser.staff_role !== "owner") return null;

  const close = () => { setOpen(false); setPin(""); setNote(""); setMsg(null); setAsking(null); };
  const submit = () => {
    if (!preview?.count) return;
    const res = clearLosses({ scope, to: endOfDay(upTo), note }, pin);
    setPin("");
    if (!res.ok) { setMsg({ ok: false, text: t(res.reason) }); return; }
    setNote("");
    setMsg({ ok: true, text: `${t("Cleared")} ${res.value.count} ${t("entries")}. ${t("Your stock was not changed.")}` });
  };
  const undo = (id: string) => {
    const res = undoLossClear(id);
    setAsking(null);
    setMsg(res.ok ? { ok: true, text: t("Taken back: these entries count again.") } : { ok: false, text: t(res.reason) });
  };
  const gain = (preview?.net ?? 0) < 0;
  const scopes: [ClearScope, string][] = [["stocktake", t("Stock-count corrections only (recommended)")], ["all", t("Every stock shortage and wastage entry")]];

  return (
    <>
      <Button type="button" size="sm" variant="outline" className="h-8 px-2" onClick={() => setOpen(true)}><Eraser className="mr-1 h-3.5 w-3.5" />{t("Clean up")}</Button>
      {open && (
        <Modal title={t("Clear stock adjustment losses")} icon={<Eraser className="h-5 w-5" />} onClose={close} size="lg" dismissOnBackdrop={false}>
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">{t("Your stock stays exactly as it is. Only the money value of these entries is taken out of Losses, profit and the books, so you can start afresh. You can take it back later.")}</p>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-semibold">{t("What to clear")}</legend>
              {scopes.map(([key, label]) => (
                <label key={key} className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${scope === key ? "border-primary bg-primary/5" : ""}`}>
                  <input type="radio" name="loss-scope" className="mt-0.5" checked={scope === key} onChange={() => { setScope(key); setMsg(null); }} />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>

            <label className="block space-y-1">
              <span className="text-sm font-semibold">{t("Up to and including")}</span>
              <Input type="date" max={todayIso()} value={upTo} className="h-11" onChange={(e) => { if (e.target.value) { setUpTo(e.target.value); setMsg(null); } }} />
            </label>

            <section className="rounded-xl border p-3" aria-label={t("What will be cleared")}>
              {!preview || preview.count === 0 ? <p className="text-muted-foreground">{t("Nothing to clear for this choice.")}</p> : (
                <>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                    <dt className="text-muted-foreground">{t("Entries")}</dt><dd className="text-right font-semibold">{preview.count}</dd>
                    <dt className="text-muted-foreground">{t("Stock found again")}</dt><dd className="text-right font-semibold">{formatTZS(preview.found)}</dd>
                    <dt className="text-muted-foreground">{t("Stock lost")}</dt><dd className="text-right font-semibold">{formatTZS(preview.lost)}</dd>
                    <dt className="text-muted-foreground">{t("Change in profit")}</dt><dd className={`text-right font-bold ${gain ? "text-destructive" : ""}`}>{formatTZS(preview.net)}</dd>
                  </dl>
                  <p className="mt-2 text-xs text-muted-foreground">{gain ? t("These entries added to your profit as stock found again. Clearing them takes that out.") : t("These entries were counted as losses. Clearing them takes them out.")}</p>
                </>
              )}
            </section>

            <label className="block space-y-1">
              <span className="text-sm font-semibold">{t("Note (optional)")}</span>
              <Input value={note} maxLength={120} className="h-11" placeholder={t("Why, for example: opening stock corrected")} onChange={(e) => setNote(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold">{t("Your PIN (owner)")}</span>
              <Input type="password" inputMode="numeric" autoComplete="off" maxLength={6} className="h-11 max-w-40 text-center tracking-widest" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            </label>

            {msg && <p role="status" className={`font-semibold ${msg.ok ? "" : "text-destructive"}`}>{msg.text}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close}>{t("Close")}</Button>
              <Button onClick={submit} disabled={!preview?.count || !/^\d{4,6}$/.test(pin)}>{t("Clear and start afresh")}</Button>
            </div>

            {lossClears.length > 0 && (
              <section aria-label={t("Earlier clears")}>
                <h3 className="mb-1.5 text-sm font-semibold">{t("Earlier clears")}</h3>
                <ul className="divide-y rounded-xl border">
                  {lossClears.map((c) => (
                    <li key={c.id} className="space-y-1 p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">{c.count} {t("entries")} · {formatTZS(c.net)}</span>
                        <span className="whitespace-nowrap text-xs text-muted-foreground">{when(c.created_at)}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">{c.by_name} · {c.scope === "all" ? t("Every stock shortage and wastage entry") : t("Stock-count corrections only (recommended)").replace(/ \(.*\)$/, "")}{c.note ? ` · ${c.note}` : ""}</div>
                      {c.undone_at ? <p className="text-xs font-semibold">{t("Taken back")} · {when(c.undone_at)}</p> : asking === c.id ? (
                        <span className="flex items-center gap-2">
                          <Button size="sm" variant="destructive" className="h-9" onClick={() => undo(c.id)}>{t("Yes, take it back")}</Button>
                          <Button size="sm" variant="outline" className="h-9" onClick={() => setAsking(null)}>{t("No")}</Button>
                        </span>
                      ) : <Button size="sm" variant="outline" className="h-9" onClick={() => setAsking(c.id)}>{t("Take this clear back")}</Button>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
