import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { hasRooms } from "@/lib/hotel";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { GuestRegisterForm } from "@/components/hotel/guest-register-form";

export const Route = createFileRoute("/guest-register")({
  component: GuestKiosk,
  head: () => ({ meta: [
    { title: "Guest check-in — BitePay" },
    { name: "description", content: "Guests type their name and scan their ID or passport to check in." },
    { property: "og:title", content: "Guest check-in — BitePay" },
    { property: "og:description", content: "Self check-in with ID or passport scan." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

/** Reception tablet kiosk: guests self-register; check-out stays with the cashier. */
function GuestKiosk() {
  const { currentUser, sessionReady, store } = useStore();
  const navigate = useNavigate();
  useEffect(() => { if (sessionReady && (!currentUser || currentUser.role !== "staff")) navigate({ to: "/" }); }, [currentUser, sessionReady, navigate]);
  if (!currentUser || currentUser.role !== "staff") return null;
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-surface">
        <div className="max-w-3xl mx-auto px-3 sm:px-4 min-h-16 py-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
          <Link to="/hotel" search={{ tab: "rooms" }} aria-label="Back to staff" className="p-2 rounded-lg hover:bg-muted"><ArrowLeft className="w-5 h-5" /></Link>
          <div className="flex items-center gap-2 min-w-0"><BrandLogo className="w-8 h-8 shrink-0" /><span className="font-bold truncate">{store?.name ?? "Hotel"} · Guest check-in</span></div>
          <LanguageSwitcher />
        </div>
      </header>
      <main className="max-w-3xl mx-auto min-w-0 px-3 sm:px-4 py-6 sm:py-10">
        {!hasRooms(store?.business_type) ? <p className="text-muted-foreground">Guest check-in is available for hotels only.</p> : <>
          <h1 className="text-2xl sm:text-3xl font-bold mb-1">Welcome</h1>
          <p className="text-muted-foreground mb-6">Type your name or scan your ID to fill your details, then tap Check in.</p>
          <section className="border-t pt-5"><GuestRegisterForm selfService /></section>
        </>}
      </main>
    </div>
  );
}
