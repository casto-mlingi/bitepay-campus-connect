import { useState } from "react";
import { eplLabel, sendToZebra, type EplLabel } from "@/lib/epl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Native EPL2 printing for 3 x 2 in labels through the local helper. */
export function ZebraDirect({ one, selected, onPrinted }: { one?: EplLabel; selected: (EplLabel & { id: string })[]; onPrinted: (ids: string[]) => void }) {
  const [offset, setOffset] = useState(() => { try { return JSON.parse(localStorage.getItem("zebra-offset") ?? "") as { x: number; y: number }; } catch { return { x: 0, y: 0 }; } });
  const [msg, setMsg] = useState("");
  const total = selected.reduce((n, l) => n + l.copies, 0);
  const nudge = (next: { x: number; y: number }) => { setOffset(next); try { localStorage.setItem("zebra-offset", JSON.stringify(next)); } catch { /* alignment is only a convenience */ } };
  const send = async (labels: EplLabel[], ids: string[]) => {
    setMsg("Sending…");
    const error = await sendToZebra(labels.map((l) => eplLabel(l, offset.x, offset.y)).join(""));
    setMsg(error || "Sent to the printer");
    if (!error && ids.length && window.confirm("Did the labels print correctly?")) onPrinted(ids);
  };
  const test: EplLabel = { shop: "BitePay test", name: "Alignment test label", price: 35000, barcode: "000001591", copies: 1 };
  return (
    <div className="border-t pt-3 space-y-2">
      <h3 className="font-semibold text-sm">Zebra direct (EPL, 3 × 2 in)</h3>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>Move right (dots)<Input type="number" value={offset.x} onChange={(e) => nudge({ ...offset, x: Number(e.target.value) })} /></label>
        <label>Move down (dots)<Input type="number" value={offset.y} onChange={(e) => nudge({ ...offset, y: Number(e.target.value) })} /></label>
      </div>
      <Button variant="outline" className="w-full" onClick={() => send([test], [])}>Print test label</Button>
      <Button variant="outline" className="w-full" disabled={!one} onClick={() => one && send([one], [])}>Zebra: print this product</Button>
      <Button className="w-full" disabled={!total || total > 500} onClick={() => send(selected, selected.map((l) => l.id))}>Zebra: print selected ({total})</Button>
      {total > 500 && <p className="text-xs text-destructive">Select 500 labels or fewer per run.</p>}
      {msg && <p role="status" className="text-xs">{msg}</p>}
    </div>
  );
}
