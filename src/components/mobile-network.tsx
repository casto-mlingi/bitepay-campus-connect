import { LIPA_PROVIDERS } from "@/lib/lipa-numbers";

const NETWORKS = [...Object.values(LIPA_PROVIDERS), "Bank / card"];

/** The channel name for a network the SMS reader recognised ("mpesa", "airtel"...), or "" when it is not one we know. */
export function channelFromProvider(provider?: string): string {
  return provider && provider in LIPA_PROVIDERS ? LIPA_PROVIDERS[provider as keyof typeof LIPA_PROVIDERS] : "";
}

/** Which network the customer paid through, so the money is counted in that account (M-Pesa, Mixx, Airtel...). Blank means "other mobile money". */
export function MobileNetworkSelect({ value, onChange, className = "" }: { value: string; onChange: (channel: string) => void; className?: string }) {
  return (
    <label className={`block text-sm font-medium ${className}`}>Which network was it?
      <select aria-label="Mobile money network" value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full h-11 border rounded-md bg-background px-2 text-sm">
        <option value="">Not sure / other</option>
        {NETWORKS.map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}
