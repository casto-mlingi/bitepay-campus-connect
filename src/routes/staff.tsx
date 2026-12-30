import { isRetail } from "@/lib/business-rules";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Paged } from "@/components/paged";
import { Clock, ChefHat, PackageCheck, CheckCircle2, MapPin, ShoppingBag, ArrowRight, Sparkles, Check, X } from "lucide-react";
import { useStore, formatTZS, type Order, type OrderStatus, type CustomDishRequest } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { ReceivablesCard } from "@/components/receivables-card";
import { StageChip, PayChip } from "@/components/delivery-badges";
import { deliveryStage } from "@/lib/delivery";
import { RefundRequests } from "@/components/refund-requests";
import { LaunchGuide } from "@/components/launch-guide";
import { SalesDashboard } from "@/components/sales-dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/staff")({
  component: StaffDashboard,
  head: () => ({ meta: [{ title: "Live Orders — BytePay Staff" }, { name: "description", content: "Kanban view of live orders for BytePay staff." }, { property: "og:title", content: "Live Orders — BytePay Staff" }, { property: "og:description", content: "Kanban view of live orders for BytePay staff." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
});

const columns: { key: OrderStatus; title: string; sub: string; icon: React.ReactNode; accent: string }[] = [
  { key: "new", title: "New Orders", sub: "Tap to accept", icon: <Clock className="w-4 h-4" />, accent: "border-t-primary" },
  { key: "in-progress", title: "In Progress", sub: "Being cooked", icon: <ChefHat className="w-4 h-4" />, accent: "border-t-amber-500" },
  { key: "ready", title: "Ready", sub: "Pickup / deliver", icon: <PackageCheck className="w-4 h-4" />, accent: "border-t-emerald-500" },
  { key: "completed", title: "Completed", sub: "Delivered", icon: <CheckCircle2 className="w-4 h-4" />, accent: "border-t-slate-400" },
];

const nextLabel: Record<OrderStatus, string | null> = {
  "new": "Start Preparing",
  "in-progress": "Mark Ready",
  "ready": "Mark Completed",
  "completed": null,
};

function StaffDashboard() {
  const { currentUser, sessionReady, orders, advanceOrder, tableAssignments, waiterTablesEnabled, store, can } = useStore();
  const navigate = useNavigate();
  const [toast, setToast] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const [activeCol, setActiveCol] = useState(0);
  const [mineOnly, setMineOnly] = useState(false);
  const visibleOrders = orders.filter((o) => !mineOnly || (o.waiter_id ?? o.cashier_id) === currentUser?.id);
  const jumpTo = (i: number) => {
    const el = boardRef.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  };

  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
    else if (currentUser && can("delivery.ride") && !can("pos.sell")) navigate({ to: "/deliveries" });
  }, [currentUser, navigate, can]);

  if (!currentUser || currentUser.role !== "staff") return null;

  if (isRetail(store?.business_type)) return <StaffShell active="orders"><LaunchGuide /><RefundRequests /><RetailSalesHome orders={orders} /></StaffShell>;
  return (
    <StaffShell active="orders">
      <LaunchGuide />
      <div className="flex items-end justify-between mb-4 md:mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Live Orders</h1>
          <p className="text-muted-foreground">Real-time board — advance orders as you cook.</p>
        </div>
        <div className="hidden sm:flex gap-4 text-sm">
          {columns.map((c) => (
            <div key={c.key} className="text-center">
              <div className="text-2xl font-bold">{orders.filter((o) => o.status === c.key).length}</div>
              <div className="text-xs text-muted-foreground">{c.title}</div>
            </div>
          ))}
        </div>
      </div>

      <ReceivablesCard />

      {waiterTablesEnabled && <section className="mb-4 border-y py-3">
        <h2 className="font-semibold mb-2">My assigned tables</h2>
        <div className="flex gap-2 flex-wrap">{tableAssignments.filter((t) => t.waiter_id === currentUser.id).map((t) => <span key={t.id} className="text-sm bg-muted px-3 py-2 rounded-md">{t.section} · Table {t.table_no}</span>)}</div>
        {!tableAssignments.some((t) => t.waiter_id === currentUser.id) && <p className="text-sm text-muted-foreground">No assigned tables</p>}
        <div className="flex gap-2 mt-3"><Button size="sm" variant={mineOnly ? "outline" : "default"} onClick={() => setMineOnly(false)}>All orders</Button><Button size="sm" variant={mineOnly ? "default" : "outline"} onClick={() => setMineOnly(true)}>My orders</Button></div>
      </section>}

      <RefundRequests />

      <CustomDishRequestsPanel />

      <div className="md:hidden sticky top-[104px] z-30 -mx-4 px-4 py-2 bg-background/95 backdrop-blur flex gap-1.5 overflow-x-auto">
        {columns.map((c, i) => (
          <button key={c.key} type="button" onClick={() => jumpTo(i)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold ${activeCol === i ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
            {c.title} · {orders.filter((o) => o.status === c.key).length}
          </button>
        ))}
      </div>
      <div
        ref={boardRef}
        onScroll={(e) => { const el = e.currentTarget; setActiveCol(Math.round(el.scrollLeft / Math.max(1, el.clientWidth * 0.88))); }}
        className="-mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 md:mx-0 md:px-0 md:grid md:grid-cols-2 xl:grid-cols-4 md:gap-4 md:overflow-visible"
      >
        {columns.map((col) => {
          const list = visibleOrders.filter((o) => o.status === col.key);
          return (
            <div key={col.key} className={`bg-surface rounded-2xl border border-t-4 ${col.accent} flex flex-col shrink-0 w-[88%] snap-start md:w-auto`}>
              <div className="p-4 border-b">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold">{col.icon}{col.title}</div>
                  <span className="text-xs bg-muted px-2 py-0.5 rounded-full font-semibold">{list.length}</span>
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">{col.sub}</div>
              </div>
              <div className="p-3 space-y-2 min-h-[240px]">
                {list.length === 0 && (
                  <div className="text-center text-xs text-muted-foreground py-10">Nothing here</div>
                )}
                {list.map((o) => (
                  <OrderCard key={o.id} order={o} nextLabel={nextLabel[o.status]} onAdvance={() => { const r = advanceOrder(o.id); if (!r.ok) { setToast(r.reason); setTimeout(() => setToast(""), 3200); } }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-rose-600 text-white px-4 py-2.5 rounded-xl shadow-xl text-sm font-semibold">{toast}</div>}
    </StaffShell>
  );
}

function OrderCard({ order, nextLabel, onAdvance }: { order: Order; nextLabel: string | null; onAdvance: () => void }) {
  const { setKitchenNote, requestRefund } = useStore();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(order.kitchen_note ?? "");
  const [message, setMessage] = useState("");
  const mins = Math.max(0, Math.round((Date.now() - order.created_at) / 60000));
  return (
    <div className="bg-background rounded-xl border p-3">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-bold break-words">{order.receipt_no ?? order.id}</div>
          <div className="text-xs text-muted-foreground">{order.customer_name}</div>
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="w-3 h-3" /> {mins}m
        </div>
      </div>
      <ul className="mt-2 space-y-0.5 text-sm">
        {order.items.map((i) => (
          <li key={i.product_id} className="flex justify-between">
            <span className="truncate"><span className="text-muted-foreground">{i.qty}×</span> {i.name}</span>
            <span className="text-muted-foreground">{formatTZS(i.price * i.qty)}</span>
          </li>
        ))}
      </ul>
      {order.table_no && <p className="mt-2 text-xs font-semibold text-primary">Table {order.table_no}{order.waiter_name && ` · ${order.waiter_name}`}</p>}
      {order.kitchen_note && <p className="mt-2 bg-muted rounded-md p-2 text-xs break-words">Kitchen / bar: {order.kitchen_note}</p>}
      {order.status !== "completed" && <Button size="sm" variant="ghost" onClick={() => { setNote(order.kitchen_note ?? ""); setEditing((v) => !v); }}>Kitchen / bar notes</Button>}
      {editing && <div className="space-y-2 mt-2"><Input aria-label={`Kitchen note ${order.id}`} value={note} onChange={(e) => setNote(e.target.value)} /><Button size="sm" onClick={() => { const r = setKitchenNote(order.id, note); if (r.ok) setEditing(false); else setMessage(r.reason); }}>Save note</Button></div>}
      {order.payment_status === "paid" && !order.reversed && !order.is_reversal && !order.refund_request && <Button size="sm" variant="ghost" onClick={() => {
        const reason = window.prompt("Reason for refund request?") ?? "";
        if (!reason.trim()) return;
        const r = requestRefund(order.id, reason);
        setMessage(r.ok ? "Awaiting manager approval" : r.reason);
      }}>Request refund</Button>}
      {message && <p role="status" className="text-xs text-primary mt-2">{message}</p>}
      <div className="mt-3 flex items-center justify-between border-t pt-2">
        <div className="flex items-center gap-1 text-xs">
          {order.delivery_type === "delivery" ? <MapPin className="w-3 h-3 text-primary" /> : <ShoppingBag className="w-3 h-3 text-primary" />}
          <span className="capitalize font-medium">{order.delivery_type}</span>
        </div>
        <div className="font-bold text-sm">{formatTZS(order.total_amount)}</div>
      </div>
      {order.delivery_type === "delivery" && order.delivery_address && (
        <div className="mt-2 rounded-lg bg-primary/10 p-2.5 text-xs">
          <div className="flex items-start gap-1.5 font-semibold text-primary">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{order.delivery_address}</span>
          </div>
          {order.delivery_note && <div className="mt-1 pl-5 text-muted-foreground">{order.delivery_note}</div>}
        </div>
      )}
      {nextLabel && (
        <button
          onClick={onAdvance}
          className="mt-3 w-full bg-foreground text-background text-sm font-semibold py-2 rounded-lg flex items-center justify-center gap-1.5 hover:bg-foreground/90"
        >
          {nextLabel} <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

function CustomDishRequestsPanel() {
  const { customDishRequests, respondCustomDishRequest } = useStore();
  const pending = customDishRequests.filter((r) => r.status === "pending");
  const recent = customDishRequests.filter((r) => r.status !== "pending").slice(0, 3);
  if (pending.length === 0 && recent.length === 0) return null;

  return (
    <section className="mb-6 bg-gradient-to-br from-primary/5 to-orange-50 border border-primary/20 rounded-2xl p-5">
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="w-4 h-4 text-primary" />
        <h2 className="font-bold">Custom dish requests</h2>
        {pending.length > 0 && (
          <span className="text-[10px] font-bold uppercase tracking-wider bg-primary text-white px-2 py-0.5 rounded-full">{pending.length} pending</span>
        )}
      </div>
      {pending.length === 0 ? (
        <p className="text-sm text-muted-foreground">No new requests. Great job keeping up!</p>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {pending.map((r) => <RequestCard key={r.id} r={r} onRespond={respondCustomDishRequest} />)}
        </div>
      )}
    </section>
  );
}

function RequestCard({ r, onRespond }: { r: CustomDishRequest; onRespond: (id: string, i: { action: "accept" | "reject"; price?: number; note?: string; reason?: string }) => { ok: boolean; error?: string } }) {
  const [mode, setMode] = useState<"idle" | "accept" | "reject">("idle");
  const [price, setPrice] = useState(r.suggested_price || 0);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");

  const submit = () => {
    if (mode === "accept") {
      if (price <= 0) return;
      onRespond(r.id, { action: "accept", price, note });
    } else if (mode === "reject") {
      if (!reason.trim()) return;
      onRespond(r.id, { action: "reject", reason });
    }
  };

  return (
    <div className="bg-background border rounded-xl p-3 space-y-2">
      <div>
        <div className="font-bold text-sm">{r.dish_name}</div>
        <div className="text-xs text-muted-foreground">from {r.customer_name}</div>
      </div>
      <p className="text-xs text-foreground/80 line-clamp-3">{r.description}</p>
      {r.ingredients.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {r.ingredients.map((i) => <span key={i} className="text-[10px] bg-muted rounded-full px-2 py-0.5">{i}</span>)}
        </div>
      )}
      {r.suggested_price ? <div className="text-xs text-muted-foreground">Budget: <span className="font-semibold text-foreground">{formatTZS(r.suggested_price)}</span></div> : null}

      {mode === "idle" && (
        <div className="flex gap-2 pt-1">
          <button onClick={() => setMode("accept")} className="flex-1 inline-flex items-center justify-center gap-1 bg-emerald-600 text-white text-xs font-semibold py-2 rounded-lg"><Check className="w-3.5 h-3.5" /> Accept</button>
          <button onClick={() => setMode("reject")} className="flex-1 inline-flex items-center justify-center gap-1 bg-red-600 text-white text-xs font-semibold py-2 rounded-lg"><X className="w-3.5 h-3.5" /> Decline</button>
        </div>
      )}

      {mode === "accept" && (
        <div className="space-y-2 pt-1">
          <input type="number" min={0} value={price || ""} onChange={(e) => setPrice(Number(e.target.value) || 0)} placeholder="Quote price (TZS)" className="w-full px-2.5 py-1.5 rounded-lg border text-sm" />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className="w-full px-2.5 py-1.5 rounded-lg border text-sm" />
          <div className="flex gap-2">
            <button onClick={() => setMode("idle")} className="flex-1 text-xs font-semibold py-1.5 rounded-lg border">Cancel</button>
            <button onClick={submit} disabled={price <= 0} className="flex-1 text-xs font-semibold py-1.5 rounded-lg bg-emerald-600 text-white disabled:opacity-50">Send quote</button>
          </div>
        </div>
      )}

      {mode === "reject" && (
        <div className="space-y-2 pt-1">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shown to customer)" className="w-full px-2.5 py-1.5 rounded-lg border text-sm" />
          <div className="flex gap-2">
            <button onClick={() => setMode("idle")} className="flex-1 text-xs font-semibold py-1.5 rounded-lg border">Cancel</button>
            <button onClick={submit} disabled={!reason.trim()} className="flex-1 text-xs font-semibold py-1.5 rounded-lg bg-red-600 text-white disabled:opacity-50">Send decline</button>
          </div>
        </div>
      )}
    </div>
  );
}


/** The supermarket Sales tab: the dashboard first, with the full sales list and the pay-on-delivery collections one tap away. */
function RetailSalesHome({ orders }: { orders: Order[] }) {
  const { can, currentUser } = useStore();
  const [tab, setTab] = useState<"dashboard" | "list" | "collections">("dashboard");
  const full = can("finance.view");
  const tabs = [["dashboard", full ? "Dashboard" : "My day"], ["list", "Sales list"], ...(can("pos.sell") ? [["collections", "Collections"]] : [])] as [typeof tab, string][];
  // A cashier's list is theirs: the receipts they rang (or served as waiter). Owners and supervisors see every receipt.
  const listed = useMemo(() => (full || !currentUser ? orders : orders.filter((o) => o.cashier_id === currentUser.id || o.waiter_id === currentUser.id)), [orders, full, currentUser]);
  return (
    <>
      <div className="mb-4 flex justify-between items-center gap-3"><h1 className="text-2xl font-bold">Sales</h1><Button asChild><Link to="/pos">Open POS</Link></Button></div>
      <div id="sales-tabs" className="mb-4 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Sales sections">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${tab === k ? "border-primary bg-primary text-primary-foreground" : "bg-surface hover:bg-muted"}`}>{label}</button>
        ))}
      </div>
      {tab === "dashboard" && <SalesDashboard onOpenCollections={can("pos.sell") ? () => setTab("collections") : undefined} />}
      {tab === "list" && <RetailSales orders={listed} />}
      {tab === "collections" && <ReceivablesCard />}
    </>
  );
}

/** Shop sales list: newest first, filtered and paged, so a busy supermarket's history never renders all at once. */
function RetailSales({ orders }: { orders: Order[] }) {
  const [q, setQ] = useState("");
  const [range, setRange] = useState<"today" | "7" | "30" | "all">("today");
  const list = useMemo(() => {
    const now = new Date();
    const from = range === "all" ? 0 : range === "today" ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() : now.getTime() - Number(range) * 86400_000;
    const words = q.trim().toLowerCase();
    return orders
      .filter((o) => o.created_at >= from && (!words || `${o.receipt_no ?? o.id} ${o.customer_name ?? ""}`.toLowerCase().includes(words)))
      .sort((a, b) => b.created_at - a.created_at);
  }, [orders, q, range]);
  const total = list.reduce((s, o) => s + o.total_amount, 0);
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search receipt or customer" aria-label="Search sales" className="h-10 w-full sm:w-64" />
        <div className="flex gap-1 overflow-x-auto">
          {([["today", "Today"], ["7", "7 days"], ["30", "30 days"], ["all", "All"]] as const).map(([v, l]) => (
            <button key={v} type="button" onClick={() => setRange(v)} className={`h-10 px-3 rounded-full border text-sm font-semibold shrink-0 ${range === v ? "bg-primary text-primary-foreground border-primary" : "bg-card"}`}>{l}</button>
          ))}
        </div>
        <span className="ml-auto text-sm text-muted-foreground">{list.length.toLocaleString()} sales · <b className="text-foreground">{formatTZS(total)}</b></span>
      </div>
      {list.length === 0 ? <p className="py-8 text-muted-foreground">No sales in this period</p> : (
        <Paged items={list} size={20}>{(shown) => (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b bg-muted/40"><th className="p-3">Receipt</th><th className="p-3">Customer</th><th className="p-3 text-right">Amount</th><th className="p-3 hidden sm:table-cell">Date</th></tr></thead>
              <tbody>{shown.map((o) => (
                <tr key={o.id} className="border-b last:border-0">
                  <td className="p-3"><span className="font-medium">{o.receipt_no ?? o.id}</span>{o.is_reversal && <span className="ml-2 text-xs text-destructive">refund</span>}{o.channel === "online" && <span className="ml-2 text-xs text-primary">online</span>}{o.channel === "online" && !o.is_reversal && <div className="mt-1 flex flex-wrap items-center gap-1.5">{deliveryStage(o) !== "awaiting_payment" && <StageChip o={o} />}<PayChip o={o} />{o.rider_name && <span className="text-xs text-muted-foreground">Rider: {o.rider_name}</span>}</div>}<div className="sm:hidden text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString()}</div></td>
                  <td className="p-3 max-w-[10rem] truncate">{o.customer_name}</td>
                  <td className="p-3 text-right whitespace-nowrap">{formatTZS(o.total_amount)}</td>
                  <td className="p-3 hidden sm:table-cell whitespace-nowrap">{new Date(o.created_at).toLocaleString()}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}</Paged>
      )}
    </section>
  );
}
