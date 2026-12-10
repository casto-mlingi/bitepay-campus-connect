import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export const SELLER_NAME = "Computerized Africa Company Limited";
export const linkClass = "font-medium text-primary hover:underline";

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export function LegalContact() {
  return (
    <p>
      {SELLER_NAME} — WhatsApp{" "}
      <a href="https://wa.me/qr/ZEMXKSGCS52ZG1" target="_blank" rel="noreferrer" className={linkClass}>+255 765 03 5656</a>.
    </p>
  );
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-2xl px-4 py-8">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to BitePay
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Last updated: {updated}</p>
        <div className="mt-8 space-y-8">{children}</div>
        <nav className="mt-10 flex flex-wrap gap-4 border-t pt-4 text-sm">
          <Link to="/terms" className={linkClass}>Terms &amp; Conditions</Link>
          <Link to="/refund" className={linkClass}>Refund Policy</Link>
          <Link to="/privacy" className={linkClass}>Privacy Policy</Link>
        </nav>
      </div>
    </div>
  );
}
