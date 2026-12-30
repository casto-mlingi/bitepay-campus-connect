import * as React from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The one pop-up frame for forms, cards and lists.
 *
 * On a phone (below the `sm` breakpoint) it fills the whole screen: a slim top bar with the
 * title on the left and a round X on the right, and the content scrolls underneath it.
 * From `sm` up it is a normal centred card with a backdrop.
 *
 * Tiny confirmations (a PIN, "are you sure") should not use this; they stay small.
 */

const Z: Record<number, string> = {
  50: "z-50",
  60: "z-[60]",
  70: "z-[70]",
  80: "z-[80]",
};

const WIDTH: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-2xl",
};

export type ModalProps = {
  onClose: () => void;
  /** Shown in the top bar. Also used as the accessible name. */
  title?: React.ReactNode;
  /** Accessible name when `title` is not plain text. */
  label?: string;
  /** Small icon shown before the title. */
  icon?: React.ReactNode;
  /** Extra controls shown in the top bar, just before the X. */
  actions?: React.ReactNode;
  /** Width of the card from `sm` up. Phones are always full screen. */
  size?: "sm" | "md" | "lg" | "xl";
  /** Stacking layer, for a pop-up that opens on top of another one. */
  z?: 50 | 60 | 70 | 80;
  /** Tapping the dark area around the card closes it (cards only; phones have none). */
  dismissOnBackdrop?: boolean;
  /** Extra classes for the scrolling content area. */
  className?: string;
  children: React.ReactNode;
};

export function Modal({
  onClose,
  title,
  label,
  icon,
  actions,
  size = "md",
  z = 50,
  dismissOnBackdrop = true,
  className,
  children,
}: ModalProps) {
  const panel = React.useRef<HTMLDivElement>(null);

  // Put the focus inside, unless a field in the pop-up already took it (autoFocus).
  React.useEffect(() => {
    const el = panel.current;
    if (el && !el.contains(document.activeElement)) el.focus();
  }, []);

  const name = label ?? (typeof title === "string" ? title : undefined);

  return (
    <div
      className={cn("fixed inset-0 sm:grid sm:place-items-center sm:bg-black/50 sm:p-4", Z[z])}
      onClick={dismissOnBackdrop ? onClose : undefined}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "flex h-dvh w-full flex-col bg-background outline-none sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl sm:shadow-xl",
          WIDTH[size],
        )}
      >
        <header className="flex shrink-0 items-center gap-2 border-b px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:border-b-0 sm:px-5 sm:pb-0 sm:pt-4">
          {icon ? <span className="shrink-0 text-primary">{icon}</span> : null}
          <h2 className="min-w-0 flex-1 truncate text-base font-bold sm:text-lg">{title}</h2>
          {actions}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-muted text-foreground hover:bg-muted/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-5 sm:pb-5",
            className,
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
