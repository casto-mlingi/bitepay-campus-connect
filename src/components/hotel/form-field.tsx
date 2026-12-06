import type { ReactNode } from "react";

/** Wrapping the control keeps its visible label associated without generated IDs. */
export function HotelField({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`block min-w-0 space-y-1.5 text-sm font-medium [&_input]:w-full [&_input]:min-w-0 [&_select]:w-full [&_select]:min-w-0 ${className}`}><span className="block text-muted-foreground">{label}</span>{children}</label>;
}
