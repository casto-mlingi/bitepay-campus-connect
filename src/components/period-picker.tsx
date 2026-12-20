import { Download } from "lucide-react";
import { PERIODS, type PeriodKey } from "@/lib/finance-metrics";

/** Period presets in one scrolling row, plus an optional CSV button. Shared by the Dashboard and the Income Statement. */
export function PeriodPicker({ value, onChange, onExport }: { value: PeriodKey; onChange: (k: PeriodKey) => void; onExport?: () => void }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.key} type="button" aria-pressed={value === p.key} onClick={() => onChange(p.key)}
            className={`h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold ${value === p.key ? "border-primary bg-primary text-primary-foreground" : "bg-surface hover:bg-muted"}`}>
            {p.label}
          </button>
        ))}
      </div>
      {onExport && (
        <button type="button" onClick={onExport} className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border bg-surface px-3 text-xs font-semibold hover:bg-muted">
          <Download className="h-3.5 w-3.5" /> Download CSV
        </button>
      )}
    </div>
  );
}

/** Saves text as a CSV file the owner can open in Excel (UTF-8 with a BOM so Swahili and accents survive). */
export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
