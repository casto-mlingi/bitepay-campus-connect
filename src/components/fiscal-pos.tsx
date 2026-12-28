import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FiscalJobActions, JobChip } from "@/components/fiscal-job";
import { enterFiscalNumber } from "@/lib/fiscal.functions";
import { buildFiscalPayload, defaultConfig, jobIsOpen, type OrderLike } from "@/lib/fiscal";
import type { useFiscalTill } from "@/hooks/use-fiscal";

type Till = ReturnType<typeof useFiscalTill>;

const DOT: Record<string, string> = { online: "bg-emerald-500", offline: "bg-red-500", never: "bg-amber-500", manual: "bg-muted-foreground" };
const HINT: Record<string, string> = {
  online: "ready",
  offline: "bridge not answering: receipts wait until it is back",
  never: "bridge not connected yet",
  manual: "type the number from the slip",
};

/** Beside the payment buttons: which machine will print this sale, and whether it is ready. Nothing shows without a machine. */
export function FiscalTillLine({ fiscal }: { fiscal: Till }) {
  if (!fiscal.device) return null;
  const d = fiscal.device;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs rounded-lg bg-muted/50 px-3 py-2" data-testid="fiscal-till-line">
      <Cpu className="w-4 h-4 text-primary shrink-0" />
      <span className={`inline-block w-2 h-2 rounded-full ${DOT[d.health]}`} aria-hidden />
      {fiscal.devices.length > 1 ? (
        <select aria-label="Fiscal machine for this till" className="h-8 rounded-md border bg-background px-2 text-xs" value={d.id} onChange={(e) => fiscal.choose(e.target.value)}>
          {fiscal.devices.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      ) : <b>{d.label}</b>}
      <span className="text-muted-foreground">{HINT[d.health]}</span>
    </div>
  );
}

/** Under "Last receipt": where this sale stands on the fiscal machine, with the fixes when it did not print. */
export function FiscalLastReceipt({ fiscal, order, storeId, canSkip }: { fiscal: Till; order: OrderLike; storeId: string; canSkip: boolean }) {
  const enter = useServerFn(enterFiscalNumber);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const d = fiscal.device;
  if (!d) return null;
  const job = fiscal.jobs[order.id];
  const error = fiscal.errors[order.id];
  const kind = order.is_reversal ? "refund" : "sale";

  const saveNumber = async () => {
    setBusy(true); setMsg("");
    try {
      const b = buildFiscalPayload(order, defaultConfig());
      await enter({ data: { store_id: storeId, device_id: d.id, ref: order.id, kind, fiscal_no: text, payload: b.ok ? b.payload : undefined } });
      setText(""); await fiscal.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Could not save the number."); }
    setBusy(false);
  };

  return (
    <div className="mt-2 rounded-lg border p-2.5 text-sm" data-testid="fiscal-last-receipt">
      <div className="flex flex-wrap items-center gap-2">
        <Cpu className="w-4 h-4 text-primary" />
        <span className="font-semibold text-xs">Fiscal machine · {d.label}</span>
        {job ? <JobChip job={job} /> : d.mode === "bridge" && !error && <span className="text-xs text-muted-foreground">Sending…</span>}
      </div>
      {d.mode === "bridge" && error && !job && (
        <div className="mt-2 grid gap-2">
          <p role="alert" className="text-xs text-destructive font-semibold">Not sent to the machine: {error}</p>
          <div><Button type="button" size="sm" onClick={() => void fiscal.send(order)}>Send again</Button></div>
        </div>
      )}
      {d.mode === "bridge" && job && jobIsOpen(job.status) && d.health !== "online" && (
        <p className="mt-1 text-xs text-amber-800">The bridge is not answering. The receipt waits and prints when the bridge program is running again.</p>
      )}
      {job && <FiscalJobActions storeId={storeId} job={job} canSkip={canSkip} onChanged={() => void fiscal.refresh()} />}
      {d.mode === "manual" && !(job && job.status === "done") && (
        <div className="mt-2 flex gap-2">
          <Input aria-label="Fiscal receipt number from the machine" value={text} onChange={(e) => setText(e.target.value)} placeholder="Number on the slip" className="h-10" />
          <Button type="button" size="sm" disabled={busy || !text.trim()} onClick={() => void saveNumber()}>Save</Button>
        </div>
      )}
      {msg && <p role="alert" className="mt-1 text-xs font-semibold text-destructive">{msg}</p>}
    </div>
  );
}
