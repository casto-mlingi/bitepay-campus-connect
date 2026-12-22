import { useState } from "react";
import { Input } from "@/components/ui/input";

/** Type a markup or a margin and get the selling price; the other figure follows. */
export function PriceCalc({ cost, price, onPrice }: { cost: number; price: number; onPrice: (p: number) => void }) {
  const [edit, setEdit] = useState<{ kind: "markup" | "margin"; text: string } | null>(null);
  const field = (kind: "markup" | "margin", label: string) => {
    const base = kind === "markup" ? cost : price;
    const shown = edit?.kind === kind ? edit.text : cost > 0 && price > 0 ? (((price - cost) / base) * 100).toFixed(1) : "";
    return (
      <label className="inline-flex items-center gap-1 text-sm">{label} %
        <Input inputMode="decimal" className="h-9 w-20 font-mono" disabled={!(cost > 0)} value={shown} onBlur={() => setEdit(null)} onChange={(e) => {
          const text = e.target.value.replace(/[^\d.]/g, "");
          setEdit({ kind, text });
          const r = Number(text) / 100;
          if (text && Number.isFinite(r) && (kind === "markup" || r < 1)) onPrice(Math.round(kind === "markup" ? cost * (1 + r) : cost / (1 - r)));
        }} />
      </label>
    );
  };
  return <>{field("markup", "Markup")}{field("margin", "Margin")}</>;
}
