import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { linePieces } from "@/lib/grn";
import { onHand, expiringSoon } from "@/lib/expiry";

/** Expiry position of every shop product that has dated deliveries. */
export function useExpiry() {
  const { products, goodsReceipts, store, availablePlates } = useStore();
  return useMemo(() => {
    const received = goodsReceipts.filter((g) => g.store_id === store?.id && g.status === "posted");
    return new Map(products.filter((p) => p.store_id === store?.id).flatMap((p) => {
      const batches = received.flatMap((g) => g.lines.filter((l) => l.item_id === p.id && l.expiry_date).map((l) => ({ item_id: p.id, expiry: l.expiry_date!, pieces: linePieces(l) })));
      const stock = availablePlates(p.id) ?? 0;
      return batches.length ? [[p.id, { name: p.name, ...onHand(stock, batches), soon: expiringSoon(stock, batches) }] as const] : [];
    }));
  }, [products, goodsReceipts, store?.id, availablePlates]);
}
