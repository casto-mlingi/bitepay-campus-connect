import { ShoppingCart } from "lucide-react";
import whiteLogo from "@/assets/bitepay-logo-white.png";
import orangeLogo from "@/assets/bitepay-logo-orange.png";
import { useStore } from "@/lib/store";
import { isRetail } from "@/lib/business-rules";

/** The client's own logo wins; shops without one get a cart, food businesses keep BitePay. */
export function BrandLogo({ className = "w-8 h-8", variant = "standard" }: { className?: string; variant?: "standard" | "on-orange" }) {
  const { store } = useStore();
  if (store?.receipt_logo) return <img src={store.receipt_logo} alt={store.name} width={64} height={64} className={`rounded-lg object-contain bg-white shrink-0 ${className}`} />;
  if (isRetail(store?.business_type)) return <span role="img" aria-label="BitePay" className={`rounded-lg bg-primary text-primary-foreground grid place-items-center shrink-0 ${className}`}><ShoppingCart className="w-2/3 h-2/3" /></span>;
  return <img src={variant === "on-orange" ? orangeLogo : whiteLogo} alt="BitePay" width={64} height={64} className={`rounded-lg object-contain shrink-0 ${className}`} />;
}
