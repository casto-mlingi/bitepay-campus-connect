import { VatReportPanel } from "@/components/vat-report";
import { hospitalityCosting } from "@/lib/hospitality-costing";
import { storeFeatures } from "@/lib/store-modules";
import { Paged } from "@/components/paged";
import { Button } from "@/components/ui/button";
import { toPieces, packSize } from "@/lib/pack-units";
import { isRetail } from "@/lib/business-rules";
import { retailStockMap, retailUnitCost, retailUnitCostMap } from "@/lib/retail-stock";
import { DEFAULT_RETAIL_MARKUP, suggestSellingPrice, costChangePercent, marginPercent, voucherTotal } from "@/lib/costing-rules";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Wallet, Banknote, Package, Users, TrendingUp, TrendingDown,
  ShoppingCart, Receipt, FileBarChart, Plus, Trash2, ArrowDownRight, ArrowUpRight, ArrowLeftRight, X, BookOpen, Smartphone, Truck, HandCoins,
} from "lucide-react";
import { useStore, formatTZS, type PaymentMethod, type ExpenseCategory } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { PayablesPanel } from "@/components/payables-panel";
import { ReceivablesPanel } from "@/components/receivables-panel";
import { SafeCustodyPanel } from "@/components/safe-custody-panel";
import { ACCOUNTS, buildLedger, trialBalance, balances, type AccountCode } from "@/lib/accounting";

export const Route = createFileRoute("/finance")({
  component: FinancePage,
  head: () => ({
    meta: [
      { title: "Finance & Treasury — BitePay Staff" },
      { name: "description", content: "Manage BitePay cash, stock purchases, customer balances, supplier bills and financial reports." },
      { property: "og:title", content: "Finance & Treasury — BitePay Staff" },
      { property: "og:description", content: "Treasury and accounting for BitePay retail and hospitality businesses." },
    
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },],
  }),
});

type Section = "overview" | "operations" | "reports";
const FINANCE_SECTIONS: Record<Section, { value: Tab; label: string }[]> = {
  overview: [{ value: "treasury", label: "Treasury" }, { value: "receivables", label: "Customer Balances" }, { value: "payables", label: "Suppliers & Bills" }, { value: "safe", label: "Safe & Owner Handover" }],
  operations: [{ value: "procurement", label: "Record Purchase / Bill" }, { value: "expenses", label: "Operating Expenses" }],
  reports: [{ value: "vat", label: "VAT report" }, { value: "pnl", label: "Income Statement" }, { value: "journal", label: "Daily Journal" }, { value: "books", label: "Books & Balance Sheet" }],
};
type Tab = "vat" | "safe" | "treasury" | "receivables" | "payables" | "procurement" | "expenses" | "pnl" | "journal" | "books";

function FinancePage() {
  const {
    currentUser, sessionReady, cash, bank, rawMaterials, batches, profiles, orders, purchases, expenses,
    recordPurchase, recordExpense, hasStaffRole, vendorPayments, transactions, fundTransfers, products, store, cookedCommodityBatches, cookedCommodityUsages,
  } = useStore();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("treasury");
  const [section, setSection] = useState<Section>("overview");
  useEffect(() => { if (window.location.hash === "#vat") { setSection("reports"); setTab("vat"); } }, []);
  const hospitality = useMemo(() => hospitalityCosting(orders, batches, cookedCommodityBatches, cookedCommodityUsages), [orders, batches, cookedCommodityBatches, cookedCommodityUsages]);

  useEffect(() => {
    if (!sessionReady) return;
    if (!currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
    else if (!hasStaffRole("supervisor")) navigate({ to: "/staff" });
  }, [sessionReady, currentUser, navigate, hasStaffRole]);

  const rawInventoryValue = useMemo(
    () => rawMaterials.reduce((s, r) => s + r.stock * r.avg_cost, 0),
    [rawMaterials]
  );
  const finishedGoodsValue = useMemo(
    () => hospitality.inventoryValue,
    [hospitality.inventoryValue]
  );
  const retail = isRetail(store?.business_type);
  const features = storeFeatures(store);
  const retailInventoryValue = useMemo(() => {
    if (!retail) return 0;
    const stock = retailStockMap(products, purchases, orders), cost = retailUnitCostMap(products, purchases);
    return products.reduce((n, p) => n + (stock.get(p.id) ?? 0) * (cost.get(p.id) ?? 0), 0);
  }, [retail, products, purchases, orders]);
  const totalInventoryValue = rawInventoryValue + finishedGoodsValue + (retail ? retailInventoryValue : 0);
  const walletLiabilities = useMemo(
    () => profiles.filter((p) => p.role === "customer").reduce((s, p) => s + Math.max(0, p.wallet_balance), 0),
    [profiles]
  );

  // Revenue excludes the VAT charged on sales (owed to TRA).
  const grossRevenue = orders.reduce((s, o) => s + o.total_amount - (o.vat_amount ?? 0), 0);
  const wasteEntries = retail ? [] : hospitality.wasteEntries;
  const costEntries = retail ? orders.map((o) => ({ id: o.id, date: o.created_at, amount: o.cost_amount ?? Math.round(o.items.reduce((sum, i) => { const p = products.find((p) => p.id === i.product_id); return sum + (p ? retailUnitCost(p, purchases) * i.qty : 0); }, 0)) })) : hospitality.entries;
  const cogs = retail ? costEntries.reduce((sum, e) => sum + e.amount, 0) : hospitality.cogs;
  const grossProfit = grossRevenue - cogs;
  const opex = expenses.reduce((s, e) => s + e.amount, 0) + wasteEntries.reduce((s, e) => s + e.amount, 0) + orders.reduce((s, o) => s + (o.loyalty_earned ?? 0), 0);
  const netProfit = grossProfit - opex;

  if (!currentUser || currentUser.role !== "staff" || !hasStaffRole("supervisor")) return null;

  return (
    <StaffShell active="finance">
      <div className="mb-6">
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Wallet className="w-7 h-7 text-primary" /> Finance & Treasury
        </h1>
        <p className="text-muted-foreground">Cash, inventory, liabilities, and profitability at a glance.</p>
      </div>

      <div className="mb-6 space-y-3">
        <div className="grid grid-cols-3 gap-1 border-b" aria-label="Finance sections">
          {([{ value: "overview", label: "Overview", icon: Wallet }, { value: "operations", label: "Money In & Out", icon: ArrowLeftRight }, { value: "reports", label: "Reports & Books", icon: BookOpen }] as const).map((item) => (
            <Button key={item.value} variant="ghost" aria-pressed={section === item.value}
              onClick={() => { setSection(item.value); setTab(FINANCE_SECTIONS[item.value][0].value); }}
              className={`h-auto min-h-14 min-w-0 flex-col gap-1 rounded-none px-1 py-2 text-xs sm:flex-row sm:text-sm whitespace-normal border-b-2 ${section === item.value ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>
              <item.icon /> <span>{item.label}</span>
            </Button>
          ))}
        </div>
        <select aria-label="Finance view" value={tab} onChange={(e) => setTab(e.target.value as Tab)} className="h-11 w-full sm:max-w-sm rounded-lg border bg-background px-3 text-sm font-semibold">
          {FINANCE_SECTIONS[section].map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </div>
      {!retail && hospitality.uncostedQuantity > 0 && <p role="status" className="mb-4 border-l-2 border-destructive pl-3 text-sm text-muted-foreground">Cost history is incomplete for {hospitality.uncostedQuantity} sold or refunded units. Profit includes recorded costs only.</p>}

      {tab === "treasury" && (
        <Treasury
          cash={cash} bank={bank} totalInventoryValue={totalInventoryValue}
          rawInventoryValue={rawInventoryValue} finishedGoodsValue={finishedGoodsValue}
          walletLiabilities={walletLiabilities} netProfit={netProfit}
          grossRevenue={grossRevenue} cogs={cogs} opex={opex}
        />
      )}
      {tab === "vat" && <VatReportPanel />}
      {tab === "procurement" && <Procurement onSubmit={recordPurchase} />}
      {tab === "receivables" && <ReceivablesPanel />}
      {tab === "payables" && <PayablesPanel />}
      {tab === "safe" && <SafeCustodyPanel />}
      {tab === "expenses" && <Expenses onSubmit={recordExpense} />}
      {tab === "journal" && <Journal
        orders={orders} purchases={purchases} vendorPayments={vendorPayments} expenses={expenses} cogs={cogs} costEntries={costEntries} wasteEntries={wasteEntries}
        cash={cash} bank={bank} walletLiabilities={walletLiabilities} inventoryValue={totalInventoryValue}
        walletReceivables={profiles.filter((p) => p.role === "customer").reduce((sum, p) => sum + Math.max(0, -p.wallet_balance), 0)}
        walletPayouts={transactions.filter((t) => t.wallet_payout)} walletTopups={transactions.filter((t) => t.type === "topup")} fundTransfers={fundTransfers}
      />}
      {tab === "books" && !features.fullAccounting && <p className="mb-4 border-y py-3 text-sm text-muted-foreground">Full accounting is included in Business Pro. Existing financial records remain readable below.</p>}
      {tab === "books" && (
        <Books
          orders={orders} purchases={purchases} vendorPayments={vendorPayments} expenses={expenses} cogs={cogs} costEntries={costEntries} wasteEntries={wasteEntries}
          cash={cash} bank={bank} walletLiabilities={walletLiabilities} inventoryValue={totalInventoryValue}
          walletReceivables={profiles.filter((p) => p.role === "customer").reduce((s, p) => s + Math.max(0, -p.wallet_balance), 0)}
          walletPayouts={transactions.filter((t) => t.wallet_payout)}
          walletTopups={transactions.filter((t) => t.type === "topup")} fundTransfers={fundTransfers}
        />
      )}
      {tab === "pnl" && (
        <IncomeStatement
          grossRevenue={grossRevenue} cogs={cogs} grossProfit={grossProfit}
          opex={opex} netProfit={netProfit} purchases={purchases} expenses={expenses}
        />
      )}
    </StaffShell>
  );
}

function Journal(props: Parameters<typeof buildLedger>[0]) {
  const days = useMemo(() => {
    const grouped = new Map<string, { date: number; dr: string; cr: string; amount: number; memo: string }[]>();
    for (const entry of buildLedger(props)) {
      const day = entry.date ? new Date(entry.date).toISOString().slice(0, 10) : "Opening";
      const rows = grouped.get(day) ?? [];
      rows.push({ date: entry.date, dr: entry.lines.filter((l) => l.debit).map((l) => ACCOUNTS[l.account].name).join(" / "), cr: entry.lines.filter((l) => l.credit).map((l) => ACCOUNTS[l.account].name).join(" / "), amount: entry.lines.reduce((sum, l) => sum + l.debit, 0), memo: entry.memo });
      grouped.set(day, rows);
    }
    return Array.from(grouped.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [props]);

  return (
    <div className="space-y-5">
      <div className="bg-surface border rounded-2xl p-5">
        <h2 className="font-bold text-lg flex items-center gap-2"><BookOpen className="w-5 h-5 text-primary" /> Daily Settlement Journal</h2>
        <p className="text-xs text-muted-foreground mt-1">Recorded sales, stock costs, purchases and payments.</p>
      </div>
      {days.length === 0 && <div className="bg-surface border rounded-2xl p-8 text-center text-sm text-muted-foreground">No journal entries yet.</div>}
      <Paged items={days} size={10}>{(shownDays) => shownDays.map(([day, entries]) => {
        const totalDr = entries.reduce((s, e) => s + e.amount, 0);
        
        return (
          <div key={day} className="bg-surface border rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b flex items-center justify-between bg-muted/30">
              <div className="font-bold flex items-center gap-2"><FileBarChart className="w-4 h-4 text-primary" /> {day === "Opening" ? "Opening balances" : new Date(day).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</div>
              <div className="text-xs text-muted-foreground">Posted total <span className="font-mono font-semibold text-foreground">{formatTZS(totalDr)}</span></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase tracking-wider text-muted-foreground border-b">
                  <tr className="text-left"><th className="px-4 py-2">Time</th><th>Dr</th><th>Cr</th><th className="text-right pr-4">Amount</th><th className="pr-4">Memo</th></tr>
                </thead>
                <tbody className="divide-y">
                  {entries.sort((a, b) => a.date - b.date).map((e, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2 text-muted-foreground text-xs">{e.date ? new Date(e.date).toLocaleTimeString() : "—"}</td>
                      <td className="text-emerald-700">{e.dr}</td>
                      <td className="text-red-600">{e.cr}</td>
                      <td className="text-right pr-4 font-mono font-semibold">{formatTZS(e.amount)}</td>
                      <td className="pr-4 text-xs text-muted-foreground">{e.memo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}</Paged>
    </div>
  );
}

function Treasury({
  cash, bank, totalInventoryValue, rawInventoryValue, finishedGoodsValue, walletLiabilities,
  netProfit, grossRevenue, cogs, opex,
}: {
  cash: number; bank: number; totalInventoryValue: number; rawInventoryValue: number; finishedGoodsValue: number;
  walletLiabilities: number; netProfit: number; grossRevenue: number; cogs: number; opex: number;
}) {
  const { transferFunds } = useStore();
  const totalAssets = cash + bank + totalInventoryValue;
  const [transferOpen, setTransferOpen] = useState(false);
  return (
    <>
      <div className="flex items-center justify-end mb-4">
        <button
          onClick={() => setTransferOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white font-semibold text-sm hover:opacity-90"
        >
          <ArrowLeftRight className="w-4 h-4" /> Transfer Funds
        </button>
      </div>
      {transferOpen && (
        <TransferModal
          cash={cash}
          bank={bank}
          onClose={() => setTransferOpen(false)}
          onTransfer={transferFunds}
        />
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">

        <MetricCard
          label="Cash on Hand"
          sublabel="Working capital (cash)"
          value={formatTZS(cash)}
          icon={<Banknote className="w-5 h-5" />}
          tone="primary"
        />
        <MetricCard
          label="Bank Balance"
          sublabel="Funds in bank account"
          value={formatTZS(bank)}
          icon={<Wallet className="w-5 h-5" />}
          tone="success"
        />
        <MetricCard
          label="Total Liquidity"
          sublabel="Cash + Bank"
          value={formatTZS(cash + bank)}
          icon={<TrendingUp className="w-5 h-5" />}
          tone="neutral"
        />
        <MetricCard
          label="Total Inventory Value"
          sublabel={`Raw ${formatTZS(rawInventoryValue)} · Finished ${formatTZS(finishedGoodsValue)}`}
          value={formatTZS(totalInventoryValue)}
          icon={<Package className="w-5 h-5" />}
          tone="neutral"
        />
        <MetricCard
          label="Wallet Liabilities"
          sublabel="Owed to customers as food"
          value={formatTZS(walletLiabilities)}
          icon={<Users className="w-5 h-5" />}
          tone="warning"
        />
        <MetricCard
          label="Net Profit"
          sublabel="Revenue − COGS − OpEx"
          value={formatTZS(netProfit)}
          icon={netProfit >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
          tone={netProfit >= 0 ? "success" : "danger"}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-surface border rounded-2xl p-5">
          <h2 className="font-bold mb-4 flex items-center gap-2"><FileBarChart className="w-5 h-5 text-primary" /> Cash-Flow Snapshot</h2>
          <ul className="space-y-3 text-sm">
            <Row label="Gross Sales Revenue" value={formatTZS(grossRevenue)} tone="success" icon={<ArrowUpRight className="w-4 h-4" />} />
            <Row label="Cost of Goods Sold" value={`− ${formatTZS(cogs)}`} tone="danger" icon={<ArrowDownRight className="w-4 h-4" />} />
            <Row label="Operational Expenses" value={`− ${formatTZS(opex)}`} tone="danger" icon={<ArrowDownRight className="w-4 h-4" />} />
            <li className="border-t pt-3 flex justify-between font-bold">
              <span>Net Profit</span>
              <span className={netProfit >= 0 ? "text-emerald-600" : "text-red-500"}>{formatTZS(netProfit)}</span>
            </li>
          </ul>
        </div>

        <div className="bg-surface border rounded-2xl p-5">
          <h2 className="font-bold mb-4 flex items-center gap-2"><Package className="w-5 h-5 text-primary" /> Balance Composition</h2>
          <div className="space-y-3 text-sm">
            <Bar label="Cash" value={cash} total={totalAssets} color="bg-primary" />
            <Bar label="Bank" value={bank} total={totalAssets} color="bg-emerald-500" />
            <Bar label="Raw Materials" value={rawInventoryValue} total={totalAssets} color="bg-amber-500" />
            <Bar label="Finished Goods" value={finishedGoodsValue} total={totalAssets} color="bg-sky-500" />
            <div className="border-t pt-3 flex justify-between font-semibold">
              <span>Total Assets</span>
              <span>{formatTZS(totalAssets)}</span>
            </div>
            <div className="flex justify-between text-muted-foreground text-xs">
              <span>Less: Wallet Liabilities</span>
              <span>− {formatTZS(walletLiabilities)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm">
              <span>Net Equity</span>
              <span>{formatTZS(totalAssets - walletLiabilities)}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function TransferModal({
  cash, bank, onClose, onTransfer,
}: {
  cash: number; bank: number; onClose: () => void;
  onTransfer: (from: PaymentMethod, amount: number) => boolean;
}) {
  const [from, setFrom] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const to: PaymentMethod = from === "cash" ? "bank" : "cash";
  const available = from === "cash" ? cash : bank;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (amount <= 0) { setErr("Enter an amount greater than 0."); return; }
    if (amount > available) { setErr("Amount exceeds available balance."); return; }
    const ok = onTransfer(from, amount);
    if (!ok) { setErr("Transfer failed."); return; }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface rounded-2xl border shadow-xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-primary" /> Transfer Funds
          </h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setFrom("cash")}
            className={`p-3 rounded-xl border text-left ${from === "cash" ? "border-primary bg-primary/5" : ""}`}>
            <div className="text-[10px] uppercase text-muted-foreground font-semibold">From</div>
            <div className="font-bold">Cash on Hand</div>
            <div className="text-xs text-muted-foreground">{formatTZS(cash)}</div>
          </button>
          <button type="button" onClick={() => setFrom("bank")}
            className={`p-3 rounded-xl border text-left ${from === "bank" ? "border-primary bg-primary/5" : ""}`}>
            <div className="text-[10px] uppercase text-muted-foreground font-semibold">From</div>
            <div className="font-bold">Bank Account</div>
            <div className="text-xs text-muted-foreground">{formatTZS(bank)}</div>
          </button>
        </div>
        <div className="text-center text-xs text-muted-foreground">
          Sending to <span className="font-semibold capitalize text-foreground">{to === "bank" ? "Bank Account" : "Cash on Hand"}</span>
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground">Amount (TZS)</label>
          <input
            type="number" min={0} value={amount}
            onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            placeholder="0"
            className="w-full px-3 py-2 rounded-lg border bg-background mt-1"
          />
          <div className="text-[11px] text-muted-foreground mt-1">Available: {formatTZS(available)}</div>
        </div>
        {err && <div className="text-xs text-red-500 font-semibold">{err}</div>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border font-semibold text-sm">Cancel</button>
          <button className="flex-1 py-2.5 rounded-xl bg-primary text-white font-semibold text-sm">Confirm Transfer</button>
        </div>
      </form>
    </div>
  );
}


function MetricCard({
  label, sublabel, value, icon, tone,
}: {
  label: string; sublabel: string; value: string; icon: React.ReactNode;
  tone: "primary" | "success" | "warning" | "danger" | "neutral";
}) {
  const toneClass = {
    primary: "bg-primary/10 text-primary",
    success: "bg-emerald-500/10 text-emerald-600",
    warning: "bg-amber-500/10 text-amber-600",
    danger: "bg-red-500/10 text-red-600",
    neutral: "bg-muted text-foreground",
  }[tone];
  return (
    <div className="bg-surface border rounded-2xl p-5">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">{label}</div>
        <div className={`w-9 h-9 rounded-xl grid place-items-center ${toneClass}`}>{icon}</div>
      </div>
      <div className="text-2xl font-black mt-3">{value}</div>
      <div className="text-xs text-muted-foreground mt-1 line-clamp-1">{sublabel}</div>
    </div>
  );
}

function Row({ label, value, tone, icon }: { label: string; value: string; tone: "success" | "danger"; icon: React.ReactNode }) {
  return (
    <li className="flex justify-between items-center">
      <span className="flex items-center gap-2 text-muted-foreground">{icon} {label}</span>
      <span className={`font-mono ${tone === "success" ? "text-emerald-600" : "text-red-500"}`}>{value}</span>
    </li>
  );
}

function Bar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between mb-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold">{formatTZS(value)}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

type VoucherRow = { key: string; item_id: string; qty: number; total_cost: number; updatePrice: boolean; inPacks: boolean };
const blankRow = (): VoucherRow => ({ key: Math.random().toString(36).slice(2), item_id: "", qty: 1, total_cost: 0, updatePrice: true, inPacks: true });

function Procurement({ onSubmit: _legacy }: { onSubmit: ReturnType<typeof useStore>["recordPurchase"] }) {
  const { rawMaterials, purchases, cash, bank, vendors, products, store, recordPurchaseVoucher } = useStore();
  const retail = isRetail(store?.business_type);
  const markup = store?.retail_markup_percentage ?? DEFAULT_RETAIL_MARKUP;
  const [supplier, setSupplier] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [onCredit, setOnCredit] = useState(false);
  const vendor = vendors.find((v) => v.id === vendorId);
  const [rows, setRows] = useState<VoucherRow[]>([blankRow()]);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [msg, setMsg] = useState<string | null>(null);

  const productCost = useMemo(() => retailUnitCostMap(products, purchases), [products, purchases]);
  const productItems = products.filter((p) => !p.archived_at).map((p) => ({ id: p.id, name: p.name, unit: p.unit ?? "pcs", avg_cost: productCost.get(p.id) ?? 0, price: p.price, pack_size: p.pack_size, pack_unit: p.pack_unit, resale: true }));
  const rawItems = rawMaterials.filter((r) => !r.converted_product_id).map((r) => ({ id: r.id, name: r.name, unit: r.unit as string, avg_cost: r.avg_cost, price: 0, pack_size: r.pack_size, pack_unit: r.pack_unit as string | undefined, resale: false }));
  // Hospitality buys both kitchen ingredients and ready-to-sell goods such as drinks and cigarettes.
  const items = retail ? productItems : [...rawItems, ...productItems];
  const pieces = (r: VoucherRow) => toPieces(r.qty, items.find((i) => i.id === r.item_id), r.inPacks);
  const lastCost = (id: string) => {
    const last = purchases.find((p) => (p.product_id ?? p.raw_id) === id && p.qty > 0);
    return last ? Math.round(last.total_cost / last.qty) : items.find((i) => i.id === id)?.avg_cost ?? 0;
  };
  const patch = (key: string, p: Partial<VoucherRow>) => setRows((r) => r.map((x) => x.key === key ? { ...x, ...p } : x));
  const filled = rows.filter((r) => r.item_id);
  const grand = filled.reduce((n, r) => n + r.total_cost, 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = vendor?.name ?? supplier;
    const lines = filled.map((r) => {
      const qty = pieces(r);
      const unit = qty > 0 ? Math.round(r.total_cost / qty) : 0;
      const item = items.find((i) => i.id === r.item_id);
      const suggested = suggestSellingPrice(unit, markup);
      const changed = item?.resale && costChangePercent(lastCost(r.item_id), unit) !== 0;
      return { item_id: r.item_id, qty, total_cost: r.total_cost, ...(changed && r.updatePrice && suggested > 0 && suggested !== item.price ? { new_price: suggested } : {}) };
    });
    if (voucherTotal(lines) == null) { setMsg("Check every line: pick an item, quantity above 0 and a total cost."); return; }
    const res = recordPurchaseVoucher({ supplier: name, vendor_id: vendor?.id, on_credit: onCredit, terms_days: vendor?.terms_days ?? 7, payment_method: method, invoice_no: invoiceNo, lines });
    if (res) {
      setMsg(onCredit ? `✓ ${res.count} item(s) saved as supplier bill — ${formatTZS(res.total)} owed` : `✓ ${res.count} item(s) recorded — ${method === "bank" ? "bank" : "cash"} reduced once by ${formatTZS(res.total)}`);
      setSupplier(""); setVendorId(""); setInvoiceNo(""); setOnCredit(false); setRows([blankRow()]); setMethod("cash");
    } else setMsg("Could not record purchase. Check inputs.");
    setTimeout(() => setMsg(null), 4000);
  };

  return (
    <div className="grid lg:grid-cols-5 gap-4">
      <form onSubmit={submit} className="lg:col-span-5 bg-surface border rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-bold text-lg flex items-center gap-2"><ShoppingCart className="w-5 h-5 text-primary" /> New Supplier Purchase</h2>
          <Link to="/inventory" search={{ tab: "receive", production: "recipes", pots: "active" }} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary underline">Receive goods with a GRN (invoice check, VAT, returns) →</Link>
          <p className="text-xs text-muted-foreground">Add every item from one delivery note. Money is paid once for the whole voucher.</p>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="Supplier">
            {vendors.length > 0 && (
              <select aria-label="Choose a saved supplier" value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="w-full px-3 py-2 rounded-lg border bg-background mb-2">
                <option value="">Type a supplier name below…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}{v.terms_days ? ` · pay in ${v.terms_days} days` : " · cash on delivery"}</option>)}
              </select>
            )}
            {!vendor && <input required value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Kilimanjaro Supplies" className="w-full px-3 py-2 rounded-lg border bg-background" />}
          </Field>
          <Field label="Invoice / delivery note no. (optional)">
            <input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="e.g. DN-0453" className="w-full px-3 py-2 rounded-lg border bg-background" />
          </Field>
          <Field label="When do you pay?">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setOnCredit(false)} className={`py-2 rounded-lg border text-sm font-semibold ${!onCredit ? "bg-foreground text-background border-foreground" : "bg-background"}`}>Paid now</button>
              <button type="button" onClick={() => setOnCredit(true)} className={`py-2 rounded-lg border text-sm font-semibold ${onCredit ? "bg-foreground text-background border-foreground" : "bg-background"}`}>Pay later (bill)</button>
            </div>
            {!onCredit ? (
              <div className="grid grid-cols-2 gap-2 mt-2">
                {(["cash", "bank"] as PaymentMethod[]).map((m) => (
                  <button key={m} type="button" onClick={() => setMethod(m)} className={`py-2 rounded-lg border text-sm font-semibold capitalize ${method === m ? "bg-foreground text-background border-foreground" : "bg-background"}`}>{m}</button>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground mt-1">Stock is added now. Due in {vendor?.terms_days ?? 7} days — pay it from Suppliers & Bills.</p>}
          </Field>
        </div>

        <div className="space-y-3">
          {rows.map((r, idx) => {
            const item = items.find((i) => i.id === r.item_id);
            const qty = pieces(r);
            const pack = packSize(item);
            const unit = qty > 0 ? Math.round(r.total_cost / qty) : 0;
            const prev = r.item_id ? lastCost(r.item_id) : 0;
            const change = r.item_id && r.total_cost > 0 ? costChangePercent(prev, unit) : null;
            const suggested = suggestSellingPrice(unit, markup);
            return (
              <div key={r.key} className="border rounded-xl p-3 bg-background space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                  <label className="col-span-2 sm:col-span-5 text-xs font-semibold">{retail ? "Product" : "Item"} {idx + 1}
                    <select value={r.item_id} onChange={(e) => patch(r.key, { item_id: e.target.value })} className="mt-1 w-full h-11 px-3 rounded-lg border bg-background text-sm font-normal">
                      <option value="">Select…</option>
                      {retail ? items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit}) — avg {formatTZS(i.avg_cost)}</option>) : <>
                        <optgroup label="Kitchen raw materials">{rawItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit}) — avg {formatTZS(i.avg_cost)}</option>)}</optgroup>
                        <optgroup label="Ready to sell (drinks, cigarettes…)">{productItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}</optgroup>
                      </>}
                    </select>
                  </label>
                  <label className="sm:col-span-2 text-xs font-semibold">{pack && r.inPacks ? `Quantity (${item?.pack_unit ?? "pack"}s)` : "Quantity"}
                    <input type="number" min={0.001} step="any" inputMode="decimal" value={r.qty} onChange={(e) => patch(r.key, { qty: Number(e.target.value) })} className="mt-1 w-full h-11 px-3 rounded-lg border bg-background text-sm font-normal" />
                  </label>
                  <label className="sm:col-span-3 text-xs font-semibold">Line total (TZS)
                    <input type="number" min={0} inputMode="numeric" value={r.total_cost || ""} onChange={(e) => patch(r.key, { total_cost: Math.max(0, Math.round(Number(e.target.value) || 0)) })} className="mt-1 w-full h-11 px-3 rounded-lg border bg-background text-sm font-normal" />
                  </label>
                  <div className="sm:col-span-2 flex items-center justify-between gap-2 h-11">
                    <span className="text-xs text-muted-foreground">{formatTZS(unit)}/{item?.unit ?? "unit"}</span>
                    {rows.length > 1 && <button type="button" aria-label={`Remove line ${idx + 1}`} onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} className="p-2 rounded-lg border text-destructive"><Trash2 className="w-4 h-4" /></button>}
                  </div>
                </div>
                {pack && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="grid grid-cols-2 gap-1">
                      <button type="button" onClick={() => patch(r.key, { inPacks: true })} className={`px-3 py-1.5 rounded-lg border font-semibold ${r.inPacks ? "bg-foreground text-background border-foreground" : "bg-background"}`}>{item?.pack_unit ?? "Pack"} of {pack}</button>
                      <button type="button" onClick={() => patch(r.key, { inPacks: false })} className={`px-3 py-1.5 rounded-lg border font-semibold ${!r.inPacks ? "bg-foreground text-background border-foreground" : "bg-background"}`}>Single {item?.unit ?? "pcs"}</button>
                    </div>
                    {r.inPacks && <span className="text-muted-foreground">Adds {qty} {item?.unit ?? "pcs"}{unit > 0 ? ` @ ${formatTZS(unit)} each` : ""}</span>}
                  </div>
                )}
                {change != null && change !== 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${change > 0 ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>Cost {change > 0 ? "up" : "down"} {change > 0 ? "+" : ""}{change}% (was {formatTZS(prev)})</span>
                    {item?.resale && suggested > 0 && suggested !== item.price && (
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={r.updatePrice} onChange={(e) => patch(r.key, { updatePrice: e.target.checked })} />
                        Update selling price {formatTZS(item.price)} → <b>{formatTZS(suggested)}</b> ({marginPercent(suggested, unit)}% margin)
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <button type="button" onClick={() => setRows((r) => [...r, blankRow()])} className="w-full sm:w-auto px-4 py-2 rounded-lg border font-semibold text-sm flex items-center justify-center gap-2"><Plus className="w-4 h-4" /> Add line</button>
        </div>

        <div className="bg-muted rounded-xl p-3 text-sm grid sm:grid-cols-3 gap-2">
          <div className="flex justify-between sm:block"><span className="text-muted-foreground block text-xs">Items</span><span className="font-semibold">{filled.length}</span></div>
          <div className="flex justify-between sm:block"><span className="text-muted-foreground block text-xs">Voucher total</span><span className="font-mono font-bold">{formatTZS(grand)}</span></div>
          <div className="flex justify-between sm:block"><span className="text-muted-foreground block text-xs">{onCredit ? "Owed to supplier" : `${method === "bank" ? "Bank" : "Cash"} balance after`}</span><span className="font-mono font-semibold">{formatTZS(onCredit ? grand : (method === "bank" ? bank : cash) - grand)}</span></div>
        </div>
        <button className="w-full bg-primary text-primary-foreground font-bold py-3 rounded-xl flex items-center justify-center gap-2 hover:opacity-90">
          <Plus className="w-4 h-4" /> Record Purchase
        </button>
        {msg && <div className="text-xs text-center font-semibold text-primary">{msg}</div>}
      </form>

      <div className="lg:col-span-5 bg-surface border rounded-2xl p-5">
        <h2 className="font-bold mb-4">Recent Purchases</h2>
        {purchases.length === 0 ? (
          <div className="text-xs text-muted-foreground text-center py-10">No purchases yet.</div>
        ) : (
          <Paged items={purchases}>{(shownPurchases) => (<div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground border-b">
                <tr className="text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="pr-3">PO</th>
                  <th className="pr-3">Supplier</th>
                  <th className="pr-3">Material</th>
                  <th className="pr-3 text-right">Qty</th>
                  <th className="pr-3 text-right">Total</th>
                  <th className="pr-3">Method</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shownPurchases.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 text-muted-foreground">{new Date(p.date).toLocaleDateString()}</td>
                    <td className="pr-3 font-mono text-xs">{p.invoice_no ?? p.id}</td>
                    <td className="pr-3">{p.supplier}</td>
                    <td className="pr-3">{p.raw_name}</td>
                    <td className="pr-3 text-right">{p.qty}</td>
                    <td className="pr-3 text-right font-semibold">{formatTZS(p.total_cost)}</td>
                    <td className="pr-3 capitalize"><span className="px-2 py-0.5 rounded-full bg-muted text-xs">{p.on_credit ? "bill" : p.payment_method}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>)}</Paged>
        )}
      </div>
    </div>
  );
}

const expenseCategories: ExpenseCategory[] = ["Labor", "Utilities", "Transport", "Maintenance", "Other"];

function Expenses({ onSubmit }: { onSubmit: ReturnType<typeof useStore>["recordExpense"] }) {
  const { expenses, cash } = useStore();
  const [category, setCategory] = useState<ExpenseCategory>("Labor");
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [msg, setMsg] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSubmit({ category, amount, description, payment_method: method });
    if (res) {
      setMsg(`✓ ${res.id} logged — net profit reduced by ${formatTZS(amount)}`);
      setAmount(0); setDescription(""); setCategory("Labor"); setMethod("cash");
    } else {
      setMsg("Amount must be greater than 0.");
    }
    setTimeout(() => setMsg(null), 3500);
  };

  return (
    <div className="grid lg:grid-cols-5 gap-4">
      <form onSubmit={submit} className="lg:col-span-2 bg-surface border rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-bold text-lg flex items-center gap-2"><Receipt className="w-5 h-5 text-primary" /> Log Expense</h2>
          <p className="text-xs text-muted-foreground">Deducts cash and directly reduces net profit.</p>
        </div>
        <Field label="Category">
          <div className="grid grid-cols-3 gap-2">
            {expenseCategories.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)}
                className={`py-2 rounded-lg border text-xs font-semibold ${category === c ? "bg-primary text-white border-primary" : "bg-background"}`}>
                {c}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Amount (TZS)">
          <input required type="number" min={1} value={amount} onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            className="w-full px-3 py-2 rounded-lg border bg-background" />
        </Field>
        <Field label="Description">
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Weekly cleaner wages"
            className="w-full px-3 py-2 rounded-lg border bg-background" />
        </Field>
        <Field label="Payment Method">
          <div className="grid grid-cols-2 gap-2">
            {(["cash", "bank"] as PaymentMethod[]).map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)}
                className={`py-2 rounded-lg border text-sm font-semibold capitalize ${method === m ? "bg-foreground text-background border-foreground" : "bg-background"}`}>
                {m}
              </button>
            ))}
          </div>
        </Field>
        <div className="bg-muted rounded-xl p-3 text-xs">
          <div className="flex justify-between"><span className="text-muted-foreground">Working capital after</span><span className="font-mono font-semibold">{formatTZS(cash - amount)}</span></div>
        </div>
        <button className="w-full bg-primary text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 hover:opacity-90">
          <Plus className="w-4 h-4" /> Record Expense
        </button>
        {msg && <div className="text-xs text-center font-semibold text-primary">{msg}</div>}
      </form>

      <div className="lg:col-span-3 bg-surface border rounded-2xl p-5">
        <h2 className="font-bold mb-4">Expense Log</h2>
        {expenses.length === 0 ? (
          <div className="text-xs text-muted-foreground text-center py-10">No expenses logged yet.</div>
        ) : (
          <Paged items={expenses}>{(shownExpenses) => (<div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground border-b">
                <tr className="text-left">
                  <th className="py-2 pr-3">Date</th>
                  <th className="pr-3">ID</th>
                  <th className="pr-3">Category</th>
                  <th className="pr-3">Description</th>
                  <th className="pr-3">Method</th>
                  <th className="pr-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shownExpenses.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 text-muted-foreground">{new Date(e.date).toLocaleDateString()}</td>
                    <td className="pr-3 font-mono text-xs">{e.id}</td>
                    <td className="pr-3"><span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 text-xs font-semibold">{e.category}</span></td>
                    <td className="pr-3 text-muted-foreground">{e.description || "—"}</td>
                    <td className="pr-3 capitalize text-xs">{e.payment_method}</td>
                    <td className="pr-3 text-right font-semibold text-red-500">− {formatTZS(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>)}</Paged>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <div className="text-muted-foreground mb-1 font-medium">{label}</div>
      {children}
    </label>
  );
}

function IncomeStatement({
  grossRevenue, cogs, grossProfit, opex, netProfit, purchases, expenses,
}: {
  grossRevenue: number; cogs: number; grossProfit: number; opex: number; netProfit: number;
  purchases: ReturnType<typeof useStore>["purchases"];
  expenses: ReturnType<typeof useStore>["expenses"];
}) {
  const margin = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 100) : 0;

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 bg-surface border rounded-2xl p-6">
        <h2 className="font-bold text-lg flex items-center gap-2 mb-1"><FileBarChart className="w-5 h-5 text-primary" /> Profit & Loss Statement</h2>
        <p className="text-xs text-muted-foreground mb-5">All-time summary of revenue and expenses.</p>

        <table className="w-full text-sm">
          <tbody>
            <PLRow label="Gross Revenue" note="Recorded sales, net of refunds" value={formatTZS(grossRevenue)} tone="success" bold />
            <PLRow label="Less: Cost of Goods Sold" note="Cost of sold units, net of refunds" value={`(${formatTZS(cogs)})`} tone="danger" />
            <tr className="border-t"><td className="py-3 font-bold">Gross Profit</td><td /><td className={`py-3 text-right font-bold ${grossProfit >= 0 ? "text-emerald-600" : "text-red-500"}`}>{formatTZS(grossProfit)}</td></tr>
            <PLRow label="Less: Operational Expenses" note="Labor, utilities, transport, maintenance" value={`(${formatTZS(opex)})`} tone="danger" />
            <tr className="border-t-2 border-foreground">
              <td className="py-4 font-black text-base">Net Profit</td>
              <td />
              <td className={`py-4 text-right font-black text-base ${netProfit >= 0 ? "text-emerald-600" : "text-red-500"}`}>{formatTZS(netProfit)}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-5 grid grid-cols-3 gap-3 text-center">
          <Kpi label="Revenue" value={formatTZS(grossRevenue)} />
          <Kpi label="Net Margin" value={`${margin}%`} tone={netProfit >= 0 ? "success" : "danger"} />
          <Kpi label="OpEx Ratio" value={`${grossRevenue > 0 ? Math.round((opex / grossRevenue) * 100) : 0}%`} />
        </div>
      </div>

      <div className="bg-surface border rounded-2xl p-5">
        <h3 className="font-bold mb-3">Ledger Notes</h3>
        <ul className="text-xs text-muted-foreground space-y-2">
          <li>• Purchases move value from <b>Cash</b> to <b>Inventory</b> — Net Profit is unchanged.</li>
          <li>• Expenses reduce <b>Cash</b> and <b>Net Profit</b> immediately.</li>
          <li>• Wallet top-ups increase <b>Cash</b> and <b>Wallet Liabilities</b> equally.</li>
          <li>• Food orders convert <b>Liabilities</b> into <b>Revenue</b>.</li>
        </ul>
        <div className="mt-4 border-t pt-3 text-xs">
          <div className="flex justify-between"><span className="text-muted-foreground">Purchases recorded</span><span className="font-semibold">{purchases.length}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Expenses logged</span><span className="font-semibold">{expenses.length}</span></div>
        </div>
      </div>
    </div>
  );
}

function PLRow({ label, note, value, tone, bold }: { label: string; note: string; value: string; tone: "success" | "danger"; bold?: boolean }) {
  return (
    <tr>
      <td className={`py-2 ${bold ? "font-semibold" : ""}`}>{label}<div className="text-xs text-muted-foreground font-normal">{note}</div></td>
      <td />
      <td className={`py-2 text-right font-mono ${tone === "success" ? "text-emerald-600" : "text-red-500"}`}>{value}</td>
    </tr>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: "success" | "danger" }) {
  const color = tone === "success" ? "text-emerald-600" : tone === "danger" ? "text-red-500" : "text-foreground";
  return (
    <div className="bg-muted rounded-xl p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`text-lg font-black mt-1 ${color}`}>{value}</div>
    </div>
  );
}

function Books(props: Parameters<typeof buildLedger>[0]) {
  const entries = useMemo(() => buildLedger(props), [props.orders, props.purchases, props.vendorPayments, props.expenses, props.cogs, props.costEntries, props.cash, props.bank, props.walletLiabilities, props.inventoryValue, props.walletReceivables, props.walletPayouts, props.walletTopups, props.fundTransfers]);
  const tb = useMemo(() => trialBalance(entries), [entries]);
  const bal = useMemo(() => balances(entries), [entries]);
  const [account, setAccount] = useState<AccountCode>("1000");
  const b = (c: AccountCode) => bal[c] ?? 0;
  const assets = b("1000") + b("1010") + b("1100") + b("1200") + b("1300");
  const liabilities = -b("2000") - b("2100") - b("2200");
  const profit = -(b("4000") + b("5000") + b("6000"));
  const equity = -b("3000") - b("3100") + profit;
  let running = 0;
  const rows = entries.flatMap((e) => e.lines.filter((l) => l.account === account).map((l) => {
    running += l.debit - l.credit;
    return { id: e.id + l.account + l.debit + l.credit, date: e.date, memo: e.memo, debit: l.debit, credit: l.credit, balance: running };
  }));
  const amt = (n: number) => (n ? num(n) : "—");
  const ok = assets === liabilities + equity;
  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">All amounts are in Tanzanian shillings (TZS).</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="bg-surface border rounded-2xl p-5 min-w-0">
          <h2 className="font-bold text-lg mb-1">Business Summary</h2>
          <p className="text-xs text-muted-foreground mb-4">What you have, what you still owe, and what the business is worth now.</p>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">1. Money & stock you have</h3>
          <BsRow label="Cash in the drawer" value={b("1000")} />
          <BsRow label="Bank & mobile money" value={b("1010")} />
          <BsRow label="Unpaid bills customers owe you" value={b("1100")} />
          <BsRow label="Stock available to sell" value={b("1200")} />
          {b("1300") !== 0 && <BsRow label="Input VAT to claim (TRA)" value={b("1300")} />}
          <BsRow label="Total you have" value={assets} bold />
          <div className="h-3" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">2. Money you still owe</h3>
          <BsRow label="Customer wallet money not yet used" note="Customers prepaid this — you still owe them food or drinks." value={-b("2000")} />
          <BsRow label="Supplier bills to pay" value={-b("2100")} />
          {b("2200") !== 0 && <BsRow label="VAT collected on sales, owed to TRA" value={-b("2200")} />}
          <BsRow label="Total you owe" value={liabilities} bold />
          <div className="h-3" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">3. Your business value</h3>
          <BsRow label="Starting value" note="Money & stock already in the business before these records began (older cash, stock, top-ups, transfers). Not new income." value={-b("3000")} />
          <BsRow label="Profit since records began" value={profit} />
          <BsRow label="Business value now" note="Total you have − total you owe" value={equity} bold />
          <div className={`mt-4 rounded-xl px-3 py-2 text-xs font-semibold ${ok ? "bg-emerald-500/10 text-emerald-700" : "bg-destructive/10 text-destructive"}`}>
            {ok ? `✓ Figures agree: ${num(assets)} you have = ${num(liabilities)} you owe + ${num(equity)} business value` : "Figures do not agree — please contact support"}
          </div>
        </div>
        <div className="bg-surface border rounded-2xl p-5 min-w-0">
          <h2 className="font-bold text-lg mb-1">Trial Balance</h2>
          <p className="text-xs text-muted-foreground mb-4">Every shilling recorded twice: total debits must equal total credits.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-muted-foreground border-b"><tr className="text-left"><th className="py-2">Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
              <tbody className="divide-y">
                {tb.rows.map((r) => (
                  <tr key={r.code} className="cursor-pointer hover:bg-muted/40" onClick={() => setAccount(r.code)}>
                    <td className="py-2"><span className="text-muted-foreground font-mono text-xs mr-2">{r.code}</span>{r.name}</td>
                    <td className="text-right font-mono">{amt(r.debit)}</td>
                    <td className="text-right font-mono">{amt(r.credit)}</td>
                  </tr>
                ))}
                <tr className="font-bold"><td className="py-2">Total</td><td className="text-right font-mono">{num(tb.debit)}</td><td className="text-right font-mono">{num(tb.credit)}</td></tr>
              </tbody>
            </table>
          </div>
          <div className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${tb.balanced ? "bg-emerald-500/10 text-emerald-700" : "bg-destructive/10 text-destructive"}`}>
            {tb.balanced ? "Debits equal credits" : "Debits and credits differ"}
          </div>
        </div>
      </div>
      <div className="bg-surface border rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b flex flex-wrap items-center justify-between gap-3 bg-muted/30">
          <h2 className="font-bold">General Ledger</h2>
          <select aria-label="Account" value={account} onChange={(e) => setAccount(e.target.value as AccountCode)} className="h-10 rounded-lg border bg-background px-3 text-sm">
            {(Object.keys(ACCOUNTS) as AccountCode[]).map((c) => <option key={c} value={c}>{c} · {ACCOUNTS[c].name}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground border-b"><tr className="text-left"><th className="px-4 py-2">Date</th><th>Description</th><th className="text-right">In (Dr)</th><th className="text-right">Out (Cr)</th><th className="text-right pr-4">Balance</th></tr></thead>
            <tbody className="divide-y">
              {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">No entries for this account yet.</td></tr>}
              {rows.slice().reverse().map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 text-xs text-muted-foreground whitespace-nowrap">{r.date ? new Date(r.date).toLocaleDateString() : "Opening"}</td>
                  <td className="text-xs min-w-[12rem]">{r.memo}</td>
                  <td className="text-right font-mono">{amt(r.debit)}</td>
                  <td className="text-right font-mono">{amt(r.credit)}</td>
                  <td className="text-right pr-4 font-mono font-semibold">{num(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Plain number with thousands separators, no currency sign; never "-0". */
const num = (n: number) => (Math.round(n) || 0).toLocaleString("en-US");

function BsRow({ label, note, value, bold }: { label: string; note?: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1.5 text-sm ${bold ? "border-t font-bold" : ""}`}>
      <span className="min-w-0">{label}{note && <span className="block text-xs font-normal text-muted-foreground">{note}</span>}</span>
      <span className="font-mono shrink-0">{num(value)}</span>
    </div>
  );
}
