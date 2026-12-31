import { APP_VERSION } from "@/lib/app-version";
import { BrandLogo } from "@/components/brand-logo";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChefHat, ArrowRight, Loader2, Eye, EyeOff, Store as StoreIcon, User, ShieldCheck, LifeBuoy, ArrowLeft } from "lucide-react";
import { useStore, formatTZS } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({ meta: [
    { title: "Sign in — BytePay" },
    { name: "description", content: "Sign in to your BytePay wallet or staff console." },
    { property: "og:title", content: "Sign in — BytePay" },
    { property: "og:description", content: "Access your BytePay customer wallet or staff console." },
  
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },] }),
});

type Tab = "customer" | "staff";

function LoginPage() {
  const { login, signup, hasOwner, store, stores, canteenGroups, cart, cartTotal, changeOwnPassword } = useStore();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("customer");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [signupStoreId, setSignupStoreId] = useState<string>("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  // While the server is being asked: show it, and say so when the connection is slow.
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"checking" | "downloading">("checking");
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) { setSlow(false); return; }
    const t = window.setTimeout(() => setSlow(true), 6000);
    return () => window.clearTimeout(t);
  }, [busy]);
  // First sign-in: the counter-issued password must be replaced before continuing.
  const [mustChange, setMustChange] = useState<{ id: string; name: string } | null>(null);
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");

  /** Where a signed-in customer lands: cart → top-up if short, else dashboard. */
  const customerLanding = (walletBalance: number) => {
    if (cart.length === 0) return "/dashboard" as const;
    return walletBalance < cartTotal ? ("/topup" as const) : ("/cart" as const);
  };


  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setStage("checking");
    try { await run(); } finally { setBusy(false); }
  };

  const run = async () => {
    setError("");
    if (tab === "staff") {
      let u;
      try { u = await login(phone, password, setStage); } catch (e) { return setError(e instanceof Error && /did not answer/.test(e.message) ? e.message : "Could not verify your account. Please retry when connected."); }
      if (!u) return setError("Invalid phone or password (or account disabled)");
      if (u.role !== "staff") return setError("This account is a customer account. Use the Customer tab.");
      navigate({ to: "/staff" });
      return;
    }
    if (mode === "login") {
      let u;
      try { u = await login(phone, password, setStage); } catch (e) { return setError(e instanceof Error && /did not answer/.test(e.message) ? e.message : "Could not verify your account. Please retry when connected."); }
      if (!u) return setError("Invalid phone or password");
      if (u.role !== "customer") return setError("This account is a staff account. Use the Staff tab.");
      if (u.must_change_password) { setMustChange({ id: u.id, name: u.full_name }); return; }
      navigate({ to: customerLanding(u.wallet_balance) });
    } else {
      if (!name || !phone || !password) return setError("All fields required");
      if (phone.replace(/\D/g, "").length < 9) return setError("Enter a valid WhatsApp number (e.g. 0712 345 678)");
      const targetStore = canteenGroups.length === 1 ? canteenGroups[0].orgId : signupStoreId;
      if (!targetStore) return setError("Choose which store to sign up for");
      const u = signup(name, phone, password, targetStore);
      if (!u) return setError("Phone already registered");
      navigate({ to: customerLanding(u.wallet_balance) });
    }
  };

  /** Ask the store on WhatsApp for a temporary password (the counter resets it). */
  const forgotPassword = () => {
    if (phone.replace(/\D/g, "").length < 9) return setError("Enter your registered WhatsApp number first, then tap Forgot password.");
    const contact = (store?.contact_phone ?? stores.find((s) => s.contact_phone)?.contact_phone ?? "").replace(/\D/g, "").replace(/^0/, "255");
    if (!contact) return setError("Store contact not available. Ask the counter to reset your password.");
    const msg = `Hello, I forgot my BytePay password. Please reset it and send me a temporary password on WhatsApp. My number: ${phone.trim()}`;
    window.open(`https://wa.me/${contact}?text=${encodeURIComponent(msg)}`, "_blank");
    setError("");
  };


  if (mustChange) {
    return (
      <div className="min-h-screen bg-background grid place-items-center px-5">
        <div className="w-full max-w-md bg-surface border rounded-3xl p-7 shadow-xl shadow-black/5">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary grid place-items-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold">Set your own password</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Hi {mustChange.name} — your account still uses the password the counter gave you. Choose a new one to continue.
          </p>
          <form
            className="mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError("");
              if (newPw !== newPw2) return setError("The two passwords don't match");
              const res = changeOwnPassword(newPw);
              if (!res.ok) return setError(res.reason);
              navigate({ to: cart.length > 0 ? "/cart" : "/dashboard" });
            }}
          >
            <div>
              <Label htmlFor="np" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">New password</Label>
              <Input id="np" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} className="mt-1.5 h-12 rounded-xl" />
            </div>
            <div>
              <Label htmlFor="np2" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Confirm password</Label>
              <Input id="np2" type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} className="mt-1.5 h-12 rounded-xl" />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full h-12 rounded-xl font-semibold">Save & continue</Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="relative bg-primary text-white pt-14 pb-20 px-6 rounded-b-[2.5rem] overflow-hidden">
        <Link to="/" className="absolute top-4 left-4 inline-flex items-center gap-1 text-white/85 hover:text-white text-sm font-medium">
          <ArrowLeft className="w-4 h-4" /> Home
        </Link>
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10" />
        <div className="absolute -left-16 top-24 w-40 h-40 rounded-full bg-white/10" />
        <div className="relative flex flex-col items-center text-center">
          <BrandLogo variant="on-orange" className="w-16 h-16 rounded-2xl mb-3" />
          <h1 className="text-3xl font-extrabold tracking-tight">BytePay</h1>
          <p className="mt-1.5 text-white/85 text-sm max-w-xs">Smart POS & prepaid customer wallets</p>
        </div>
      </div>

      <div className="flex-1 -mt-10 px-5 pb-8 relative z-10">
        <div className="max-w-md mx-auto bg-surface rounded-3xl shadow-xl shadow-black/5 p-5 sm:p-7 border">
          <div className="grid grid-cols-2 gap-1 bg-muted p-1 rounded-xl mb-5">
            <button
              onClick={() => { setTab("customer"); setError(""); }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold transition ${tab === "customer" ? "bg-white shadow text-foreground" : "text-muted-foreground"}`}
            >
              <User className="w-4 h-4" /> Customer
            </button>
            <button
              onClick={() => { setTab("staff"); setMode("login"); setError(""); }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-semibold transition ${tab === "staff" ? "bg-white shadow text-foreground" : "text-muted-foreground"}`}
            >
              <StoreIcon className="w-4 h-4" /> Staff
            </button>
          </div>

          {cart.length > 0 && tab === "customer" && (
            <div className="mb-4 rounded-xl bg-primary/10 text-primary p-3 text-sm">
              <p className="font-semibold">{cart.reduce((n, c) => n + c.qty, 0)} item(s) waiting · {formatTZS(cartTotal)}</p>
              <p className="text-xs">Sign in or create a wallet and we'll take you straight to checkout.</p>
            </div>
          )}
          <h2 className="text-xl font-bold">
            {tab === "staff" ? "Staff sign in" : mode === "login" ? "Welcome back 👋" : "Create your wallet"}
          </h2>
          <p className="text-muted-foreground text-sm mt-1">
            {tab === "staff" ? "Cashiers, supervisors and owners sign in here." : mode === "login" ? "Sign in to order and manage your wallet." : "Sign up in seconds — start ordering today."}
          </p>

          <form onSubmit={submit} className="mt-5 space-y-3">
            {tab === "customer" && mode === "signup" && (
              <>
                <div>
                  <Label htmlFor="name" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Full name</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" className="mt-1.5 h-12 rounded-xl" />
                </div>
                {canteenGroups.length > 1 && (
                  <div>
                    <Label htmlFor="store" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Choose your store</Label>
                    <select id="store" value={signupStoreId} onChange={(e) => setSignupStoreId(e.target.value)} className="mt-1.5 h-12 w-full rounded-xl border bg-background px-3 text-sm">
                      <option value="">Select a store…</option>
                      {canteenGroups.map((g) => (
                        <option key={g.orgId} value={g.orgId}>
                          {g.name}{g.canteens.length > 1 ? ` — ${g.canteens.length} branches` : g.canteens[0]?.location ? ` — ${g.canteens[0].location}` : ""}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      One wallet works at every branch in the business you select. You can shop at other stores later — each keeps its own balance.
                    </p>
                  </div>
                )}

              </>
            )}

            <div>
              <Label htmlFor="phone" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{mode === "signup" ? "WhatsApp number" : "Phone number"}</Label>
              <Input id="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" className="mt-1.5 h-12 rounded-xl" />
              {mode === "signup" && tab === "customer" && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">Use a valid WhatsApp number — password resets are sent there.</p>
              )}
            </div>
            <div>
              <Label htmlFor="pw" className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Password</Label>
              <div className="relative mt-1.5">
                <Input id="pw" type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="h-12 rounded-xl pr-11" />
                <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {mode === "login" && (
                <button type="button" onClick={forgotPassword} className="mt-2 text-xs font-semibold text-primary">Forgot password?</button>
              )}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy} className="w-full h-12 rounded-xl text-base font-semibold bg-primary hover:bg-primary/90">
              {busy ? <><Loader2 className="mr-2 w-4 h-4 animate-spin" /> {stage === "downloading" ? "Loading your shop data…" : "Signing in…"}</> : <>{tab === "customer" && mode === "signup" ? "Create account" : "Sign in"} <ArrowRight className="ml-2 w-4 h-4" /></>}
            </Button>
            {busy && slow && <p role="status" className="text-xs text-muted-foreground">{stage === "downloading" ? "Downloading your shop data. This can take a minute on a slow connection." : "Slow connection, still trying. If you have signed in on this phone before, it will open without internet in a few seconds."}</p>}
          </form>

          {tab === "customer" && (
            <div className="mt-4 text-center">
              <button
                onClick={() => setMode(mode === "login" ? "signup" : "login")}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                {mode === "login" ? (<>New here? <span className="text-primary font-semibold">Sign up</span></>) : (<>Already have an account? <span className="text-primary font-semibold">Sign in</span></>)}
              </button>
            </div>
          )}

          <div className="mt-6 pt-5 border-t space-y-2">
            <Button
              onClick={() => navigate({ to: "/setup" })}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              <StoreIcon className="w-4 h-4 mr-2" /> {hasOwner ? "Create a new store account" : "Create your store (first time)"}
            </Button>
            <p className="text-center text-[11px] text-muted-foreground">
              Any owner can register a new business on this device — data stays separate per store.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <Link to="/admin" className="flex items-center justify-center gap-1.5 h-10 rounded-xl border text-xs font-semibold hover:bg-muted">
                <ShieldCheck className="w-3.5 h-3.5" /> Admin console
              </Link>
              <Link to="/support" className="flex items-center justify-center gap-1.5 h-10 rounded-xl border text-xs font-semibold hover:bg-muted">
                <LifeBuoy className="w-3.5 h-3.5" /> Support
              </Link>
            </div>
          </div>
        </div>
        <p className="text-center text-xs text-muted-foreground mt-6">© BytePay — Smart POS & Business Management System</p>
        {APP_VERSION && <p className="text-center text-[10px] text-muted-foreground/70 mt-1 select-text">App version: {APP_VERSION}</p>}
      </div>
    </div>
  );
}
