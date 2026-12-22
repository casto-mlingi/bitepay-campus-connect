import { useEffect, useState } from "react";
import { LIPA_PROVIDERS } from "@/lib/lipa-numbers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const PAY_CHANNELS = ["Cash", ...Object.values(LIPA_PROVIDERS), "Bank / card"];

/** Keyboard payment picker: number keys choose, Enter confirms cash, Esc closes. */
export function PayDialog({ total, onCash, onMobile, onClose }: { total: number; onCash: (received: number) => void; onMobile: (channel: string) => void; onClose: () => void }) {
  const [cash, setCash] = useState(false);
  const [received, setReceived] = useState(String(total));
  const choose = (i: number) => (i === 0 ? setCash(true) : onMobile(PAY_CHANNELS[i]));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (!cash && Number(e.key) >= 1 && Number(e.key) <= PAY_CHANNELS.length) { e.preventDefault(); choose(Number(e.key) - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const amount = Number(received) || 0;
  return (
    <div role="dialog" aria-modal="true" aria-label="Take payment" className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface border rounded-2xl p-4 w-full max-w-sm space-y-3">
        <h2 className="text-2xl font-bold">TZS {total.toLocaleString()}</h2>
        {cash ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (amount >= total) onCash(amount); }}>
            <label className="text-sm">Cash received<Input autoFocus onFocus={(e) => e.target.select()} inputMode="numeric" className="h-14 text-2xl font-mono" value={received} onChange={(e) => setReceived(e.target.value.replace(/\D/g, ""))} /></label>
            <p className="text-lg font-semibold">Change: TZS {Math.max(0, amount - total).toLocaleString()}</p>
            <Button type="submit" className="w-full h-14" disabled={amount < total}>Complete sale (Enter)</Button>
          </form>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {PAY_CHANNELS.map((c, i) => <Button key={c} variant="outline" className="h-14 justify-start" onClick={() => choose(i)}><kbd className="mr-2 font-mono">{i + 1}</kbd>{c}</Button>)}
          </div>
        )}
        <Button variant="ghost" className="w-full" onClick={onClose}>Cancel (Esc)</Button>
      </div>
    </div>
  );
}
