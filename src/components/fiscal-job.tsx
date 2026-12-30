import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { retryFiscalJob, skipFiscalJob, enterFiscalNumber } from "@/lib/fiscal.functions";
import { JOB_LABEL, jobNeedsPerson, type JobStatus } from "@/lib/fiscal";

/** A receipt as the screens see it (the server never sends the receipt body to a till). */
export type JobView = { id: string; device_id: string; kind: string; ref: string; status: JobStatus; fiscal_no: string | null; error: string | null; source: "bridge" | "manual"; attempts: number };

const TONE: Record<JobStatus, string> = {
  queued: "bg-amber-100 text-amber-900",
  sending: "bg-amber-100 text-amber-900",
  done: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-800",
  needs_check: "bg-red-100 text-red-800",
  cancelled: "bg-muted text-muted-foreground",
};

/** One short line: where this sale stands on the fiscal machine. */
export function JobChip({ job }: { job: Pick<JobView, "status" | "fiscal_no" | "source"> }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${TONE[job.status]}`}>
      {job.status === "done" ? `EFD receipt ${job.fiscal_no}${job.source === "manual" ? " (typed)" : ""}` : JOB_LABEL[job.status]}
    </span>
  );
}

/** What a person can do with a receipt the machine did not confirm: try again, type the number from the slip, or skip with a reason. */
export function FiscalJobActions({ storeId, job, canSkip, onChanged }: { storeId: string; job: JobView; canSkip: boolean; onChanged: () => void }) {
  const retry = useServerFn(retryFiscalJob), skip = useServerFn(skipFiscalJob), enter = useServerFn(enterFiscalNumber);
  const [mode, setMode] = useState<"none" | "number" | "skip">("none");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!jobNeedsPerson(job.status)) return null;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setMsg("");
    try { await fn(); setMode("none"); setText(""); onChanged(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "That did not work."); }
    setBusy(false);
  };
  return (
    <div className="mt-2 grid gap-2 text-sm">
      {job.error && <p className="text-xs text-red-800">{job.error}</p>}
      {job.status === "needs_check" && <p className="text-xs text-muted-foreground">The machine may already have printed this receipt. Look at the machine's last slip. If it printed, type its number. If it did not, press Try again. Never print it twice.</p>}
      {mode === "none" && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void run(async () => { const r = await retry({ data: { store_id: storeId, job_id: job.id } }); if (!r.ok) throw new Error("This receipt can no longer be sent again."); })}>Try again</Button>
          {job.kind !== "test" && <Button type="button" size="sm" variant="outline" onClick={() => setMode("number")}>Type the number from the slip</Button>}
          {canSkip && job.kind !== "test" && <Button type="button" size="sm" variant="outline" className="text-destructive" onClick={() => setMode("skip")}>No fiscal receipt for this sale</Button>}
        </div>
      )}
      {mode === "number" && (
        <div className="flex gap-2">
          <Input aria-label="Receipt number on the slip" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Number printed on the slip" className="h-10" />
          <Button type="button" size="sm" disabled={busy || !text.trim()} onClick={() => void run(() => enter({ data: { store_id: storeId, device_id: job.device_id, ref: job.ref, kind: job.kind === "refund" ? "refund" : "sale", fiscal_no: text } }))}>Save</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("none")}>Back</Button>
        </div>
      )}
      {mode === "skip" && (
        <div className="grid gap-2">
          <p className="text-xs text-muted-foreground">A sale without a fiscal receipt must have a reason. It stays on the record with your name.</p>
          <div className="flex gap-2">
            <Input aria-label="Why there is no fiscal receipt" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Reason (at least 3 letters)" className="h-10" />
            <Button type="button" size="sm" variant="destructive" disabled={busy || text.trim().length < 3} onClick={() => void run(() => skip({ data: { store_id: storeId, job_id: job.id, reason: text } }))}>Confirm</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("none")}>Back</Button>
          </div>
        </div>
      )}
      {msg && <p className="text-xs font-semibold text-destructive">{msg}</p>}
    </div>
  );
}
