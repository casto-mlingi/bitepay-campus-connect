/**
 * Sales rung without a connection that are still waiting to be recorded. The cashier sees each one with the reason
 * the last try failed, and can send them again, say "it is already recorded", or set one aside when it cannot be sent,
 * so a single stuck sale can never keep the shift open.
 */
import { useState } from "react";
import { CloudUpload, AlertTriangle } from "lucide-react";
import { useStore, formatTZS, type PendingSale } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { queuedAmount } from "@/lib/queued-sales";

const when = (t: number) => new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function goodsText(p: PendingSale) {
  const parts = p.items.slice(0, 3).map((i) => `${i.qty} × ${i.name}`);
  return parts.join(", ") + (p.items.length > 3 ? ` +${p.items.length - 3}` : "");
}

export function WaitingSales({ onToast }: { onToast?: (m: string) => void }) {
  const { t } = useT();
  const { pendingSales, isOnline, syncOutbox, setAsideSale, markSaleRecorded, sendQueuedAnyway, orders } = useStore();
  const [asideFor, setAsideFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const rows = [...pendingSales].sort((a, b) => a.queued_at - b.queued_at);
  if (rows.length === 0) return null;
  const say = (m: string) => { setNote(m); onToast?.(m); };

  const send = () => {
    const r = syncOutbox();
    say(r.failed ? `${r.synced} ${t("sent")}, ${r.failed} ${t("could not be sent")}. ${t("See the reason under each sale.")}` : `${r.synced} ${t("sent")}`);
  };
  const confirmAside = (id: string) => {
    const r = setAsideSale(id, reason);
    if (!r.ok) { setNote(t(r.reason ?? "Not allowed")); return; }
    setAsideFor(null); setReason(""); say(t("Set aside. The manager will see it on the shift report."));
  };

  return (
    <section aria-label={t("Waiting sales")} className="rounded-2xl border border-warning/40 bg-warning/10 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold text-sm flex items-center gap-2"><CloudUpload className="w-4 h-4" /> {t("Waiting sales")} ({rows.length}) · {formatTZS(rows.reduce((n, p) => n + queuedAmount(p), 0))}</h3>
        {isOnline && <Button type="button" size="sm" onClick={send}>{t("Send waiting sales")}</Button>}
      </div>
      {!isOnline && <p className="mt-2 text-xs text-muted-foreground">{t("You are offline. These will be sent when the internet comes back.")}</p>}
      {note && <p role="status" className="mt-2 text-xs font-medium">{note}</p>}
      <ul className="mt-3 space-y-2">
        {rows.map((p) => {
          const match = p.match_order_id ? orders.find((o) => o.id === p.match_order_id) : undefined;
          return (
            <li key={p.id} className="rounded-xl bg-surface border p-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold">{formatTZS(queuedAmount(p))} <span className="font-normal text-xs text-muted-foreground">· {when(p.queued_at)}{p.cashier_name ? ` · ${p.cashier_name}` : ""}</span></div>
                  <div className="text-xs text-muted-foreground truncate">{goodsText(p)}</div>
                </div>
              </div>
              {p.error && (
                <p className="mt-2 text-xs text-destructive flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /><span>{t("Why it was not sent")}: {t(p.error)}{match ? ` (${t("receipt")} ${match.receipt_no})` : ""}</span></p>
              )}
              {p.error && match && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => { const r = markSaleRecorded(p.id); if (r.ok) say(t("Marked as already recorded.")); else setNote(t(r.reason ?? "Not allowed")); }}>{t("Already recorded")}</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => { sendQueuedAnyway(p.id); say(t("It will be sent as a new sale. Press Send.")); }}>{t("It is a different sale")}</Button>
                </div>
              )}
              {p.error && !match && asideFor !== p.id && (
                <div className="mt-2"><Button type="button" size="sm" variant="outline" onClick={() => { setAsideFor(p.id); setReason(t(p.error ?? "")); setNote(""); }}>{t("It cannot be sent: set it aside")}</Button></div>
              )}
              {asideFor === p.id && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-muted-foreground">{t("The sale is kept and shown on the shift report as set aside, so the manager can check it. It will not be in the totals.")}</p>
                  <Input aria-label={t("Reason")} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className="h-10" />
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="destructive" onClick={() => confirmAside(p.id)}>{t("Confirm set aside")}</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setAsideFor(null); setNote(""); }}>{t("Cancel")}</Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
