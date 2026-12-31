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
import { useT } from "@/lib/i18n";
import { storeFeatures } from "@/lib/store-modules";
import { vatActive } from "@/lib/vat";
import { validHandover } from "@/lib/shift-controls";
import { unresolvedLosses } from "@/lib/staff-debts";
import { buildShiftReport, reportMoney, type ShiftReport, type ReportLine } from "@/lib/shift-report";
import { printShiftReport } from "@/lib/shift-report-print";

export function lossText(l: ShiftStockLine) {
  const amt = formatTZS(l.loss_amount ?? 0);
  if (l.disposition === "spoilage") return `Written off as spoilage (${amt})${l.reason ? ` · ${l.reason}` : ""}${l.approved_by ? ` · approved by ${l.approved_by}` : ""}`;
  return `Charged ${(l.charges ?? []).map((c) => `${c.name} ${formatTZS(c.amount)}`).join(", ")} at ${l.basis === "cost" ? "cost" : "selling"} price${l.approved_by ? ` · approved by ${l.approved_by}` : ""}`;
}

/** The report of one shift, worked out from what this device holds. X while the shift is open, Z once it is closed. */
export function useShiftReport() {
  const { orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords, store, bank, can } = useStore();
  // Only people who may see the finances get the bank balance on the paper.
  const bankBalance = can("finance.view") ? bank : undefined;
  return useMemo(() => {
    const features = { delivery: storeFeatures(store).onlineOrders, wallets: storeFeatures(store).prepaidWallet, vat: vatActive(store) };
    const data = { orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords };
    return (shift: Shift): ShiftReport => buildShiftReport(shift, data, features, { describeLoss: lossText, bankBalance });
  }, [orders, transactions, purchases, expenses, vendorPayments, fundTransfers, riderHandovers, returnRecords, store, bankBalance]);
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
      {report.warning && (
        <div role="alert" className="mt-3 rounded-xl border border-warning/40 bg-warning/10 p-3 flex items-start gap-2">
          <AlertTriangle className="w-5 h-5 text-warning-foreground shrink-0 mt-0.5" />
          <div className="text-sm"><div className="font-bold">{t("This shift has been open for")} {days} {t(days === 1 ? "day" : "days")}</div><p className="text-xs text-muted-foreground">{t("It is probably an old shift that was never closed, so today's report starts from the wrong day. Close it with Close shift, then open a new shift for today.")}</p></div>
        </div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-muted/50 p-3"><div className="text-xs text-muted-foreground">{t("Net sales")}</div><div className="text-xl font-bold tabular-nums">{formatTZS(net)}</div><div className="text-xs text-muted-foreground">{count}</div></div>
        <div className="rounded-xl bg-muted/50 p-3"><div className="text-xs text-muted-foreground">{t("Cash expected in drawer")}</div><div className="text-xl font-bold tabular-nums">{formatTZS(report.expectedCash)}</div></div>
      </div>
      <details className="mt-3 text-sm rounded-xl border bg-background px-3 py-2">
        <summary className="cursor-pointer font-semibold">{t("X report or Z report? What is the difference?")}</summary>
        <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground list-disc pl-4">
          <li><b className="text-foreground">{t("X report")}</b>: {t("a check you can print any time. The shift stays open and nothing is closed.")}</li>
          <li><b className="text-foreground">{t("Z report")}</b>: {t("the final report of the shift. It prints when you close the shift, with the counted cash, the difference and the receiver's name.")}</li>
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
    const r = recordShiftPayment({ category, amount, description: note, payment_method: method, approver_id: approver || undefined, approver_pin: pin || undefined });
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
          {tooMuch && amount > 0 && <p className="text-xs text-destructive">{t(tooMuchText)}</p>}
          {!(tooMuch && amount > 0) && blocker && <p className="text-xs text-warning-foreground bg-warning/15 rounded-lg px-3 py-2">{t(blocker)}</p>}
          {msg && <p className={`text-sm font-semibold rounded-lg px-3 py-2 ${msg.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{msg.text}</p>}
          <Button type="button" onClick={record} disabled={amount <= 0 || !!blocker || tooMuch} className="w-full h-11">{t("Record payment")}</Button>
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

/** One short form: count the cash, say who receives it, press one button. */
export function CloseShiftCard({ shift, onClosed, onToast, onLossNeeded }: { shift: Shift; onClosed: (closed: Shift, printed: boolean) => void; onToast: (m: string) => void; onLossNeeded: () => void }) {
  const { t } = useT();
  const { profiles, currentUser, closeShift, isOnline, store } = useStore();
  const make = useShiftReport();
  const live = make(shift);
  const expectedCash = live.expectedCash, expectedMobile = live.expectedMobile;
  const needsMobile = expectedMobile !== 0;
  const [cash, setCash] = useState(0);
  const [mobile, setMobile] = useState(0);
  const [floatTouched, setFloatTouched] = useState(false);
  const [floatValue, setFloatValue] = useState(0);
  const [witness, setWitness] = useState("");
  const [pin, setPin] = useState("");
  const [note, setNote] = useState("");
  const [print, setPrint] = useState(readPrintPref);
  const [closing, setClosing] = useState(false);
  // The float goes back as it was at the start, as far as the counted cash allows. The rest goes to the safe.
  const retained = Math.max(0, Math.min(cash, floatTouched ? floatValue : shift.opening_float));
  const drop = cash - retained;
  const mobileCounted = needsMobile ? mobile : 0;
  const diff = cash - expectedCash;
  const receivers = profiles.filter((p) => p.role === "staff" && !p.disabled && p.id !== currentUser?.id && p.staff_role !== "waiter" && p.staff_pin);
  const need = !isOnline ? "You are offline — connect to the internet to close the shift." : !witness ? "Choose who is receiving the cash." : !pin ? "Enter the receiver's staff PIN." : !validHandover(cash, retained, drop, mobileCounted) ? "Check the amounts — they must be whole positive numbers." : "";

  const close = async () => {
    if (unresolvedLosses(shift.stock_counts ?? []).length > 0) { onLossNeeded(); return; }
    setClosing(true);
    try {
      const closed = await closeShift({ counted_cash: cash, counted_mobile: mobileCounted, retained_float: retained, cash_drop: drop, witness_id: witness, witness_pin: pin, notes: note.trim() || undefined });
      savePrintPref(print);
      setPin(""); setNote("");
      const printed = print ? printShiftReport(make(closed), store) : false;
      onClosed(closed, printed);
    } catch (e) { onToast(e instanceof Error ? e.message : "Could not confirm handover"); }
    finally { setClosing(false); }
  };

  return (
    <aside className="bg-surface border rounded-2xl p-4 sm:p-5 h-fit">
      <h2 className="font-bold text-lg flex items-center gap-2"><Square className="w-5 h-5 text-primary" /> {t("Close shift")}</h2>
      <div className="mt-4 space-y-3">
        <label className="block">
          <span className="text-xs text-muted-foreground">{t("Cash counted in drawer (TZS)")}</span>
          <span className="block text-sm font-semibold">{t("System expects")}: {formatTZS(expectedCash)}</span>
          <Input aria-label="Counted cash" type="number" inputMode="numeric" min={0} value={cash || ""} onChange={(e) => setCash(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1 h-12 text-lg" />
        </label>
        {cash > 0 && (
          <p className={`text-sm font-semibold rounded-lg px-3 py-2 ${diff === 0 ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
            {diff === 0 ? t("Cash is correct") : diff < 0 ? `${t("Short")}: ${formatTZS(-diff)}` : `${t("Over")}: ${formatTZS(diff)}`}
          </p>
        )}
        {needsMobile && (
          <div className="block">
            <label htmlFor="counted-mobile" className="text-xs text-muted-foreground">{t("Mobile money counted (TZS)")}</label>
            <div className="flex items-center justify-between text-sm font-semibold"><span>{t("System expects")}: {formatTZS(expectedMobile)}</span><button type="button" className="text-xs font-semibold text-primary underline min-h-8 px-1" onClick={() => setMobile(Math.max(0, expectedMobile))}>{t("Same as system")}</button></div>
            <Input id="counted-mobile" aria-label="Counted mobile money" type="number" inputMode="numeric" min={0} value={mobile || ""} onChange={(e) => setMobile(Math.max(0, Math.floor(Number(e.target.value) || 0)))} className="mt-1" />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="text-xs text-muted-foreground">{t("Float left in drawer")}</span><Input aria-label="Float left in drawer" type="number" inputMode="numeric" min={0} value={cash ? retained : ""} onChange={(e) => { setFloatTouched(true); setFloatValue(Math.max(0, Math.floor(Number(e.target.value) || 0))); }} className="mt-1" /></label>
          <div className="block"><span className="text-xs text-muted-foreground">{t("To manager / safe")}</span><div className="mt-1 h-9 flex items-center px-3 rounded-md border bg-muted/40 text-sm font-semibold tabular-nums">{cash ? formatTZS(drop) : "—"}</div></div>
        </div>
        <label className="block"><span className="text-xs text-muted-foreground">{t("Receiving cashier or manager")}</span><select aria-label="Handover witness" className="w-full min-h-12 rounded-lg border bg-background px-3 text-sm" value={witness} onChange={(e) => setWitness(e.target.value)}><option value="">{t("Select staff member")}</option>{receivers.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
        <label className="block"><span className="text-xs text-muted-foreground">{t("Receiver’s staff PIN")}</span><Input aria-label="Receiver staff PIN" type="password" autoComplete="off" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} className="mt-1 h-11" /></label>
        <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">{t("Add a note")}</summary><textarea aria-label="Shift note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-2 w-full px-3 py-2 rounded-lg border bg-background text-sm" placeholder={t("Explain a difference if there is one…")} /></details>
        <label className="flex items-center gap-2 text-sm min-h-9"><input type="checkbox" className="w-4 h-4 accent-primary" checked={print} onChange={(e) => setPrint(e.target.checked)} /> {t("Print the Z report after closing")}</label>
      </div>
      {!closing && need && cash > 0 && <p className="mt-3 text-xs text-warning-foreground bg-warning/15 rounded-lg px-3 py-2">{t(need)}</p>}
      <Button onClick={close} disabled={closing || !!need} variant="destructive" className="w-full mt-4 h-12">
        <Square className="w-4 h-4 mr-2" /> {closing ? t("Confirming…") : print ? t("Close shift & print Z report") : t("Close shift")}
      </Button>
    </aside>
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
      {report.kind === "Z" && !alreadyPrinted && <p className="mb-3 flex items-center gap-2 text-sm text-success font-semibold"><CheckCircle2 className="w-4 h-4" /> {t("Shift closed. Print the report and hand it over with the cash.")}</p>}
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
