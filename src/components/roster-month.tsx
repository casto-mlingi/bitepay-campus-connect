import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Printer } from "lucide-react";
import { useStore, type Profile, type ClockRow, type ExcuseRow } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { trueNow } from "@/lib/server-clock";
import { dateIn, type CellRow } from "@/lib/roster";
import { addMonths, monthlyReport, monthlyReportCsv, monthlyReportDocument } from "@/lib/roster-report";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { downloadCsv } from "@/components/period-picker";

const roleOf = (p: Profile, storeId: string) => p.memberships?.find((m) => m.store_id === storeId)?.staff_role ?? p.staff_role ?? "cashier";
const BAND = { good: "text-emerald-700", fair: "text-amber-700", low: "text-red-700", none: "text-muted-foreground" } as const;

/** Prints through a hidden frame, like a receipt: no new window for a pop-up blocker to stop. */
function printHtml(html: string): boolean {
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  const w = frame.contentWindow;
  if (!w) { frame.remove(); return false; }
  setTimeout(() => frame.remove(), 60_000);
  w.document.write(html); w.document.close(); w.focus();
  setTimeout(() => w.print(), 200);
  return true;
}

export function MonthlyReportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const { store, profiles, roster, rosterPolicy, shifts } = useStore();
  const tz = rosterPolicy.tz;
  const [month, setMonth] = useState(() => dateIn(trueNow(), tz).slice(0, 7));
  const thisMonth = dateIn(trueNow(), tz).slice(0, 7);
  const storeId = store?.id ?? "";
  const report = useMemo(() => {
    if (!open || !storeId) return null;
    const people = profiles.filter((p) => p.role === "staff").map((p) => ({ id: p.id, name: p.full_name, role: roleOf(p, storeId) }));
    const data = { cells: roster.filter((r): r is CellRow => r.kind === "cell"), excuses: roster.filter((r): r is ExcuseRow => r.kind === "excuse"), clocks: roster.filter((r): r is ClockRow => r.kind === "clock"), shifts };
    return monthlyReport(month, people, storeId, trueNow(), data, tz, rosterPolicy.grace_min);
  }, [open, storeId, profiles, roster, shifts, month, tz, rosterPolicy.grace_min]);
  if (!open || !report) return null;

  return (
    <Modal onClose={onClose} title={t("Monthly report")}>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" aria-label={t("Previous month")} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <Button size="icon" variant="outline" aria-label={t("Next month")} disabled={month >= thisMonth} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          <p className="font-semibold">{report.label}</p>
        </div>
        <p className="text-xs text-muted-foreground">{t("Minutes late are always recorded. Only minutes beyond the grace time count in the score. The score is a guide for you and never changes pay by itself.")}</p>
        {report.people.length === 0 ? <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{t("Nobody was planned this month.")}</p> : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full border-collapse text-xs sm:text-sm">
              <thead><tr className="text-xs text-muted-foreground"><th className="p-1.5 text-left font-normal sm:p-2">{t("Name")}</th><th className="p-1.5 text-right font-normal sm:p-2">{t("Shifts")}</th><th className="p-1.5 text-right font-normal sm:p-2">{t("Late")}</th><th className="p-1.5 text-right font-normal sm:p-2">{t("Minutes late")}</th><th className="p-1.5 text-right font-normal sm:p-2">{t("Absent")}</th><th className="p-1.5 text-right font-normal sm:p-2">{t("Score")}</th></tr></thead>
              <tbody>
                {report.people.map((x) => (
                  <tr key={x.staff_id} className="border-t">
                    <td className="max-w-[7rem] truncate p-1.5 font-medium sm:max-w-none sm:p-2">{x.name}</td>
                    <td className="p-1.5 text-right sm:p-2">{x.p.planned}</td>
                    <td className="p-1.5 text-right sm:p-2">{x.p.late}</td>
                    <td className="p-1.5 text-right sm:p-2">{x.p.lateMinutes}</td>
                    <td className="p-1.5 text-right sm:p-2">{x.p.absent}</td>
                    <td className={`p-1.5 text-right font-bold sm:p-2 ${BAND[x.p.band]}`}>{x.p.score ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button className="rounded-xl" disabled={report.people.length === 0} onClick={() => printHtml(monthlyReportDocument(report, store?.name ?? ""))}><Printer className="mr-2 h-4 w-4" /> {t("Print")}</Button>
          <Button variant="outline" className="rounded-xl" disabled={report.people.length === 0} onClick={() => downloadCsv(`punctuality-${report.month}.csv`, monthlyReportCsv(report))}><Download className="mr-2 h-4 w-4" /> CSV</Button>
        </div>
      </div>
    </Modal>
  );
}
