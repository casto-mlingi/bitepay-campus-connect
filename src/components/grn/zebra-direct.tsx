import { useState } from "react";
import { DEFAULT_OFFSET, DEFAULT_SIZE, EPL_AUTOSENSE, eplLabel, sendToZebra, type EplLabel, type EplSize } from "@/lib/epl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const read = <T,>(key: string, fallback: T): T => { try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "") } as T; } catch { return fallback; } };
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* these are only conveniences */ } };

/** Native EPL2 printing through the local helper, for the real size of the label roll. */
export function ZebraDirect({ one, selected, onPrinted }: { one?: EplLabel; selected: (EplLabel & { id: string })[]; onPrinted: (ids: string[]) => void }) {
  const [offset, setOffset] = useState(() => read("zebra-offset-v2", DEFAULT_OFFSET));
  const [size, setSize] = useState<EplSize>(() => read("zebra-size", DEFAULT_SIZE));
  const [msg, setMsg] = useState("");
  const total = selected.reduce((n, l) => n + l.copies, 0);
  const nudge = (next: { x: number; y: number }) => { setOffset(next); save("zebra-offset-v2", next); };
  const resize = (next: EplSize) => { setSize(next); save("zebra-size", next); };
  const send = async (labels: EplLabel[], ids: string[], frame = false) => {
    setMsg("Sending…");
    const error = await sendToZebra(labels.map((l) => eplLabel(l, offset.x, offset.y, size, frame)).join(""));
    setMsg(error || "Sent to the printer");
    if (!error && ids.length && window.confirm("Did the labels print correctly?")) onPrinted(ids);
  };
  const calibrate = async () => { setMsg("Sending…"); const error = await sendToZebra(EPL_AUTOSENSE); setMsg(error || "The printer is measuring the labels; it will feed a few"); };
  const test: EplLabel = { shop: "BytePay test", name: "Alignment test label", price: 35000, barcode: "000001591", copies: 1 };
  return (
    <div className="border-t pt-3 space-y-2">
      <h3 className="font-semibold text-sm">Zebra direct (EPL)</h3>
      <p className="text-xs text-muted-foreground">Measure one label with a ruler: its width, its height, and the gap between two labels.</p>
      <div className="grid grid-cols-3 gap-2 text-xs">
        <label>Label width (mm)<Input type="number" step="0.5" value={size.widthMm} onChange={(e) => resize({ ...size, widthMm: Number(e.target.value) })} /></label>
        <label>Label height (mm)<Input type="number" step="0.5" value={size.heightMm} onChange={(e) => resize({ ...size, heightMm: Number(e.target.value) })} /></label>
        <label>Gap (mm)<Input type="number" step="0.5" value={size.gapMm} onChange={(e) => resize({ ...size, gapMm: Number(e.target.value) })} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label>Move right (dots)<Input type="number" value={offset.x} onChange={(e) => nudge({ ...offset, x: Number(e.target.value) })} /></label>
        <label>Move down (dots)<Input type="number" value={offset.y} onChange={(e) => nudge({ ...offset, y: Number(e.target.value) })} /></label>
      </div>
      <p className="text-xs text-muted-foreground">Bottom of the label cut off? Use a minus number in Move down (the printer starts too low). Top cut off? Use a plus number.</p>
      <Button variant="outline" className="w-full" onClick={calibrate}>Calibrate printer (feeds a few labels)</Button>
      <Button variant="outline" className="w-full" onClick={() => send([test], [], true)}>Print test label</Button>
      <Button variant="outline" className="w-full" disabled={!one} onClick={() => one && send([one], [])}>Zebra: print this product</Button>
      <Button className="w-full" disabled={!total || total > 500} onClick={() => send(selected, selected.map((l) => l.id))}>Zebra: print selected ({total})</Button>
      {total > 500 && <p className="text-xs text-destructive">Select 500 labels or fewer per run.</p>}
      {msg && <p role="status" className="text-xs">{msg}</p>}
    </div>
  );
}
