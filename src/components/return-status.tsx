import { useT } from "@/lib/i18n";
import { formatTZS } from "@/lib/store";
import type { CaseStatus, ReturnDecision, ReturnSettlement } from "@/lib/return-cases";

type Row = { status: CaseStatus | "shelf"; decision?: ReturnDecision; settlement?: ReturnSettlement };

const TONE = {
  good: "bg-success/10 text-success border-success/40",
  warn: "bg-amber-50 text-amber-900 border-amber-300",
  bad: "bg-destructive/10 text-destructive border-destructive/40",
  info: "bg-muted text-foreground border-border",
} as const;

/** Where a returned line stands, in words a shop assistant understands. */
export function useStatusInfo() {
  const { t } = useT();
  return (r: Row): { label: string; tone: keyof typeof TONE } => {
    const d = r.decision, s = r.settlement;
    switch (r.status) {
      case "shelf": return { label: t("Back on the shelf"), tone: "good" };
      case "waiting": return { label: t("Waiting for GRN check"), tone: "warn" };
      case "restocked": return { label: `${t("Back on the shelf")} · ${new Date(d?.restock_date ?? 0).toLocaleDateString("en-GB")}`, tone: "good" };
      case "claim-open": return { label: `${t("At supplier")} ${d?.supplier ?? ""} · ${t("waiting for credit")}`.replace("  ", " "), tone: "warn" };
      case "credited": return { label: `${t("Supplier credited")} ${formatTZS(s?.amount ?? 0)}`, tone: "good" };
      case "refused": return { label: `${d?.supplier ?? t("Supplier")} ${t("refused")} · ${t("recorded as lost")}`, tone: "bad" };
      case "lost": return { label: `${t("Recorded as lost")}${d?.loss_reason ? ` · ${d.loss_reason}` : ""}`, tone: "bad" };
      case "split":
      default: {
        const parts = [
          d && d.restock_qty > 0 ? `${t("Shelf")} ${d.restock_qty}` : "",
          d && d.supplier_qty > 0 ? `${t("Supplier")} ${d.supplier_qty}` : "",
          d && d.writeoff_qty > 0 ? `${t("Lost")} ${d.writeoff_qty}` : "",
        ].filter(Boolean);
        return { label: parts.join(" · "), tone: "info" };
      }
    }
  };
}

export function ReturnStatusChip({ row }: { row: Row }) {
  const info = useStatusInfo()(row);
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${TONE[info.tone]}`}>{info.label}</span>;
}
