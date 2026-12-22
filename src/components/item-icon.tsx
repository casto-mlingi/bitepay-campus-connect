import { ShoppingCart } from "lucide-react";
import { useStore } from "@/lib/store";
import { isRetail } from "@/lib/business-rules";

/** Placeholder for an item without a picture: shops show a cart instead of the plate. */
export function ItemIcon({ emoji }: { emoji?: string }) {
  const { store } = useStore();
  if (isRetail(store?.business_type) && (!emoji || emoji.startsWith("🍽"))) return <ShoppingCart aria-hidden className="inline w-[1em] h-[1em]" />;
  return <>{emoji}</>;
}
