import { useStore } from "@/lib/store";
import { useExpiry } from "@/lib/use-expiry";
import { Button } from "@/components/ui/button";

export function ExpiryPanel() {
  const { can, wasteStock } = useStore();
  const soon = new Date(Date.now() + 7 * 86_400_000).toLocaleDateString("en-CA");
  const rows = [...useExpiry()].filter(([, v]) => v.expired > 0 || (v.next && v.next <= soon));
  if (!rows.length) return null;
  return (
    <div className="mt-4 border rounded-xl p-3 space-y-2">
      <h3 className="font-semibold">Expired and expiring within 7 days</h3>
      {rows.map(([id, v]) => (
        <div key={id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{v.name}: {v.expired > 0 ? <b className="text-destructive">{v.expired} expired</b> : `next expiry ${v.next}`}</span>
          {v.expired > 0 && can("grn.receive") && <Button size="sm" variant="outline" onClick={() => { if (window.confirm(`Remove ${v.expired} expired ${v.name} from stock?`)) wasteStock(id, v.expired, "Expired"); }}>Record as expired</Button>}
        </div>
      ))}
    </div>
  );
}
