import { useEffect, useMemo, useRef, useState } from "react";
import { useStore, formatTZS } from "@/lib/store";
import { returnable, buildReturn, receiptFromScan, type ReturnLine } from "@/lib/returns";
import { requestState, returnNeedsApproval, WRONG_PIN, type ReturnRequest } from "@/lib/return-requests";
import { canApproveRefund } from "@/lib/business-rules";
import { RETURN_REASONS, routeReturn, returnsReport, recentReturns } from "@/lib/return-cases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Undo2, ScanBarcode, Minus, Plus, PackageCheck, ClipboardCheck } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal";
import { ReturnStatusChip } from "@/components/return-status";
import { useT } from "@/lib/i18n";

type Period = "month" | "all";

function Breakdown({ report }: { report: ReturnType<typeof returnsReport> }) {
  const t = useT().t;
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      <dt className="text-muted-foreground">{t("Written off")}</dt><dd className="text-right font-semibold">{formatTZS(report.writtenOff.value)}</dd>
      <dt className="text-muted-foreground">{t("Sent to suppliers")}</dt><dd className="text-right font-semibold">{formatTZS(report.supplier.sent)}</dd>
      <dt className="text-muted-foreground">{t("Suppliers paid back")}</dt><dd className="text-right font-semibold">{formatTZS(report.supplier.credited)}</dd>
      <dt className="text-muted-foreground">{t("Waiting for GRN check")}</dt><dd className="text-right font-semibold">{report.waiting.lines} · {formatTZS(report.waiting.value)}</dd>
    </dl>
  );
}

/** Total lost stock value, beside the form: what the business lost on returned goods, at cost. */
function LostStockBox() {
  const { t } = useT();
  const { orders, returnRecords } = useStore();
  const [period, setPeriod] = useState<Period>("month");
  const report = useMemo(() => {
    const now = Date.now(), d = new Date(now);
    return returnsReport(orders, returnRecords, period === "all" ? 0 : new Date(d.getFullYear(), d.getMonth(), 1).getTime(), now + 1);
  }, [orders, returnRecords, period]);
  const lost = report.netLoss;
  return (
    <section className="rounded-xl border p-3 sm:col-start-2 sm:row-start-1" aria-label={t("Lost stock value")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("Lost stock value")}</h3>
        <div className="inline-flex rounded-full border p-0.5 text-xs font-semibold" role="group" aria-label={t("Period")}>
          {(["month", "all"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={`px-2.5 py-1 rounded-full ${period === p ? "bg-foreground text-background" : ""}`}>{p === "month" ? t("This month") : t("All time")}</button>
          ))}
        </div>
      </div>
      <div className={`mt-1 text-2xl font-extrabold ${lost > 0 ? "text-destructive" : ""}`}>{formatTZS(lost)}</div>
      <p className="text-xs text-muted-foreground">{t("At cost, after money the supplier gave back")}</p>
      <details className="mt-2 sm:hidden"><summary className="cursor-pointer text-xs font-semibold text-primary">{t("Details")}</summary>
        <Breakdown report={report} />
      </details>
      <div className="hidden sm:block"><Breakdown report={report} /></div>

    </section>
  );
}

function RecentReturns() {
  const { t } = useT();
  const { orders, returnRecords } = useStore();
  const rows = useMemo(() => recentReturns(orders, returnRecords, 8), [orders, returnRecords]);
  return (
    <section className="sm:col-start-2 sm:row-start-3" aria-label={t("Recent returns")}>
      <h3 className="text-sm font-semibold mb-1.5">{t("Recent returns")}</h3>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("No returns yet.")}</p> : (
        <ul className="divide-y rounded-xl border">
          {rows.map((r) => (
            <li key={r.key} className="p-2.5 text-sm space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{r.qty} × {r.name}</span>
                <span className="text-xs text-muted-foreground whitespace-nowrap">{new Date(r.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</span>
              </div>
              <div className="text-xs text-muted-foreground">{r.reason} · {r.receipt_no}</div>
              <div className="flex flex-wrap items-center gap-2">
                <ReturnStatusChip row={r} />
                {r.loss > 0 && <span className="text-xs font-semibold text-destructive">{t("Loss")} {formatTZS(r.loss)}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Five wrong PINs in a row lock every PIN box here for a minute, so nobody can try numbers until one fits. */
function usePinGuard() {
  const failsRef = useRef(0);
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => { if (Date.now() >= until) setUntil(0); tick((n) => n + 1); }, 1000);
    return () => clearInterval(id);
  }, [until]);
  const secondsLeft = until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  return {
    locked: secondsLeft > 0, secondsLeft,
    wrong: () => { failsRef.current += 1; if (failsRef.current >= 5) { failsRef.current = 0; setUntil(Date.now() + 60_000); } },
    right: () => { failsRef.current = 0; },
  };
}
type Guard = ReturnType<typeof usePinGuard>;
const validPin = (v: string) => /^\d{4,6}$/.test(v.trim());
const DAY = 24 * 60 * 60 * 1000;

const STATE_STYLE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900", expired: "bg-muted text-muted-foreground", approved: "bg-success/10 text-success",
  rejected: "bg-destructive/10 text-destructive", cancelled: "bg-muted text-muted-foreground",
};

/** Returns a cashier sent for approval, and what became of the recent ones. A supervisor or the owner decides here. */
function WaitingReturns({ guard, className }: { guard: Guard; className?: string }) {
  const { t } = useT();
  const { returnRequests, shifts, currentUser, approveReturn, rejectReturn, cancelReturn } = useStore();
  const approver = canApproveRefund(currentUser?.staff_role);
  const [openId, setOpenId] = useState("");
  const [pin, setPin] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const openShifts = useMemo(() => new Set(shifts.filter((x) => !x.closed_at).map((x) => x.id)), [shifts]);
  const rows = useMemo(() => {
    const now = Date.now();
    return returnRequests
      .filter((r) => (approver || r.by_id === currentUser?.id) && now - r.created_at < 3 * DAY)
      .slice(0, 12)
      .map((r) => ({ r, state: requestState(r, openShifts) }));
  }, [returnRequests, openShifts, approver, currentUser?.id]);
  if (rows.length === 0) return null;
  const waiting = rows.filter((x) => x.state === "pending").length;
  const label: Record<string, string> = { pending: t("Waiting"), expired: t("Shift closed"), approved: t("Approved"), rejected: t("Rejected"), cancelled: t("Cancelled") };
  const tenderText = (r: ReturnRequest) => (r.tender === "mobile" ? t("mobile money") : t("cash"));

  const toggle = (id: string) => { setOpenId(openId === id ? "" : id); setPin(""); setNote(""); setMsg(null); };
  const run = (r: ReturnRequest, kind: "approve" | "reject" | "cancel") => {
    const res = kind === "approve" ? approveReturn(r.id, pin) : kind === "reject" ? rejectReturn(r.id, note, pin) : cancelReturn(r.id);
    if (!res.ok) {
      if (res.reason === WRONG_PIN) guard.wrong();
      setPin("");
      setMsg({ ok: false, text: t(res.reason) });
      return;
    }
    guard.right();
    setPin(""); setNote("");
    setMsg({ ok: true, text: kind === "approve" ? `${r.receipt_no}: ${t("Approved. Give back")} ${formatTZS(r.amount)} (${tenderText(r)}).` : `${r.receipt_no}: ${kind === "reject" ? t("Rejected.") : t("Taken back.")}` });
  };

  return (
    <section className={className} aria-label={t("Waiting for approval")}>
      <h3 className="text-sm font-semibold mb-1.5 flex items-center gap-2">{t("Waiting for approval")}{waiting > 0 && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white" aria-label={`${waiting} ${t("Waiting")}`}>{waiting}</span>}</h3>
      <ul className="divide-y rounded-xl border">
        {rows.map(({ r, state }) => {
          const isOpen = openId === r.id;
          const mine = r.by_id === currentUser?.id;
          const needsPin = !approver;
          const blocked = needsPin && guard.locked;
          return (
            <li key={r.id}>
              <button type="button" aria-expanded={isOpen} className="w-full p-2.5 text-left space-y-0.5" onClick={() => toggle(r.id)}>
                <div className="flex items-start justify-between gap-2 text-sm">
                  <span className="font-medium">{r.receipt_no} · {formatTZS(r.amount)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${STATE_STYLE[state]}`}>{label[state]}</span>
                </div>
                <div className="text-xs text-muted-foreground">{r.by_name} · {new Date(r.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
              </button>
              {isOpen && (
                <div className="px-2.5 pb-3 space-y-2 text-sm">
                  <ul className="list-disc pl-5">{r.summary.map((line, i) => <li key={i}>{line}</li>)}</ul>
                  <p>{r.status === "rejected" || r.status === "cancelled" ? t("Amount") : t("Give back")} <b>{formatTZS(r.amount)}</b> ({tenderText(r)})</p>
                  {r.status === "approved" && <p className="text-xs text-muted-foreground">{t("Approved by")} {r.decided_by_name}{r.credit_no ? ` · ${r.credit_no}` : ""}</p>}
                  {r.status === "rejected" && <p className="text-xs text-muted-foreground">{t("Rejected by")} {r.decided_by_name}{r.note ? ` · ${r.note}` : ""}</p>}
                  {state === "expired" && <p className="text-xs text-muted-foreground">{t("This shift is closed, so the money cannot come out of its drawer any more. A supervisor or the owner can reject it.")}</p>}
                  {(state === "pending" || state === "expired") && (
                    <div className="space-y-2">
                      {needsPin && (
                        <div className="space-y-1">
                          <Input type="password" inputMode="numeric" autoComplete="off" maxLength={6} placeholder={t("Supervisor PIN")} aria-label={t("Supervisor PIN")} className="h-11" value={pin} disabled={blocked} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
                          {blocked && <p className="text-xs text-destructive">{t("Too many wrong PINs. Try again in")} {guard.secondsLeft} {t("seconds")}</p>}
                        </div>
                      )}
                      <Input placeholder={t("Reason, if you reject")} aria-label={t("Reason, if you reject")} className="h-11" value={note} onChange={(e) => setNote(e.target.value)} />
                      <div className="flex flex-wrap gap-2">
                        {state === "pending" && <Button type="button" className="h-11" disabled={blocked || (needsPin && !validPin(pin))} onClick={() => run(r, "approve")}>{t("Approve")}</Button>}
                        {(approver || validPin(pin)) && <Button type="button" variant="outline" className="h-11" disabled={blocked} onClick={() => run(r, "reject")}>{t("Reject")}</Button>}
                        {mine && <Button type="button" variant="ghost" className="h-11" onClick={() => run(r, "cancel")}>{t("Take back")}</Button>}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {msg && <p role="status" className={`mt-1.5 text-sm font-semibold ${msg.ok ? "" : "text-destructive"}`}>{msg.text}</p>}
    </section>
  );
}

export function ReturnDialog() {
  const { t } = useT();
  const { orders, returnItems, requestReturn, returnRequests, shifts, currentUser } = useStore();
  const needsApproval = returnNeedsApproval(currentUser?.staff_role);
  const approver = canApproveRefund(currentUser?.staff_role);
  const guard = usePinGuard();
  const [pin, setPin] = useState("");
  const [open, setOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [qty, setQty] = useState<Record<number, number>>({});
  const [why, setWhy] = useState<Record<number, string>>({});
  const [doubt, setDoubt] = useState<Record<number, boolean>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const q = receiptFromScan(receipt).toLowerCase();
  // Two tills can print the same number on the same day, so a number may match more than one sale: the cashier picks the right one.
  const matches = q ? orders.filter((o) => !o.is_reversal && (o.receipt_no ?? o.id).toLowerCase() === q) : [];
  const [pick, setPick] = useState("");
  const order = matches.length > 1 ? matches.find((o) => o.id === pick) : matches[0];
  const left = order && !order.reversed ? returnable(order, orders) : [];
  // Every item that comes back has its own reason, and the reason decides where that item goes.
  const routeOf = (i: number) => (why[i] ? routeReturn(why[i], !!doubt[i]) : null);
  const lines: ReturnLine[] = Object.entries(qty).filter(([, n]) => n > 0).map(([i, n]) => ({ index: Number(i), qty: n, reason: why[Number(i)] ?? "", held: routeOf(Number(i)) === "inspect" }));
  const ready = lines.length > 0 && lines.every((l) => l.reason);
  const preview = order && !order.reversed && lines.length ? buildReturn(order, orders, lines, false, "") : null;
  const toShelf = lines.filter((l) => l.reason && !l.held).length, toGrn = lines.filter((l) => l.held).length;

  const reset = () => { setQty({}); setMsg(null); setWhy({}); setDoubt({}); setPin(""); };
  const close = () => { setOpen(false); setReceipt(""); setPick(""); reset(); };
  const setLine = (i: number, n: number) => setQty((prev) => ({ ...prev, [i]: Math.max(0, Math.min(left[i] ?? 0, Number.isFinite(n) ? n : 0)) }));

  const submit = () => {
    if (!order || !ready) return;
    if (needsApproval && guard.locked) return;
    const res = returnItems(order.id, lines, "", false, needsApproval ? pin : undefined);
    if (!res.ok) {
      if (res.reason === WRONG_PIN) guard.wrong();
      setPin("");
      setMsg({ ok: false, text: t(res.reason) });
      return;
    }
    guard.right();
    setQty({}); setWhy({}); setDoubt({}); setPin("");
    setMsg({
      ok: true,
      text: `${res.order.receipt_no}: ${t("give back")} ${formatTZS(-res.order.total_amount)} (${res.order.tender === "mobile" ? t("mobile money") : t("cash")}).${res.order.return_approved_by ? ` ${t("Approved by")} ${res.order.return_approved_by}.` : ""} ${toShelf && toGrn ? t("Some goods are back on the shelf and some went to the GRN manager to inspect.") : toGrn ? t("The goods went to the GRN manager to inspect.") : t("The goods are back on the shelf.")}`,
    });
  };
  // The cashier does not wait for a supervisor at the till: the return is parked, nothing moves, and a supervisor approves it with their PIN.
  const sendForApproval = () => {
    if (!order || !ready) return;
    const res = requestReturn(order.id, lines);
    if (!res.ok) { setMsg({ ok: false, text: t(res.reason) }); return; }
    setQty({}); setWhy({}); setDoubt({}); setPin("");
    setMsg({ ok: true, text: `${res.value.request.receipt_no}: ${t("Sent for approval.")} ${t("This return waits for a supervisor or the owner. Do not give the money until it is approved.")}` });
  };
  const waitingCount = useMemo(() => {
    if (!approver) return 0;
    const live = new Set(shifts.filter((x) => !x.closed_at).map((x) => x.id));
    return returnRequests.filter((r) => requestState(r, live) === "pending").length;
  }, [approver, returnRequests, shifts]);

  if (!open) return (
    <Button variant="outline" aria-label={t("Customer return")} title={t("Customer return")} className="relative h-12 w-12 px-0 shrink-0 sm:h-11 sm:w-auto sm:px-4" onClick={() => setOpen(true)}>
      <Undo2 className="w-5 h-5 sm:hidden" /><span className="hidden sm:inline">{t("Customer return")}</span>
      {waitingCount > 0 && <span data-testid="return-waiting-badge" className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-amber-500 px-1.5 text-xs font-bold leading-5 text-white" title={`${waitingCount} ${t("Waiting for approval")}`}>{waitingCount}</span>}
    </Button>
  );
  return (
    <>
      <Modal title={t("Customer return")} icon={<Undo2 className="w-5 h-5" />} onClose={close} size="xl" dismissOnBackdrop={false}>
        <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
          <LostStockBox />
          <WaitingReturns guard={guard} className={`${approver ? "order-first" : ""} sm:order-none sm:col-start-2 sm:row-start-2`} />

          <div className="space-y-3 sm:col-start-1 sm:row-start-1 sm:row-span-3">
            <div className="flex gap-2">
              <Input autoFocus placeholder={t("Receipt number")} aria-label={t("Receipt number")} value={receipt} onChange={(e) => { setReceipt(e.target.value); setPick(""); reset(); }} />
              <Button type="button" variant="outline" className="h-11 shrink-0" onClick={() => setScanning(true)}><ScanBarcode className="w-4 h-4 mr-2" />{t("Scan receipt")}</Button>
            </div>
            {q && matches.length === 0 && <p className="text-sm text-muted-foreground">{t("No sale with this receipt number.")}</p>}
            {matches.length > 1 && (
              <div className="rounded-xl border p-2.5 space-y-2">
                <p className="text-sm font-semibold">{t("More than one sale has this number. Which one is it?")}</p>
                <div className="grid gap-2">
                  {matches.map((o) => (
                    <Button key={o.id} type="button" variant={o.id === pick ? "default" : "outline"} className="h-auto justify-between py-2 text-left" onClick={() => { setPick(o.id); reset(); }}>
                      <span className="text-xs">{new Date(o.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {o.items.length} {t(o.items.length === 1 ? "item" : "items")}</span>
                      <span className="font-semibold">{formatTZS(o.total_amount)}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {order?.reversed && <p className="text-sm">{t("This sale was already fully refunded.")}</p>}

            {order && !order.reversed && (
              <>
                <div className="text-xs text-muted-foreground">{order.receipt_no ?? order.id} · {new Date(order.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {order.items.length} {t("items")}</div>
                <p className="text-sm font-semibold">{t("Which item is coming back?")}</p>
                <ul className="space-y-2">
                  {order.items.map((item, i) => (
                    <li key={i} className={`rounded-xl border p-2.5 ${(qty[i] ?? 0) > 0 ? "border-primary bg-primary/5" : ""}`}>
                      <div className="flex items-start justify-between gap-2 text-sm">
                        <span className="font-medium">{item.name}</span>
                        <span className="text-xs text-muted-foreground whitespace-nowrap">{formatTZS(item.price)}</span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{t("Sold")} {item.qty} · {left[i] > 0 ? `${t("can return")} ${left[i]}` : t("already returned")}</div>
                      {left[i] > 0 && (
                        <div className="mt-2 flex items-center gap-2">
                          <Button type="button" size="icon" variant="outline" className="h-10 w-10" aria-label={`${t("Less")} ${item.name}`} onClick={() => setLine(i, (qty[i] ?? 0) - 1)}><Minus className="w-4 h-4" /></Button>
                          <Input type="number" inputMode="decimal" min={0} max={left[i]} aria-label={`${t("Quantity to return")} ${item.name}`} className="w-20 h-10 text-center" value={qty[i] ?? ""} placeholder="0" onChange={(e) => setLine(i, Number(e.target.value))} />
                          <Button type="button" size="icon" variant="outline" className="h-10 w-10" aria-label={`${t("More")} ${item.name}`} onClick={() => setLine(i, (qty[i] ?? 0) + 1)}><Plus className="w-4 h-4" /></Button>
                          <Button type="button" variant="ghost" className="h-10 px-2 text-xs" onClick={() => setLine(i, left[i])}>{t("All")} ({left[i]})</Button>
                        </div>
                      )}
                      {(qty[i] ?? 0) > 0 && (
                        <div className="mt-3 space-y-2 border-t pt-2.5">
                          <p className="text-xs font-semibold">{t("Why is it coming back?")} <span className="font-normal text-muted-foreground">· {qty[i]} {t(qty[i] === 1 ? "unit" : "units")}</span></p>
                          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={`${t("Reason")} ${item.name}`}>
                            {RETURN_REASONS.map((r) => (
                              <button key={r} type="button" role="radio" aria-checked={why[i] === r} onClick={() => setWhy((prev) => ({ ...prev, [i]: r }))} className={`min-h-11 rounded-lg border px-2 py-2 text-sm font-medium text-left ${why[i] === r ? "border-primary bg-primary/10" : ""}`}>{t(r)}</button>
                            ))}
                          </div>
                          {lines.length > 1 && why[i] && <Button type="button" variant="ghost" className="h-8 px-2 text-xs text-primary underline underline-offset-2" onClick={() => setWhy((prev) => ({ ...prev, ...Object.fromEntries(lines.map((l) => [l.index, why[i]])) }))}>{t("Use this reason for every item")}</Button>}
                          {routeOf(i) === "shelf" && (
                            <label className="flex gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={!!doubt[i]} onChange={(e) => setDoubt((prev) => ({ ...prev, [i]: e.target.checked }))} />{t("Not sure it can be sold again: send it to the GRN manager to check")}</label>
                          )}
                          {routeOf(i) && (
                            <p className={`flex items-start gap-2 rounded-lg p-2 text-xs ${routeOf(i) === "shelf" ? "bg-success/10" : "bg-amber-50 text-amber-900"}`}>
                              {routeOf(i) === "shelf" ? <PackageCheck className="w-4 h-4 shrink-0" /> : <ClipboardCheck className="w-4 h-4 shrink-0" />}
                              {routeOf(i) === "shelf" ? t("It goes straight back on the shelf.") : t("It goes to the GRN manager to inspect, and stays out of stock until then.")}
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>

                {lines.length > 0 && !ready && <p className="text-xs text-muted-foreground">{t("Choose a reason for each item that comes back.")}</p>}
                {preview && ready && <p className="text-sm">{t("Give back")} <b>{formatTZS(preview.amount)}</b> ({order.tender === "mobile" ? t("mobile money") : t("cash")}){toShelf > 0 && toGrn > 0 ? ` · ${toShelf} ${t("to the shelf")}, ${toGrn} ${t("to the GRN manager")}` : ""}</p>}
              </>
            )}

            {needsApproval && order && !order.reversed && ready && (
              <div className="rounded-xl border p-3 space-y-2">
                <label className="text-sm font-semibold" htmlFor="return-supervisor-pin">{t("Supervisor PIN")}</label>
                <Input id="return-supervisor-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="••••" className="h-11 max-w-40 text-center tracking-widest" value={pin} disabled={guard.locked} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
                <p className="text-xs text-muted-foreground">{t("A supervisor or the owner types their PIN to give back the money. If they are not here, send it for approval.")}</p>
                {guard.locked && <p className="text-xs text-destructive">{t("Too many wrong PINs. Try again in")} {guard.secondsLeft} {t("seconds")}</p>}
              </div>
            )}
            {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "" : "text-destructive"}`}>{msg.text}</p>}
            <div className="flex flex-wrap gap-2 justify-end">
              <Button variant="outline" onClick={close}>{t("Close")}</Button>
              {needsApproval ? (
                <>
                  <Button variant="outline" onClick={sendForApproval} disabled={!order || order.reversed || !ready}>{t("Send for approval")}</Button>
                  <Button onClick={submit} disabled={!order || order.reversed || !ready || !validPin(pin) || guard.locked}>{t("Refund with PIN")}</Button>
                </>
              ) : (
                <Button onClick={submit} disabled={!order || order.reversed || !ready}>{t("Refund items")}</Button>
              )}
            </div>
          </div>

          <RecentReturns />
        </div>
      </Modal>
      {scanning && <BarcodeScannerModal title={t("Scan receipt")} onClose={() => setScanning(false)} onScan={(code) => { setReceipt(receiptFromScan(code)); setPick(""); reset(); }} />}
    </>
  );
}
