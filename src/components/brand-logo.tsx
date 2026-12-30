import markLogo from "@/assets/bytepay-mark.png";
import tileLogo from "@/assets/bytepay-logo-on-orange.png";
import { useStore } from "@/lib/store";

/** The client's own logo wins; every other business gets the BytePay mark. */
export function BrandLogo({ className = "w-8 h-8", variant = "standard" }: { className?: string; variant?: "standard" | "on-orange" }) {
  const { store } = useStore();
  if (store?.receipt_logo) return <img src={store.receipt_logo} alt={store.name} width={64} height={64} className={`rounded-lg object-contain bg-white shrink-0 ${className}`} />;
  return <img src={variant === "on-orange" ? tileLogo : markLogo} alt="BytePay" width={64} height={64} className={`rounded-lg object-contain shrink-0 ${className}`} />;
}
