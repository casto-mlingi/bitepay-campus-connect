import { useMemo, useState } from "react";
import { useStore, formatTZS } from "@/lib/store";
import { PeriodPicker, downloadCsv } from "@/components/period-picker";
import { presetPeriod, type PeriodKey } from "@/lib/finance-metrics";
import { returnsReport, type ReportRow } from "@/lib/return-cases";
import { ReturnStatusChip, useStatusInfo } from "@/components/return-status";
import { Paged } from "@/components/paged";
import { useT } from "@/lib/i18n";

const money = (n: number) => formatTZS(Math.round(n));
/** A supplier can pay back more than the goods cost: that line shows as a gain, not a negative loss. */
const lossText = (n: number, t: (s: string) => string) => (n < 0 ? `${t("Gain")} ${money(-n)}` : money(n));
const unitsText = (n: number, t: (s: string) => string) => `${n} ${n === 1 ? t("unit") : t("units")}`;
const csvCell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

function Tile({ title, value, sub, tone }: { title: string; value: string; sub?: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border p-3">
      <div className="text-xs text-muted-foreground">{title}</div>
      <div className={`text-xl font-extrabold ${tone === "bad" ? "text-destructive" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

/** Returned goods and what they cost the business: for the owner and managers. Every loss is listed with who decided it. */
export function ReturnsLossesReport() {
  const { t } = useT();
  const { store, orders, returnRecords } = useStore();
  const [key, setKey] = useState<PeriodKey>("month");
  const period = useMemo(() => presetPeriod(key), [key]);
  const r = useMemo(() => returnsReport(orders, returnRecords, period.from, period.to + 1), [orders, returnRecords, period]);
  const info = useStatusInfo();
  const losses = r.rows.filter((x) => x.loss !== 0 || x.status === "waiting" || x.status === "claim-open").sort((a, b) => b.case.date - a.case.date);

  const exportCsv = () => {
    const head = ["Date", "Receipt", "Product", "Qty", "Reason", "Cost per unit", "Refunded", "Where it stands", "Loss at cost", "Supplier paid back", "Decided by", "Note"];
    const lines = r.rows.map((x) => [
      new Date(x.case.date).toLocaleDateString("en-GB"), x.case.receipt_no, x.case.name, x.case.qty, x.case.reason, x.case.unit_cost, x.refund,
      info(x).label, x.loss, x.recovered, x.decision?.by_name ?? "", x.decision?.note ?? "",
    ]);
    downloadCsv(`returns-and-losses-${key}-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...lines].map((l) => l.map(csvCell).join(",")).join("\r\n"));
  };

  return (
    <section className="space-y-4" aria-label={t("Returns & losses")}>
      <div>
        <h2 className="text-xl font-bold">{t("Returns & losses")}</h2>
        <p className="text-sm text-muted-foreground">{store?.name} · {period.label}. {t("Goods customers brought back, and what the business lost on them, at cost.")}</p>
      </div>
      <PeriodPicker value={key} onChange={setKey} onExport={exportCsv} />

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Tile title={t("Lost stock value")} value={money(r.netLoss)} sub={t("Written off + sent to suppliers − paid back")} tone={r.netLoss > 0 ? "bad" : undefined} />
        <Tile title={t("Written off")} value={money(r.writtenOff.value)} sub={unitsText(r.writtenOff.qty, t)} />
        <Tile title={t("Sent to suppliers")} value={money(r.supplier.sent)} sub={`${money(r.supplier.credited)} ${t("paid back")} · ${money(r.supplier.awaiting)} ${t("waiting")}`} />
        <Tile title={t("Waiting for GRN check")} value={String(r.waiting.lines)} sub={`${money(r.waiting.value)} ${t("at cost, not lost yet")}`} />
        <Tile title={t("Refunded for returns")} value={money(r.shelf.refund + r.held.refund)} sub={`${r.shelf.lines + r.held.lines} ${t("lines")}`} />
        <Tile title={t("Back on the shelf")} value={unitsText(r.shelf.qty + r.restocked.qty, t)} sub={`${t("Normal returns")} ${r.shelf.qty} · ${t("after inspection")} ${r.restocked.qty}`} />
        <Tile title={t("Held for inspection")} value={`${r.held.lines} ${t("lines")}`} sub={`${unitsText(r.held.qty, t)} · ${money(r.held.refund)} ${t("refunded")}`} />
        <Tile title={t("Suppliers refused")} value={money(r.supplier.refused)} sub={t("A real loss")} tone={r.supplier.refused > 0 ? "bad" : undefined} />
      </div>

      <div>
        <h3 className="font-semibold mb-2">{t("Every loss and open case")}</h3>
        {losses.length === 0 ? <p className="text-sm text-muted-foreground">{t("No losses or open cases in this period.")}</p> : (
          <Paged items={losses} size={10}>{(shown: ReportRow[]) => (
            <ul className="divide-y rounded-xl border">
              {shown.map((x) => (
                <li key={x.case.id} className="p-3 text-sm space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold">{x.case.qty} × {x.case.name}</div>
                      <div className="text-xs text-muted-foreground">{t(x.case.reason)} · {x.case.receipt_no} · {new Date(x.case.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}{x.case.by_name ? ` · ${t("returned to")} ${x.case.by_name}` : ""}</div>
                    </div>
                    <div className="text-right whitespace-nowrap">
                      <div className={`font-bold ${x.loss > 0 ? "text-destructive" : ""}`}>{x.decision ? lossText(x.loss, t) : "—"}</div>
                      {x.recovered > 0 && <div className="text-xs text-muted-foreground">{money(x.recovered)} {t("paid back")}</div>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ReturnStatusChip row={x} />
                    {x.decision && <span className="text-xs text-muted-foreground">{t("Checked by")} {x.decision.by_name}{x.decision.note ? ` · ${x.decision.note}` : ""}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}</Paged>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="font-semibold mb-2">{t("By reason")}</h3>
          {r.byReason.length === 0 ? <p className="text-sm text-muted-foreground">{t("Nothing held for inspection in this period.")}</p> : (
            <ul className="divide-y rounded-xl border">{r.byReason.map((x) => (
              <li key={x.reason} className="flex justify-between gap-2 p-2.5 text-sm"><span>{t(x.reason)} <span className="text-xs text-muted-foreground">· {unitsText(x.qty, t)}</span></span><span className={x.loss > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>{lossText(x.loss, t)}</span></li>
            ))}</ul>
          )}
        </div>
        <div>
          <h3 className="font-semibold mb-2">{t("By product")}</h3>
          {r.byProduct.length === 0 ? <p className="text-sm text-muted-foreground">{t("Nothing held for inspection in this period.")}</p> : (
            <ul className="divide-y rounded-xl border">{r.byProduct.slice(0, 8).map((x) => (
              <li key={x.product_id} className="flex justify-between gap-2 p-2.5 text-sm"><span>{x.name} <span className="text-xs text-muted-foreground">· {unitsText(x.qty, t)}</span></span><span className={x.loss > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>{lossText(x.loss, t)}</span></li>
            ))}</ul>
          )}
        </div>
      </div>
    </section>
  );
}
