import { useState } from "react";
import { ArrowLeftRight, Banknote, Landmark, PencilLine, Smartphone, AlertTriangle, History } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { ACCOUNT_LABEL, isMobile, negativeAccounts, treasuryOf, type AccountId } from "@/lib/accounts";
import { AccountSelect, useShortfall } from "@/components/account-select";
import { Modal } from "@/components/ui/modal";

const REASONS = ["Opening balance", "Bank statement check", "Mobile money statement", "Cash count", "Correction"];
const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Every money account (cash, bank, each mobile money network) with its balance, a way for a supervisor or the owner
 * to set the real balance, move money between accounts, and the log of every balance anyone has set.
 */
export function AccountsPanel() {
  const { accounts, balanceAdjustments, hasStaffRole } = useStore();
  const canSet = hasStaffRole("supervisor");
  const [setting, setSetting] = useState<AccountId | null>(null);
  const [moving, setMoving] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const negative = negativeAccounts(treasuryOf(accounts));
  const total = accounts.reduce((n, a) => n + a.balance, 0);
  return (
    <section className="bg-surface border rounded-2xl p-4 sm:p-5 mb-4" aria-label="Money accounts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-lg">Money accounts</h2>
          <p className="text-xs text-muted-foreground">Payments to suppliers, expenses and salaries come out of one of these and are blocked when it does not have enough.</p>
        </div>
        {canSet && (
          <button type="button" onClick={() => setMoving(true)} className="inline-flex items-center gap-2 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90">
            <ArrowLeftRight className="w-4 h-4" /> Move money
          </button>
        )}
      </div>

      {negative.length > 0 && (
        <p role="alert" className="mt-3 flex gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{negative.map((a) => a.label).join(", ")} {negative.length === 1 ? "is" : "are"} below zero. {canSet ? "Set the real balance to clear it." : "Ask a supervisor or the owner to set the real balance."}</span>
        </p>
      )}
      {balanceAdjustments.length === 0 && canSet && (
        <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          Mobile money accounts start at TZS 0, and Bank may still include mobile money received before this update. Set each account to its real balance once; after that every payment keeps it up to date.
        </p>
      )}

      <ul className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-3">
        {accounts.map((a) => (
          <li key={a.id} className={`rounded-xl border p-3 ${a.balance < 0 ? "border-destructive/50 bg-destructive/5" : "bg-background"}`}>
            <div className="flex items-center gap-2 text-sm font-semibold">
              {a.id === "cash" ? <Banknote className="w-4 h-4 text-primary" /> : a.id === "bank" ? <Landmark className="w-4 h-4 text-emerald-600" /> : <Smartphone className="w-4 h-4 text-sky-600" />}
              {a.label}
            </div>
            <div className={`mt-1 text-xl font-bold tabular-nums ${a.balance < 0 ? "text-destructive" : ""}`}>{formatTZS(a.balance)}</div>
            {canSet && <button type="button" onClick={() => setSetting(a.id)} className="mt-2 inline-flex items-center gap-1 min-h-9 px-3 rounded-lg border text-xs font-semibold hover:bg-muted" aria-label={`Set balance of ${a.label}`}><PencilLine className="w-3.5 h-3.5" /> Set balance</button>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">All accounts together: <b className="text-foreground">{formatTZS(total)}</b></p>

      <button type="button" onClick={() => setLogOpen((o) => !o)} aria-expanded={logOpen} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary">
        <History className="w-4 h-4" /> Balances set by hand ({balanceAdjustments.length})
      </button>
      {logOpen && <AdjustmentLog />}

      {setting && <SetBalanceModal account={setting} onClose={() => setSetting(null)} />}
      {moving && <MoveMoneyModal onClose={() => setMoving(false)} />}
    </section>
  );
}

function AdjustmentLog() {
  const { balanceAdjustments } = useStore();
  const [shown, setShown] = useState(20);
  if (!balanceAdjustments.length) return <p className="mt-2 text-sm text-muted-foreground">Nobody has set a balance by hand yet.</p>;
  return (
    <div className="mt-2">
      <ul className="divide-y rounded-xl border bg-background">
        {balanceAdjustments.slice(0, shown).map((r) => {
          const diff = r.after - r.before;
          return (
            <li key={r.id} className="px-3 py-2 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{ACCOUNT_LABEL[r.account]}</span>
                <span className="tabular-nums">{formatTZS(r.before)} → <b>{formatTZS(r.after)}</b> <span className={diff < 0 ? "text-destructive" : "text-emerald-600"}>({diff > 0 ? "+" : "−"}{formatTZS(Math.abs(diff))})</span></span>
              </div>
              <div className="text-xs text-muted-foreground">{r.reason} · {r.by_name} · {when(r.created_at)}</div>
            </li>
          );
        })}
      </ul>
      {balanceAdjustments.length > shown && <button type="button" onClick={() => setShown(shown + 20)} className="mt-2 text-sm font-semibold text-primary">Show more</button>}
    </div>
  );
}

function SetBalanceModal({ account, onClose }: { account: AccountId; onClose: () => void }) {
  const { accounts, setAccountBalance } = useStore();
  const current = accounts.find((a) => a.id === account)?.balance ?? 0;
  const [amount, setAmount] = useState(String(current));
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const n = Math.round(Number(amount));
  const valid = amount.trim() !== "" && Number.isFinite(n) && n >= 0;
  const diff = valid ? n - current : 0;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = setAccountBalance(account, n, reason);
    if (res.ok) onClose(); else setErr(res.reason);
  };
  return (
    <Modal title={`Set balance: ${ACCOUNT_LABEL[account]}`} icon={<PencilLine className="w-5 h-5" />} onClose={onClose} size="md">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {isMobile(account) ? "Type what this mobile money account really holds now (check the app or the statement)." : account === "bank" ? "Type what the bank account really holds now (check the statement)." : "Type the cash you really counted."}
          {" "}The books follow your number, and who set it and why is recorded. The owner is told when a supervisor does it.
        </p>
        <div className="rounded-lg bg-muted px-3 py-2 text-sm">Balance now: <b className={current < 0 ? "text-destructive" : ""}>{formatTZS(current)}</b></div>
        <label className="block text-sm font-medium">New balance (TZS)
          <input inputMode="numeric" autoFocus value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9]/g, "")); setErr(null); }} className="mt-1 w-full h-11 px-3 rounded-lg border bg-background font-mono" />
        </label>
        {valid && diff !== 0 && <p className="text-sm">Change: <b className={diff < 0 ? "text-destructive" : "text-emerald-600"}>{diff > 0 ? "+" : "−"}{formatTZS(Math.abs(diff))}</b></p>}
        <div>
          <label className="block text-sm font-medium" htmlFor="balance-reason">Why?</label>
          <input id="balance-reason" value={reason} onChange={(e) => { setReason(e.target.value); setErr(null); }} placeholder="e.g. Bank statement check" maxLength={200} className="mt-1 w-full h-11 px-3 rounded-lg border bg-background" />
          <div className="mt-2 flex flex-wrap gap-2">
            {REASONS.map((r) => <button key={r} type="button" onClick={() => { setReason(r); setErr(null); }} className={`min-h-9 px-3 rounded-full border text-xs font-semibold ${reason === r ? "bg-foreground text-background border-foreground" : "bg-background"}`}>{r}</button>)}
          </div>
        </div>
        {err && <p role="alert" className="text-sm font-semibold text-destructive">{err}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 min-h-11 rounded-xl border font-semibold text-sm">Cancel</button>
          <button disabled={!valid || diff === 0 || reason.trim().length < 3} className="flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-sm disabled:opacity-50">Save balance</button>
        </div>
      </form>
    </Modal>
  );
}

function MoveMoneyModal({ onClose }: { onClose: () => void }) {
  const { transferBetween } = useStore();
  const [from, setFrom] = useState<AccountId>("cash");
  const [to, setTo] = useState<AccountId>("bank");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const n = Math.round(Number(amount) || 0);
  const lack = useShortfall(from, n);
  const same = from === to;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = transferBetween(from, to, n);
    if (res.ok) onClose(); else setErr(res.reason);
  };
  return (
    <Modal title="Move money between accounts" icon={<ArrowLeftRight className="w-5 h-5" />} onClose={onClose} size="md">
      <form onSubmit={submit} className="space-y-4">
        <div className="text-sm font-medium">From<AccountSelect value={from} onChange={(v) => { setFrom(v); setErr(null); }} label="From" className="mt-1 w-full" /></div>
        <div className="text-sm font-medium">To<AccountSelect value={to} onChange={(v) => { setTo(v); setErr(null); }} label="To" className="mt-1 w-full" /></div>
        {same && <p role="alert" className="text-xs text-destructive">Choose two different accounts.</p>}
        <label className="block text-sm font-medium">Amount (TZS)
          <input inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9]/g, "")); setErr(null); }} placeholder="0" className="mt-1 w-full h-11 px-3 rounded-lg border bg-background font-mono" />
        </label>
        {lack && <p role="alert" className="text-xs text-destructive">{lack}</p>}
        {err && <p role="alert" className="text-sm font-semibold text-destructive">{err}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 min-h-11 rounded-xl border font-semibold text-sm">Cancel</button>
          <button disabled={n <= 0 || same || !!lack} className="flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold text-sm disabled:opacity-50">Move {n > 0 ? formatTZS(n) : "money"}</button>
        </div>
      </form>
    </Modal>
  );
}
