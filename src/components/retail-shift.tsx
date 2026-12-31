/**
 * The supermarket shift screen: a live "shift so far" summary (X report), one short close form, and the report
 * itself. Closing prints the Z report in the same step, so there is nothing else to remember at the end of a shift.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Printer, Square, CheckCircle2, AlertTriangle } from "lucide-react";
import { useStore, formatTZS, type Shift, type ShiftStockLine, type ExpenseCategory, type PaymentMethod } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { AccountSelect, useShortfall } from "@/components/account-select";
import { MOBILE_IDS, type AccountId } from "@/lib/accounts";
import { useT } from "@/lib/i18n";
import { storeFeatures } from "@/lib/store-modules";
import { vatActive } from "@/lib/vat";
import { needsCount } from "@/lib/shift-controls";
import { unresolvedLosses } from "@/lib/staff-debts";
import { buildShiftReport, reportMoney, type ShiftReport, type ReportLine } from "@/lib/shift-report";
import { printShiftReport } from "@/lib/shift-report-print";
import { WaitingSales } from "@/components/waiting-sales";
import { queuedAmount } from "@/lib/queued-sales";

export function lossText(l: ShiftStockLine) {
  const amt = formatTZS(l.loss_amount ?? 0);
  if (l.disposition === "spoilage") return `Written off as spoilage (${amt})${l.reason ? ` · ${l.reason}` : ""}${l.approved_by ? ` · approved by ${l.approved_by}` : ""}`;
  return `Charged ${(l.charges ?? []).map((c) => `${c.name} ${formatTZS(c.amount)}`).join(", ")} at ${l.basis === "cost" ? "cost" : "selling"} price${l.approved_by ? ` · approved by ${l.approved_by}` : ""}`;
}

/** The report of one shift, worked out from what this device holds. X while the shift is open, Z once it is closed. */
export function useShiftReport() {
  const { orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords, store, pendingSales, setAsideSales } = useStore();
  return useMemo(() => {
    const features = { delivery: storeFeatures(store).onlineOrders, wallets: storeFeatures(store).prepaidWallet, vat: vatActive(store) };
    const data = { orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords };
    return (shift: Shift): ShiftReport => {
      // Sales rung offline on this device for this shift, not sent yet: they are not in the figures.
      const waiting = pendingSales.filter((p) => !p.shift_id || p.shift_id === shift.id);
      const queuedSales = { count: waiting.length, amount: waiting.reduce((n, p) => n + p.items.reduce((m, i) => m + i.price * i.qty, 0), 0) };
      // Sales a person gave up sending on this shift: shown on the X and the Z report, never in the totals.
      const asides = setAsideSales.filter((p) => p.aside && (p.aside.shift_id ?? p.shift_id) === shift.id);
      const asideSales = { count: asides.length, amount: asides.reduce((n, p) => n + queuedAmount(p), 0), reasons: [...new Set(asides.map((p) => p.aside!.reason))] };
      return buildShiftReport(shift, data, features, { describeLoss: lossText, queuedSales, asideSales });
    };
  }, [orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords, store, pendingSales, setAsideSales]);
}

const toneClass = (l: ReportLine) => l.tone === "bad" ? "text-destructive" : l.tone === "good" ? "text-success" : "";

function Sections({ report }: { report: ShiftReport }) {
  const { t } = useT();
  return (
    <div className="space-y-4">
      {report.sections.map((s) => (
        <section key={s.title}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t(s.title)}</h3>
          <dl className="mt-1 divide-y rounded-xl border bg-background">
            {s.lines.map((l, i) => (
              <div key={`${l.label}-${i}`} className={`flex items-baseline justify-between gap-3 px-3 py-1.5 text-sm ${l.strong ? "font-bold bg-muted/40" : ""}`}>
                <dt className="min-w-0">{t(l.label)}</dt>
                <dd className={`text-right tabular-nums ${toneClass(l)}`}>{l.text != null ? l.text : reportMoney(l.amount ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** Live "shift so far": everything the X report prints, on screen. Printing it never closes anything. */
export function ShiftSoFar({ shift }: { shift: Shift }) {
  const { t } = useT();
  const { store } = useStore();
  const make = useShiftReport();
  const report = make(shift);
  const sales = report.sections[0].lines;
  const net = sales.find((l) => l.label === "Net sales")?.amount ?? 0;
  const count = sales.find((l) => l.label === "Receipts")?.text ?? "";
  const opened = new Date(shift.opened_at);
  const days = Math.floor((Date.now() - shift.opened_at) / 86_400_000);
  return (
    <section className="bg-surface border rounded-2xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-lg">{t("Shift so far")}</h2>
          <p className="text-xs text-muted-foreground">{t("Checking only: nothing here closes the shift.")}</p>
          <p className="text-xs text-muted-foreground">{t("Open since")} {opened.toLocaleDateString("en-GB")} {opened.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => printShiftReport(report, store)}><Printer className="w-4 h-4 mr-1.5" /> {t("Print X report")}</Button>
      </div>
      {report.warnings.length > 0 && (
        <div role="alert" className="mt-3 space-y-2">
          {report.warnings.map((w) => (
            <div key={w.kind} className="rounded-xl border border-warning/40 bg-warning/10 p-3 flex items-start gap-2">
              <AlertTriangle className="w-5 h-5 text-warning-foreground shrink-0 mt-0.5" />
              {w.kind === "stale" && <div className="text-sm"><div className="font-bold">{t("This shift has been open for")} {w.days} {t(w.days === 1 ? "day" : "days")}</div><p className="text-xs text-muted-foreground">{t("It is probably an old shift that was never closed, so today's report starts from the wrong day. Close it with Close shift, then open a new shift for today.")}</p></div>}
              {w.kind === "outside" && <div className="text-sm"><div className="font-bold">{w.count} {t(w.count === 1 ? "sale" : "sales")} · {formatTZS(w.amount ?? 0)} {t("are not on this shift")}</div><p className="text-xs text-muted-foreground">{t("These sales were rung by the same cashier during these hours, but on another shift or on none. They are missing from the figures below. Close the old shift so only one shift is open.")}</p></div>}
              {w.kind === "aside" && <div className="text-sm"><div className="font-bold">{w.count} {t(w.count === 1 ? "sale" : "sales")} · {formatTZS(w.amount ?? 0)} {t("were set aside")}</div><p className="text-xs text-muted-foreground">{t("They could not be sent from the till. They are not in these totals. The manager must check them.")}</p></div>}
              {w.kind === "queued" && <div className="text-sm"><div className="font-bold">{w.count} {t(w.count === 1 ? "sale" : "sales")} · {formatTZS(w.amount ?? 0)} {t("are waiting to be sent")}</div><p className="text-xs text-muted-foreground">{t("They were rung offline on this device. Connect to the internet and press Send waiting sales. Until then they are not in this report.")}</p></div>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{t("These figures are for this shift only, from when it was opened. The Home screen shows the whole store for the day, all cashiers together.")}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-muted/50 p-3"><div className="text-xs text-muted-foreground">{t("Net sales")}</div><div className="text-xl font-bold tabular-nums">{formatTZS(net)}</div><div className="text-xs text-muted-foreground">{count}</div></div>
        <div className="rounded-xl bg-muted/50 p-3"><div className="text-xs text-muted-foreground">{t("Cash expected in drawer")}</div><div className="text-xl font-bold tabular-nums">{formatTZS(report.expectedCash)}</div></div>
      </div>
      <details className="mt-3 text-sm rounded-xl border bg-background px-3 py-2">
        <summary className="cursor-pointer font-semibold">{t("X report or Z report? What is the difference?")}</summary>
        <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground list-disc pl-4">
          <li><b className="text-foreground">{t("X report")}</b>: {t("a check you can print any time. The shift stays open and nothing is closed.")}</li>
          <li><b className="text-foreground">{t("Z report")}</b>: {t("the final report of the shift. It prints when you close the shift. The manager counts the cash afterwards and the difference is added.")}</li>
          <li>{t("To get the Z report, close the shift with the button Close shift & print Z report. A closed shift's Z report can be printed again from the shift list, marked COPY.")}</li>
        </ul>
      </details>
      <div className="mt-4"><Sections report={report} /></div>
    </section>
  );
}

const PAYMENT_CATEGORIES: ExpenseCategory[] = ["Transport", "Labor", "Utilities", "Maintenance", "Other"];

/** Payments made out of this shift: cash lowers the expected cash, mobile money lowers the expected mobile money. */
export function ShiftPaymentsCard({ shift }: { shift: Shift }) {
  const { t } = useT();
  const { recordShiftPayment, can, profiles, expenses, currentUser } = useStore();
  const live = useShiftReport()(shift);
  const [category, setCategory] = useState<ExpenseCategory>("Transport");
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [network, setNetwork] = useState<AccountId>("mpesa");
  const paidFrom: AccountId = method === "cash" ? "cash" : network;
  const lack = useShortfall(paidFrom, amount);
  const [approver, setApprover] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const mine = shift.cashier_id === currentUser?.id;
  const needsApproval = !can("finance.edit");
  const roleOf = (p: (typeof profiles)[number]) => p.memberships?.find((m) => m.store_id === shift.store_id)?.staff_role ?? (p.store_id === shift.store_id ? p.staff_role : undefined);
  const approvers = profiles.filter((p) => p.role === "staff" && !p.disabled && p.staff_pin && p.id !== currentUser?.id && (roleOf(p) === "owner" || roleOf(p) === "supervisor"));
  const paid = expenses.filter((e) => e.shift_id === shift.id);
  const out = (m: PaymentMethod) => paid.filter((e) => e.payment_method === m).reduce((n, e) => n + e.amount, 0);
  const tooMuch = amount > (method === "cash" ? live.expectedCash : live.expectedMobile);
  const tooMuchText = method === "cash" ? "That is more than the cash expected in the drawer." : "That is more than the mobile money expected for this shift.";
  const record = () => {
    if (tooMuch) return setMsg({ ok: false, text: t(tooMuchText) });
    const r = recordShiftPayment({ category, amount, description: note, payment_method: method, account: paidFrom, approver_id: approver || undefined, approver_pin: pin || undefined });
    if (!r.ok) return setMsg({ ok: false, text: t(r.reason) });
    setMsg({ ok: true, text: `${t("Payment recorded")} · ${method === "cash" ? t("expected cash") : t("expected mobile money")} −${formatTZS(amount)}` });
    setAmount(0); setNote(""); setPin("");
    setTimeout(() => setMsg(null), 4000);
  };
  const blocker = !mine ? "Only the shift cashier records payments." : amount <= 0 ? "" : note.trim().length < 3 ? "Say what the payment was for." : needsApproval && !approver ? "Choose who approves this payment." : needsApproval && !pin ? "Enter the approver's PIN." : "";
  return (
    <section className="bg-surface border rounded-2xl p-4 sm:p-5">
      <h2 className="font-bold text-lg">{t("Payments made this shift")}</h2>
      <p className="text-xs text-muted-foreground">{t("Money you paid out during the shift. Cash lowers the expected cash; mobile money lowers the expected mobile money.")}</p>
      {mine && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">{PAYMENT_CATEGORIES.map((c) => <button key={c} type="button" onClick={() => setCategory(c)} className={`h-10 px-4 rounded-full text-sm font-semibold border ${category === c ? "bg-foreground text-background border-foreground" : "bg-surface border-border"}`}>{t(c)}</button>)}</div>
          <div className="grid grid-cols-2 gap-2">
            {([["cash", "Paid from drawer cash"], ["bank", "Paid by mobile money"]] as [PaymentMethod, string][]).map(([m, label]) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={`min-h-11 rounded-lg border text-sm font-semibold px-2 ${method === m ? "bg-primary text-primary-foreground border-primary" : "bg-background"}`}>{t(label)}</button>)}
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <Input aria-label="Payment amount" type="number" inputMode="numeric" min={0} placeholder={t("Amount (TZS)")} value={amount || ""} onChange={(e) => setAmount(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="h-11" />
            <Input aria-label="Payment note" placeholder={t("What was it for? e.g. fuel for delivery")} value={note} onChange={(e) => setNote(e.target.value)} className="h-11" />
          </div>
          {needsApproval && (
            <div className="grid sm:grid-cols-2 gap-2">
              <select aria-label="Payment approver" className="w-full min-h-11 rounded-lg border bg-background px-3 text-sm" value={approver} onChange={(e) => setApprover(e.target.value)}><option value="">{t("Approved by (supervisor / owner)")}</option>{approvers.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
              <Input aria-label="Payment approver PIN" type="password" inputMode="numeric" autoComplete="off" placeholder={t("Approver PIN")} value={pin} onChange={(e) => setPin(e.target.value)} className="h-11" />
            </div>
          )}
          {method === "bank" && <AccountSelect value={network} onChange={setNetwork} amount={amount} label="Mobile money account" only={[...MOBILE_IDS]} className="w-full" />}
          {method === "cash" && lack && <p role="alert" className="text-xs text-destructive">{lack}</p>}
          {tooMuch && amount > 0 && <p className="text-xs text-destructive">{t(tooMuchText)}</p>}
          {!(tooMuch && amount > 0) && blocker && <p className="text-xs text-warning-foreground bg-warning/15 rounded-lg px-3 py-2">{t(blocker)}</p>}
          {msg && <p className={`text-sm font-semibold rounded-lg px-3 py-2 ${msg.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
          <Button type="button" onClick={record} disabled={amount <= 0 || !!blocker || tooMuch || !!lack} className="w-full h-11">{t("Record payment")}</Button>
        </div>
      )}
      {paid.length > 0 && (
        <div className="mt-4">
          <ul className="divide-y rounded-xl border bg-background">
            {paid.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0"><div className="font-medium truncate">{t(e.category)}: {e.description}</div><div className="text-xs text-muted-foreground">{e.payment_method === "bank" ? t("Mobile money") : t("Cash")}{e.approved_by ? ` · ${t("approved by")} ${e.approved_by}` : ""}</div></div>
                <div className="font-semibold tabular-nums text-destructive shrink-0">−{formatTZS(e.amount)}</div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">{t("Paid from drawer")}: {formatTZS(out("cash"))} · {t("Paid by mobile money")}: {formatTZS(out("bank"))}</p>
        </div>
      )}
    </section>
  );
}

const PRINT_KEY = "bp_print_z_report";
const readPrintPref = () => { try { return localStorage.getItem(PRINT_KEY) !== "0"; } catch { return true; } };
const savePrintPref = (on: boolean) => { try { localStorage.setItem(PRINT_KEY, on ? "1" : "0"); } catch { /* the choice just is not remembered */ } };

/** Closing is one button. The cashier types no money and picks nobody: the manager counts the cash afterwards. */
export function CloseShiftCard({ shift, onClosed, onToast, onLossNeeded }: { shift: Shift; onClosed: (closed: Shift, printed: boolean) => void; onToast: (m: string) => void; onLossNeeded: () => void }) {
  const { t } = useT();
  const { closeShift, isOnline, store, pendingSales } = useStore();
  const make = useShiftReport();
  const waiting = pendingSales.filter((p) => !p.shift_id || p.shift_id === shift.id).length;
  const [note, setNote] = useState("");
  const [print, setPrint] = useState(readPrintPref);
  const [sure, setSure] = useState(false);
  const [closing, setClosing] = useState(false);
  const need = !isOnline ? "You are offline — connect to the internet to close the shift." : waiting > 0 ? "Some sales are still waiting to be sent. Send them, or set aside any that cannot be sent, then close the shift." : "";

  const close = async () => {
    if (unresolvedLosses(shift.stock_counts ?? []).length > 0) { setSure(false); onLossNeeded(); return; }
    setClosing(true);
    try {
      const closed = await closeShift({ notes: note.trim() || undefined });
      savePrintPref(print);
      setNote(""); setSure(false);
      const printed = print ? printShiftReport(make(closed), store) : false;
      onClosed(closed, printed);
    } catch (e) { setSure(false); onToast(e instanceof Error ? e.message : "Could not close the shift"); }
    finally { setClosing(false); }
  };

  return (
    <aside className="bg-surface border rounded-2xl p-4 sm:p-5 h-fit">
      <h2 className="font-bold text-lg flex items-center gap-2"><Square className="w-5 h-5 text-primary" /> {t("Close shift")}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{t("Press the button when you finish. The Z report prints. Give the report and the cash in the drawer to your manager. You do not count or write any money: the manager counts it.")}</p>
      <div className="mt-4 space-y-3">
        <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">{t("Add a note")}</summary><textarea aria-label="Shift note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-2 w-full px-3 py-2 rounded-lg border bg-background text-sm" placeholder={t("Tell the manager anything about this shift…")} /></details>
        <label className="flex items-center gap-2 text-sm min-h-9"><input type="checkbox" className="w-4 h-4 accent-primary" checked={print} onChange={(e) => setPrint(e.target.checked)} /> {t("Print the Z report after closing")}</label>
      </div>
      {need && <p className="mt-3 text-xs text-warning-foreground bg-warning/15 rounded-lg px-3 py-2">{t(need)}</p>}
      {pendingSales.length > 0 && <div className="mt-3"><WaitingSales onToast={onToast} /></div>}
      {sure && <p role="alert" className="mt-3 text-sm font-semibold text-destructive">{t("Close the shift now? You cannot open it again.")}</p>}
      <Button onClick={() => (sure ? close() : setSure(true))} disabled={closing || !!need} variant="destructive" className="w-full mt-4 h-12">
        <Square className="w-4 h-4 mr-2" /> {closing ? t("Closing…") : sure ? t("Yes, close the shift") : print ? t("Close shift & print Z report") : t("Close shift")}
      </Button>
      {sure && !closing && <Button type="button" variant="ghost" className="w-full mt-1 h-10" onClick={() => setSure(false)}>{t("No, go back")}</Button>}
    </aside>
  );
}

const countedClass = (n: number) => n === 0 ? "text-success" : "text-destructive";

/** Manager side: the cash really in the drawer of a closed shift. The cashier never sees or types this. */
export function ShiftsToCount() {
  const { t } = useT();
  const { shifts, currentUser, recordShiftCount, isOnline } = useStore();
  const role = currentUser?.staff_role;
  const isOwner = role === "owner";
  const now = Date.now();
  const rows = shifts
    .filter((s) => s.cashier_id !== currentUser?.id && (needsCount(s) || (isOwner && !!s.verified_close && !!s.counted_at && now - s.counted_at < 7 * 86_400_000)))
    .sort((a, b) => (b.closed_at ?? 0) - (a.closed_at ?? 0));
  if (!currentUser || (role !== "owner" && role !== "supervisor") || rows.length === 0) return null;
  const waiting = rows.filter(needsCount).length;
  return (
    <section className="mb-4 bg-surface border rounded-2xl p-4 sm:p-5">
      <h2 className="font-bold text-lg">{t("Count the cash")}{waiting ? ` · ${waiting}` : ""}</h2>
      <p className="text-xs text-muted-foreground">{t("Count the cash the cashier gave you and write it here. The system then shows the shortage or surplus for the owner. Count before you look at the report.")}</p>
      <ul className="mt-3 space-y-2">{rows.map((s) => <CountRow key={s.id} shift={s} canRedo={isOwner} online={isOnline} save={recordShiftCount} />)}</ul>
    </section>
  );
}

function CountRow({ shift, canRedo, online, save }: { shift: Shift; canRedo: boolean; online: boolean; save: (id: string, counted: number, note?: string) => Promise<Shift> }) {
  const { t } = useT();
  const done = !!shift.counted_at;
  const [open, setOpen] = useState(!done);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const counted = Number(value);
  const valid = value !== "" && Number.isSafeInteger(counted) && counted >= 0;
  const submit = async () => {
    setBusy(true); setErr("");
    try { await save(shift.id, counted, note); setOpen(false); setValue(""); setNote(""); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save the count"); }
    finally { setBusy(false); }
  };
  const diff = shift.cash_variance ?? 0;
  return (
    <li className="rounded-xl border bg-background p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><div className="font-semibold">{shift.cashier_name}</div><div className="text-xs text-muted-foreground">{t("Closed")} {shift.closed_at ? new Date(shift.closed_at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}</div></div>
        {done && !open && (
          <div className="text-right text-xs shrink-0">
            <div>{t("Expected")} {formatTZS(shift.expected_cash ?? 0)} · {t("Counted")} {formatTZS(shift.counted_cash ?? 0)}</div>
            <div className={`font-bold ${countedClass(diff)}`}>{diff === 0 ? t("Correct") : diff < 0 ? `${t("Shortage")}: ${formatTZS(-diff)}` : `${t("Surplus")}: ${formatTZS(diff)}`}</div>
            <div className="text-muted-foreground">{t("Counted by")} {shift.counted_by_name}</div>
            {canRedo && <button type="button" className="mt-1 text-primary underline min-h-8" onClick={() => setOpen(true)}>{t("Count again")}</button>}
          </div>
        )}
      </div>
      {open && (
        <div className="mt-3 space-y-2">
          <Input aria-label={`Cash counted for ${shift.cashier_name}`} type="number" inputMode="numeric" min={0} placeholder={t("Cash you counted (TZS)")} value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ""))} className="h-12 text-lg" />
          <Input aria-label="Count note" placeholder={t("Note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} className="h-10" />
          {err && <p role="alert" className="text-xs text-destructive">{t(err)}</p>}
          {!online && <p className="text-xs text-warning-foreground">{t("Connect to the internet to save the count.")}</p>}
          <div className="flex gap-2">
            <Button onClick={submit} disabled={!valid || busy || !online} className="flex-1 h-11">{busy ? t("Saving…") : t("Save the count")}</Button>
            {done && <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)}>{t("Cancel")}</Button>}
          </div>
        </div>
      )}
    </li>
  );
}

/** The finished (Z) report, or an old one reprinted. Reprints are marked COPY. */
export function ShiftReportModal({ shift, onClose, alreadyPrinted = true }: { shift: Shift; onClose: () => void; alreadyPrinted?: boolean }) {
  const { t } = useT();
  const { store } = useStore();
  const report = useShiftReport()(shift);
  const [printed, setPrinted] = useState(alreadyPrinted);
  return (
    <Modal title={report.kind === "Z" ? t("Shift closed · Z report") : t("Shift report")} onClose={onClose} size="lg">
      {report.kind === "Z" && !alreadyPrinted && <p className="mb-3 flex items-center gap-2 text-sm text-success font-semibold"><CheckCircle2 className="w-4 h-4" /> {t("Shift closed. Print the Z report and give it to your manager with the cash in the drawer.")}</p>}
      <p className="text-sm text-muted-foreground break-all">{shift.id}</p>
      <p className="mt-2 text-sm">{t("Cashier")}: {shift.cashier_name}{shift.witness_name ? <><br />{t("Receiver")}: {shift.witness_name}</> : null}</p>
      <div className="mt-4"><Sections report={report} /></div>
      {report.notes && <p className="mt-3 text-sm rounded-lg bg-muted/50 p-3">{report.notes}</p>}
      <div className="mt-4 flex gap-2">
        <Button variant="outline" onClick={onClose} className="flex-1 h-11">{t("Done")}</Button>
        <Button onClick={() => { printShiftReport(report, store, printed); setPrinted(true); }} className="flex-1 h-11"><Printer className="w-4 h-4 mr-2" /> {report.kind === "Z" ? (printed ? t("Print Z report again (COPY)") : t("Print Z report")) : printed ? t("Print again (COPY)") : t("Print report")}</Button>
      </div>
    </Modal>
  );
}

/** When more than one shift of mine is open (left over from before shifts followed the cashier), say so and let me pick. */
export function OpenShiftsNotice({ children }: { children?: ReactNode }) {
  const { t } = useT();
  const { myOpenShifts, activeShift, selectShift } = useStore();
  if (myOpenShifts.length < 2) return null;
  return (
    <div className="mb-4 rounded-2xl border border-warning/40 bg-warning/10 p-4">
      <div className="flex items-start gap-2"><AlertTriangle className="w-5 h-5 text-warning-foreground shrink-0 mt-0.5" /><div><div className="font-bold text-sm">{t("You have more than one open shift")}</div><p className="text-xs text-muted-foreground">{t("Close the ones you do not need. Pick one to work on it here.")}</p></div></div>
      <ul className="mt-3 space-y-2 max-h-64 overflow-y-auto">
        {myOpenShifts.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-background border px-3 py-2 text-sm">
            <div className="min-w-0"><div className="font-semibold truncate">{new Date(s.opened_at).toLocaleString()}{s.opened_on ? ` · ${s.opened_on}` : ""}</div><div className="text-xs text-muted-foreground font-mono truncate">{s.id}</div></div>
            {activeShift?.id === s.id ? <span className="text-xs font-semibold text-success shrink-0">{t("Working on this")}</span> : <Button size="sm" variant="outline" className="h-9 shrink-0" onClick={() => selectShift(s.id)}>{t("Work on this")}</Button>}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
