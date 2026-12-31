import { useStore } from "@/lib/store";
import { shortfall, treasuryOf, type AccountId } from "@/lib/accounts";

const tzs = (n: number) => `TZS ${Math.round(n).toLocaleString("en-US")}`;

/** Why this payment cannot come from this account right now (null when it can). Forms use it to disable their button. */
export function useShortfall(account: AccountId, amount: number): string | null {
  const { accounts } = useStore();
  return amount > 0 ? shortfall(treasuryOf(accounts), account, amount) : null;
}

/**
 * Pick the account money leaves from (or arrives in): cash, bank, or a mobile money network, each with its balance.
 * When `amount` is given and the account has less, it says so in red; the store refuses the payment too.
 */
export function AccountSelect({ value, onChange, amount = 0, label = "Pay from", className = "", only }: {
  value: AccountId; onChange: (id: AccountId) => void; amount?: number; label?: string; className?: string; only?: AccountId[];
}) {
  const { accounts } = useStore();
  const lack = useShortfall(value, amount);
  const list = only ? accounts.filter((a) => only.includes(a.id)) : accounts;
  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <select aria-label={label} className="h-10 border rounded-md bg-background px-2 text-sm" value={value} onChange={(e) => onChange(e.target.value as AccountId)}>
        {list.map((a) => <option key={a.id} value={a.id}>{a.label} · {tzs(a.balance)}</option>)}
      </select>
      {lack && <span role="alert" className="max-w-xs text-xs text-destructive">{lack}</span>}
    </span>
  );
}
