import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatTZS } from "@/lib/store";
import type { ChartPoint } from "@/lib/ops-dashboard";

/** 1.2M, 450k, 980: short enough for a chart axis on a phone. */
function compact(n: number) {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (a >= 1e3) return `${s}${Math.round(a / 1e3)}k`;
  return `${n}`;
}

type TipRow = { dataKey?: string | number; name?: string; value?: number; color?: string };
function Tip({ active, payload, label }: { active?: boolean; payload?: TipRow[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-surface px-3 py-2 text-xs shadow-md">
      <div className="mb-1 text-[11px] text-[var(--ink2)]">{label}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
          <span className="font-mono font-semibold">{formatTZS(p.value ?? 0)}</span>
          <span className="text-[var(--ink2)]">{p.name}</span>
        </div>
      ))}
    </div>
  );
}

/** Sales (and, for people allowed to see it, gross profit) over the hours of a day or the days of a period. Loaded only when the dashboard opens. */
export default function SalesChart({ points, salesLabel, profitLabel }: { points: ChartPoint[]; salesLabel: string; profitLabel?: string }) {
  const withProfit = !!profitLabel && points.some((p) => p.profit !== undefined);
  return (
    <div className="h-56 w-full" role="img" aria-label={salesLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--axis)" }} tick={{ fontSize: 11, fill: "var(--ink2)" }} interval="preserveStartEnd" minTickGap={14} />
          <YAxis width={44} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--ink2)" }} tickFormatter={compact} />
          <Tooltip content={<Tip />} cursor={{ fill: "var(--grid)", opacity: 0.5 }} />
          <Bar dataKey="sales" name={salesLabel} fill="var(--v1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          {withProfit && <Bar dataKey="profit" name={profitLabel} fill="var(--v2)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
