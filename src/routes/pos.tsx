import { maxLineQty, remainingStock } from "@/lib/pos-stock";
import { ItemIcon } from "@/components/item-icon";
import { storeFeatures } from "@/lib/store-modules";
import { LipaNumbersList } from "@/components/lipa-numbers";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Search, User, Wallet, Plus, Minus, Trash2, Printer, ArrowUpCircle, CheckCircle2, X, Banknote, Download, Receipt, QrCode, Smartphone, RotateCcw, MessageSquare, WifiOff, CloudUpload, ClipboardCheck, Save, ListOrdered, ScanBarcode, Camera, BedDouble } from "lucide-react";
import { useStore, formatTZS, type Product, type Profile, type Order } from "@/lib/store";
import { StaffShell } from "@/components/staff-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadReceipt, printReceipt, printBill, type ReceiptExtras } from "@/lib/receipt";
import { QRScannerModal } from "@/components/qr-scanner-modal";
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal";
import { useHardwareScanner } from "@/lib/use-hardware-scanner";
import { scanBeep, scanErrorBeep } from "@/lib/scan-feedback";
import { productDepartment, deptLabel } from "@/lib/pack-units";
import { useExpiry } from "@/lib/use-expiry";
import { PayDialog } from "@/components/pay-dialog";
import { isStaleShift } from "@/lib/shift-controls";
import { StaffCredit } from "@/components/staff-credit";
import { ReturnDialog } from "@/components/return-dialog";
import { isRetail, waiterCanTakePayment, waiterWalletOnly } from "@/lib/business-rules";
import { walletSettlement, wholeAmount } from "@/lib/pos-payments";
import { saleTax } from "@/lib/vat";
import { WalletPinDialog } from "@/components/wallet-pin-dialog";
import { ReceiptScannerModal } from "@/components/receipt-scanner-modal";
import { FiscalTillLine, FiscalLastReceipt } from "@/components/fiscal-pos";
import { useFiscalTill } from "@/hooks/use-fiscal";
import { IncomingLipa, type LipaCheck } from "@/components/incoming-lipa";
import { Switch } from "@/components/ui/switch";
import { PosRoomBoard } from "@/components/hotel/pos-room-board";
import { FolioDialog } from "@/components/hotel/folio-dialog";
import { hasRooms, canCheckOut, folio } from "@/lib/hotel";

export const Route = createFileRoute("/pos")({
  component: POS,
  head: () => ({ meta: [{ title: "Walk-in POS — BytePay Staff" }, { name: "description", content: "Point of sale with wallet, cash and mobile money (Lipa Namba), receipts, refunds and offline queue." }, { property: "og:title", content: "Walk-in POS — BytePay Staff" }, { property: "og:description", content: "Point of sale with wallet, cash and mobile money (Lipa Namba), receipts, refunds and offline queue." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
});

type Line = { product: Product; qty: number };
type Mode = "wallet" | "cash";
type Tender = "cash" | "mobile";

function POS() {
  const { currentUser, sessionReady, products, profiles, findCustomer, posSale, posCashSale, topUp, reverseSale, recordVoid, sendReceiptMessage,
    availablePlates, activeShift, isOnline, pendingSales, enqueueSale, syncOutbox, hasStaffRole, verifyWalletPin,
    waiterTablesEnabled, waiterForTable, can, store, scanWalletCustomer, requestRefund, tableAssignments, openBills, saveBill, closeBill, hotelStays, chargeToRoom } = useStore();
  const navigate = useNavigate();
  const retail = isRetail(store?.business_type);
  const features = storeFeatures(store);
  const [selectedMode, setMode] = useState<Mode>("wallet");
  useEffect(() => { setMode(retail ? "cash" : "wallet"); }, [retail]);
  const qrOnly = can("pos.wallet_qr") && !can("pos.wallet");
  const walletAllowed = can("pos.wallet") || qrOnly;
  const walletOnly = waiterWalletOnly(currentUser?.staff_role, store);
  const mode = walletOnly ? "wallet" : walletAllowed ? selectedMode : "cash";
  const [query, setQuery] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [customer, setCustomer] = useState<Profile | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [pinCustomer, setPinCustomer] = useState<Profile | null>(null); // awaiting wallet-PIN unlock
  const [walletUnlocked, setWalletUnlocked] = useState<string[]>([]); // customer ids unlocked this session
  const [lines, setLines] = useState<Line[]>([]);
  const [category, setCategory] = useState<string>("All");
  const [topupAmt, setTopupAmt] = useState<number>(10000);
  const [topupTender, setTopupTender] = useState<Tender>("cash");
  const [topupRef, setTopupRef] = useState<string>("");
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [changePhone, setChangePhone] = useState("");
  const [allowDebt, setAllowDebt] = useState(false);
  const [cashName, setCashName] = useState<string>("");
  const [tender, setTender] = useState<Tender>("cash");
  const [mobileRef, setMobileRef] = useState<string>("");
  const [lipaCheck, setLipaCheck] = useState<LipaCheck>("none");
  const lipaBlock = tender === "mobile" ? (lipaCheck === "used" ? "This Lipa receipt was already used" : lipaCheck === "missing" ? "SMS not received yet — wait or tap Accept without SMS" : lipaCheck === "checking" ? "Still checking the Lipa receipt" : "") : "";
  const saleRef = tender === "mobile" && lipaCheck === "override" ? `${mobileRef.trim()} (unconfirmed)` : mobileRef;
  const [refScan, setRefScan] = useState(false);
  const [kitchenNote, setKitchenNote] = useState("");
  const [prepare, setPrepare] = useState(false);
  const [productKind, setProductKind] = useState("all");
  const [tableNo, setTableNo] = useState<string>("");
  const [toast, setToast] = useState<string>("");
  const [lastReceipt, setLastReceipt] = useState<{ order: Order; extras: ReceiptExtras } | null>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const [billLabel, setBillLabel] = useState("");
  const [waiterId, setWaiterId] = useState("");
  const [showBill, setShowBill] = useState(false);
  const [showTabs, setShowTabs] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  // Hotel: a bill can be charged to a checked-in guest's room instead of being paid now.
  const hotel = hasRooms(store?.business_type);
  const showRooms = hotel && canCheckOut(currentUser?.staff_role);
  const [roomService, setRoomService] = useState(false);
  const [roomStayId, setRoomStayId] = useState("");
  const [roomBill, setRoomBill] = useState(false);
  const inHouse = hotelStays.filter((x) => x.status === "checked_in");
  const roomStay = roomService ? inHouse.find((x) => x.id === roomStayId) ?? null : null;

  useEffect(() => {
    if (sessionReady && !currentUser) navigate({ to: "/" });
    else if (currentUser && currentUser.role !== "staff") navigate({ to: "/dashboard" });
  }, [currentUser, navigate]);

  const freshCustomer = customer ? profiles.find((p) => p.id === customer.id) ?? null : null;

  // Shops use only the POS sections the owner set (e.g. via the Excel "POS section" column);
  // groceries are never guessed into a "Food" tab. Hospitality keeps its Food/Drinks/Resale tabs.
  const sectionOf = useCallback((p: Product): string => (retail ? p.department ?? "" : productDepartment(p)), [retail]);
  const departments = useMemo(() => Array.from(new Set(products.map(sectionOf))).filter(Boolean), [products, sectionOf]);
  const categories = useMemo(() => ["All", ...Array.from(new Set(products.filter((p) => productKind === "all" || sectionOf(p) === productKind).map((p) => p.category)))], [products, productKind, sectionOf]);
  const [itemSearch, setItemSearch] = useState("");
  // Search text and barcode lookups are prepared once per catalog change, not on every keystroke.
  const searchIndex = useMemo(() => products.map((p) => ({ p, dep: sectionOf(p), hay: `${p.name} ${p.sku ?? ""} ${p.barcode ?? ""}`.toLowerCase() })), [products, sectionOf]);
  const codeIndex = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of products) for (const c of [p.barcode, p.sku]) { const k = c?.trim().toLowerCase(); if (k && !m.has(k)) m.set(k, p); }
    return m;
  }, [products]);
  const searchText = useDeferredValue(itemSearch).trim().toLowerCase();
  const inBillIds = useMemo(() => new Set(lines.map((l) => l.product.id)), [lines]);
  // Shops hide items with no stock from the default grid; search and scan still find them as "Out of stock".
  const hideEmpty = retail && !searchText;
  const filtered = useMemo(() => searchIndex.filter((x) => (category === "All" || x.p.category === category) && (productKind === "all" || x.dep === productKind) && (!searchText || x.hay.includes(searchText)) && (!hideEmpty || inBillIds.has(x.p.id) || (availablePlates(x.p.id) ?? 1) > 0)).map((x) => x.p), [searchIndex, category, productKind, searchText, hideEmpty, inBillIds, availablePlates]);
  const PAGE = 48;
  const [shownCount, setShownCount] = useState(PAGE);
  useEffect(() => { setShownCount(PAGE); }, [category, productKind, searchText]);
  const visible = filtered.slice(0, shownCount);
  const isWaiter = currentUser?.staff_role === "waiter";
  const canTakePayment = waiterCanTakePayment(currentUser?.staff_role, store);
  const servers = profiles.filter((p) => p.role === "staff" && !p.disabled);
  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  const toItems = () => lines.map((l) => ({ product_id: l.product.id, name: l.product.name, price: l.product.price, qty: l.qty }));
  const resetBill = (orderId?: string) => {
    if (billId) closeBill(billId, "paid", orderId);
    setBillId(null); setBillLabel(""); setTableNo(""); setWaiterId(""); setPayOpen(false); setShowBill(false); setRoomService(false); setRoomStayId("");
  };
  const pickRoom = (stayId: string) => {
    const st = inHouse.find((x) => x.id === stayId);
    setRoomStayId(st?.id ?? ""); setTableNo(st ? `Room ${st.room_no}` : ""); setBillLabel(st?.guest_name ?? ""); setPayOpen(false);
  };
  const toggleRoomService = (on: boolean) => { setRoomService(on); setRoomStayId(""); setTableNo(""); setBillLabel(""); setPayOpen(false); };
  const doChargeRoom = () => {
    if (!roomStay) { showToast("Choose the guest's room first"); return; }
    if (!lines.length) return;
    const res = chargeToRoom({ stayId: roomStay.id, items: toItems(), kitchen_note: kitchenNote, ...(waiterId ? { waiter_id: waiterId } : {}) });
    if (!res.ok) { showToast(res.reason); return; }
    showToast(`Added to Room ${roomStay.room_no} bill`);
    setLines([]); setKitchenNote(""); resetBill(res.order.id);
  };
  const doSaveBill = () => {
    if (!lines.length) return;
    const res = saveBill({ id: billId ?? undefined, label: billLabel, table_no: tableNo, waiter_id: waiterId || (isWaiter ? currentUser?.id : waiterForTable(tableNo)?.waiter_id), items: toItems(), kitchen_note: kitchenNote });
    if (!res.ok) { showToast(res.reason); return; }
    showToast(`Bill saved · ${res.bill.label}`);
    setLines([]); setKitchenNote(""); setBillId(null); setBillLabel(""); setTableNo(""); setWaiterId(""); setPayOpen(false); setShowBill(false); setRoomService(false); setRoomStayId("");
  };
  const openSavedBill = (id: string) => {
    const b = openBills.find((x) => x.id === id);
    if (!b) return;
    const next: Line[] = [];
    for (const it of b.items) {
      const prod = products.find((p) => p.id === it.product_id) ?? { id: it.product_id, store_id: b.store_id, name: it.name, description: "", price: it.price, category: "", emoji: "🍽️", gradient: "" };
      next.push({ product: { ...prod, price: it.price }, qty: it.qty });
    }
    setLines(next); setBillId(b.id); setBillLabel(b.label); setTableNo(b.table_no ?? ""); setWaiterId(b.waiter_id ?? ""); setKitchenNote(b.kitchen_note ?? "");
    const guestRoom = hotel ? inHouse.find((x) => `Room ${x.room_no}` === b.table_no) : undefined;
    setRoomService(!!guestRoom); setRoomStayId(guestRoom?.id ?? "");
    setShowTabs(false); setShowBill(true);
  };
  const cancelSavedBill = (id: string) => {
    if (!window.confirm("Remove this saved bill? Use this only if the customer left without ordering.")) return;
    closeBill(id, "cancelled");
    if (id === billId) { setLines([]); setBillId(null); setBillLabel(""); }
    showToast("Saved bill removed");
  };
  useEffect(() => { if (retail) setPrepare(false); }, [retail]);
  // Same rule as the sale itself (vat.ts): exclusive VAT is added here so the cashier collects the right amount.
  const tax = useMemo(() => saleTax(lines.map((l) => ({ product_id: l.product.id, price: l.product.price, qty: l.qty, tax_code: l.product.tax_code })), store, () => undefined), [lines, store]);
  const total = tax.total;
  const change = Math.max(0, cashReceived - total);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (freshCustomer || qrOnly) return [] as Profile[];
    return profiles
      .filter((p) => p.role === "customer" && !p.disabled && (customerFilter === "all" || customerFilter === "credit" && p.wallet_balance > 0 || customerFilter === "debt" && p.wallet_balance < 0) && (!q || p.full_name.toLowerCase().includes(q) || p.phone.includes(q) || p.id.toLowerCase().includes(q)))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [query, profiles, freshCustomer, customerFilter, qrOnly]);

  const lineItems = lines.map((l) => ({ product_id: l.product.id, qty: l.qty }));
  const capFor = (id: string) => maxLineQty(availablePlates(id), id, openBills, billId);
  const addLine = (p: Product): boolean => {
    const cap = capFor(p.id);
    const have = lines.find((l) => l.product.id === p.id)?.qty ?? 0;
    // Out-of-stock items are found but never sold below zero: restock (Inventory → purchase) first.
    if (have + 1 > cap) { showToast(cap <= 0 ? `${p.name} is out of stock (0 available) — restock it in Inventory first` : `Only ${cap} ${p.name} left`); return false; }
    setLines((prev) => {
      const f = prev.find((l) => l.product.id === p.id);
      return f ? prev.map((l) => l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l) : [...prev, { product: p, qty: 1 }];
    });
    return true;
  };
  const setLineQty = (id: string, qty: number) => {
    const cap = capFor(id);
    if (qty > cap) { showToast(`Only ${cap} left`); qty = cap; }
    const line = lines.find((l) => l.product.id === id);
    if (line && qty < line.qty) recordVoid({ product_id: id, name: line.product.name, price: line.product.price, qty: line.qty - Math.max(0, qty) });
    setLines((prev) => qty <= 0 ? prev.filter((l) => l.product.id !== id) : prev.map((l) => l.product.id === id ? { ...l, qty } : l));
  };

  const pickCustomer = (c: Profile) => {
    setQuery("");
    if (c.wallet_pin && (qrOnly || !walletUnlocked.includes(c.id))) { setPinCustomer(c); return; }
    setCustomer(c);
  };

  const onScan = (text: string) => {
    setShowScanner(false);
    const c = qrOnly ? scanWalletCustomer(text) : findCustomer(text) ?? profiles.find((p) => p.role === "customer" && p.id === text) ?? null;
    if (c) { pickCustomer(c); showToast(`Loaded ${c.full_name}`); }
    else showToast("QR did not match a customer");
  };

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2500); };
  // Expired stock can never stay in the basket, however it was added.
  const expiry = useExpiry();
  useEffect(() => {
    const bad = lines.find((l) => { const e = expiry.get(l.product.id); return e && e.expired > 0 && l.qty > e.sellable; });
    if (!bad) return;
    const left = expiry.get(bad.product.id)!.sellable;
    setLines((prev) => prev.flatMap((l) => l.product.id !== bad.product.id ? [l] : left > 0 ? [{ ...l, qty: left }] : []));
    showToast(`${bad.product.name}: expired stock cannot be sold (${left} good left)`);
  }, [lines, expiry]);
  const [showBarcode, setShowBarcode] = useState(false);
  const scanProduct = (raw: string) => {
    const code = raw.trim().toLowerCase();
    if (!code) return false;
    const p = codeIndex.get(code);
    if (!p) { showToast(`No item with barcode ${raw.trim()}`); scanErrorBeep(); return false; }
    if (!addLine(p)) { scanErrorBeep(); return false; }
    return true;
  };
  useHardwareScanner((code) => { if (!showScanner && scanProduct(code)) { scanBeep(); setItemSearch(""); } }, !showScanner && !showBarcode);

  const walletShort = freshCustomer ? Math.max(0, total - freshCustomer.wallet_balance) : 0;
  const [splitCash, setSplitCash] = useState<number>(0);
  useEffect(() => {
    // Cashiers get "Pay later" pre-checked when the wallet is short; waiters choose it themselves.
    const autoDebt = !isWaiter && walletShort > 0 && Math.max(0, store?.customer_debt_limit ?? 0) > 0;
    setSplitCash(autoDebt ? 0 : Math.min(total, walletShort));
    setAllowDebt(autoDebt);
  }, [walletShort, total, isWaiter, store?.customer_debt_limit]);

  const requireShift = () => {
    if (!activeShift) { showToast("Open a shift first"); return false; }
    return true;
  };

  /** Owner can switch the print window off (Settings → Receipts); Reprint under "Last receipt" still works. */
  const autoPrint = store?.auto_print_receipt !== false;
  const doWalletSale = () => {
    if (!canTakePayment) { showToast("Payments are taken by the cashier — save the bill instead"); return; }
    if (walletOnly && walletShort > 0) { showToast("Wallet balance is not enough — save the bill for the cashier"); return; }
    if (!walletAllowed || !freshCustomer || !lines.length) return;
    if (walletShort > 0 && splitCash > 0 && lipaBlock) { showToast(lipaBlock); return; }
    if (qrOnly && !isOnline) { showToast("QR wallet payments need a connection; use cash or ask a cashier"); return; }
    if (!requireShift()) return;
    const items = lines.map((l) => ({ product_id: l.product.id, name: l.product.name, price: l.product.price, qty: l.qty }));
    const cashPortion = walletShort > 0 ? splitCash : 0;
    if (!isOnline && !allowDebt) {
      enqueueSale({ kind: "wallet", customer_id: freshCustomer.id, customer_name: freshCustomer.full_name, items, cash_portion: cashPortion, tender, reference: saleRef, table_no: tableNo.trim() || undefined, kitchen_note: kitchenNote, prepare });
      showToast("Offline — sale queued to outbox");
      setLines([]); setSplitCash(0); setMobileRef("");
      return;
    }
    const res = posSale({ customerId: freshCustomer.id, items, cashPortion, tender, reference: saleRef, table_no: tableNo.trim() || undefined, kitchen_note: kitchenNote, prepare, waiter_id: waiterId || undefined, allowDebt });
    if (!res.ok) { showToast(res.reason); return; }
    const extras: ReceiptExtras = { paymentMode: cashPortion > 0 ? "cash" : "wallet", cashierName: currentUser?.full_name, cashReceived: cashPortion || undefined, change: 0 };
    setLastReceipt({ order: res.order, extras });
    void fiscal.send(res.order);
    if (autoPrint) printReceipt(res.order, { ...extras, store });
    setLines([]); setSplitCash(0); setMobileRef(""); setKitchenNote(""); resetBill(res.order.id);
    if (qrOnly) { setCustomer(null); setWalletUnlocked([]); }
    showToast(`Sale ${res.order.receipt_no ?? res.order.id}${autoPrint ? " — receipt printed" : " saved"}`);
  };

  const [payDialog, setPayDialog] = useState(false);
  const [channel, setChannel] = useState("");
  const keys = useRef((_: string) => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!["F1", "F2", "F3", "F4", "F8"].includes(e.key)) return; e.preventDefault(); if (!e.repeat) keys.current(e.key); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  keys.current = (key) => {
    if (payDialog) return;
    if (key === "F2") document.querySelector<HTMLInputElement>('[aria-label="Find product"]')?.focus();
    else if (key === "F3") setShowBarcode(true);
    else if (key === "F4") { if (lines.length) doSaveBill(); }
    else if (key === "F8") { if (lastReceipt) printReceipt(lastReceipt.order, { ...lastReceipt.extras, store }); }
    else if (!lines.length || roomService || !canTakePayment || walletOnly) return;
    else if (payOpen && mode === "cash" && tender === "mobile") doCashSale(false);
    else setPayDialog(true);
  };

  const doCashSale = (saveChange: boolean, received = cashReceived) => {
    const change = Math.max(0, received - total);
    if (walletOnly) { showToast("Waiters take wallet payments only — save the bill for the cashier"); return; }
    if (!canTakePayment) { showToast("Payments are taken by the cashier — save the bill instead"); return; }
    if (lines.length === 0) return;
    if (!Number.isFinite(received) || received < total) { showToast("Enter the full amount received"); return; }
    if (lipaBlock) { showToast(lipaBlock); return; }
    if (saveChange && change > 0 && changePhone.replace(/\D/g, "").length < 9) { showToast("Enter the customer phone number to save their credit"); return; }
    if (!requireShift()) return;
    const effectiveReceived = received;
    const items = lines.map((l) => ({ product_id: l.product.id, name: l.product.name, price: l.product.price, qty: l.qty }));
    if (!isOnline && !saveChange) {
      enqueueSale({ kind: "cash", customer_name: cashName.trim() || "Walk-in", items, cash_received: effectiveReceived, tender, reference: saleRef, table_no: tableNo.trim() || undefined, kitchen_note: kitchenNote, prepare });
      showToast("Offline — sale queued to outbox");
      setLines([]); setCashReceived(0); setCashName(""); setMobileRef("");
      return;
    }
    const res = posCashSale({ channel: tender === "mobile" ? channel || undefined : undefined, items, cashReceived: effectiveReceived, customerName: cashName.trim() || (tender === "mobile" ? "Mobile Money" : "Walk-in Cash"), tender, reference: saleRef, table_no: tableNo.trim() || undefined, kitchen_note: kitchenNote, prepare, waiter_id: waiterId || undefined, changeCustomer: saveChange && change > 0 ? { phone: changePhone, name: cashName || billLabel } : undefined });
    if (!res.ok) { showToast(res.reason); return; }
    const extras: ReceiptExtras = { paymentMode: "cash", cashReceived: effectiveReceived, change, cashierName: currentUser?.full_name };
    setLastReceipt({ order: res.order, extras });
    void fiscal.send(res.order);
    if (autoPrint) printReceipt(res.order, { ...extras, store });
    setLines([]); setCashReceived(0); setCashName(""); setMobileRef(""); setKitchenNote(""); setChangePhone(""); resetBill(res.order.id);
    showToast(saveChange && change > 0 ? `${formatTZS(change)} saved as customer credit` : tender === "mobile" && change > 0 ? `Payment saved · give customer ${formatTZS(change)} cash change` : `Payment saved${autoPrint ? " · receipt printed" : ""}`);
  };

  const doTopUp = () => {
    if (!freshCustomer || topupAmt <= 0) return;
    if (topupTender === "mobile" && !topupRef.trim()) { showToast("Mobile reference required"); return; }
    topUp(freshCustomer.id, topupAmt, topupTender === "mobile" ? "Mobile money top-up" : "Cash top-up at counter", topupTender, topupRef);
    showToast(`Topped up ${formatTZS(topupAmt)} to ${freshCustomer.full_name}`);
    setTopupRef("");
  };

  const doRefund = () => {
    if (!lastReceipt) return;
    const reason = window.prompt("Reason for refund/reversal?", "Customer refund") ?? "";
    if (!reason) return;
    const res = reverseSale(lastReceipt.order.id, reason);
    if (!res.ok) { showToast(res.reason); return; }
    void fiscal.send(res.order);
    if (autoPrint) printReceipt(res.order, { paymentMode: lastReceipt.extras.paymentMode, cashierName: currentUser?.full_name, store });
    setLastReceipt({ order: res.order, extras: { paymentMode: lastReceipt.extras.paymentMode, cashierName: currentUser?.full_name } });
    showToast(`Credit note ${res.order.receipt_no ?? res.order.id} issued`);
  };

  const doRequestRefund = () => {
    if (!lastReceipt) return;
    const reason = window.prompt("Reason for refund request?") ?? "";
    if (!reason.trim()) return;
    const result = requestRefund(lastReceipt.order.id, reason);
    showToast(result.ok ? "Refund request sent to manager" : result.reason);
  };

  const doSendReceipt = (channel: "sms" | "whatsapp") => {
    if (!lastReceipt) return;
    const log = sendReceiptMessage(lastReceipt.order, channel);
    if (!log) { showToast("No phone on file for this customer"); return; }
    showToast(`${channel === "sms" ? "SMS" : "WhatsApp"} receipt sent to ${log.to_phone}`);
  };

  const doSync = () => {
    const r = syncOutbox();
    showToast(`Synced ${r.synced} sale${r.synced === 1 ? "" : "s"}${r.failed ? ` · ${r.failed} failed` : ""}`);
  };

  // Fiscal machine (EFD) of this till: nothing happens unless the owner added one in Settings → Fiscal machines.
  const fiscal = useFiscalTill(store?.id, can("pos.sell"));

  // F1 finishes the sale: first press opens payment, next press confirms it (see f1Ref below).
  const f1Ref = useRef<() => void>(() => {});
  const f1Busy = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F1") return;
      e.preventDefault(); // otherwise the browser opens its help page
      if (e.repeat || f1Busy.current) return; // a held key must never sell twice
      f1Busy.current = true;
      setTimeout(() => { f1Busy.current = false; }, 800);
      f1Ref.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!currentUser || currentUser.role !== "staff") return null;

  const debtLimit = Math.max(0, store?.customer_debt_limit ?? 0);
  const walletPreview = freshCustomer ? walletSettlement(freshCustomer.wallet_balance, total, walletShort > 0 ? splitCash : 0, debtLimit, allowDebt) : null;
  const canWallet = !!walletPreview?.ok && lines.length > 0 && total > 0;
  const canCash = lines.length > 0 && total > 0 && Number.isFinite(cashReceived) && cashReceived >= total;
  const canSaveCredit = change <= 0 || (can("customers.topup") && changePhone.replace(/\D/g, "").length >= 9);
  f1Ref.current = () => {
    if (roomService) return;
    if (!lines.length) { showToast("Add an item first"); return; }
    if (!canTakePayment) { showToast("Payments are taken at the cashier counter"); return; }
    if (!payOpen) { setPayOpen(true); showToast("Enter the amount, then press F1 again to finish the sale"); return; }
    if (mode === "wallet") { if (!canWallet) { showToast("Choose the customer first"); return; } doWalletSale(); return; }
    if (!canCash) { showToast("Enter the amount received first"); return; }
    doCashSale(false); // never turns the change into customer credit by accident
  };
  const creditedWaiter = waiterId ? servers.find((s) => s.id === waiterId)?.full_name : (tableNo.trim() ? waiterForTable(tableNo)?.waiter_name : undefined);

  const billPanel = (
    <div className="flex flex-col gap-4">
      {/* 1. Who is this bill for */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-xl truncate">{billId ? `Bill · ${billLabel}` : "New bill"}</h2>
        {billId && <span className="shrink-0 text-xs font-bold uppercase bg-amber-100 text-amber-800 px-2 py-1 rounded-full">Saved</span>}
      </div>
      {hotel && !retail && (
        <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-primary/30 bg-primary/5 px-3 py-2.5 cursor-pointer">
          <span className="min-w-0 flex items-center gap-2"><BedDouble className="w-5 h-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block font-semibold text-sm">Room service bill</span><span className="block text-xs text-muted-foreground">Add this bill to a guest's room</span></span></span>
          <Switch checked={roomService} onCheckedChange={toggleRoomService} aria-label="Room service bill" className="h-7 w-12 [&>span]:h-6 [&>span]:w-6 data-[state=checked]:[&>span]:translate-x-5" />
        </label>
      )}
      {roomService && (
        <div className="space-y-2">
          <label className="block text-sm font-medium">Guest room
            <select aria-label="Guest room" value={roomStayId} onChange={(e) => pickRoom(e.target.value)} className="mt-1 h-12 w-full min-w-0 rounded-md border bg-background px-3 text-base">
              <option value="">{inHouse.length ? "Choose room…" : "No guests checked in"}</option>
              {inHouse.map((x) => <option key={x.id} value={x.id}>{x.room_no} · {x.building ? `${x.building} · ` : ""}{x.guest_name}</option>)}
            </select>
          </label>
          {roomStay && (() => {
            const f = folio(roomStay);
            const canon = (v: string) => v.replace(/\D/g, "").replace(/^0/, "255");
            const walletDebt = Math.max(0, -(profiles.find((p) => p.role === "customer" && canon(p.phone) === canon(roomStay.phone))?.wallet_balance ?? 0));
            return (
              <div className="rounded-xl border bg-muted/40 text-sm divide-y">
                <div className="p-3 font-semibold"><span>Everything this guest owes</span></div>
                <DebtRow k={<><span>Room</span> · <span data-no-translate>{f.nights} × {formatTZS(roomStay.nightly_rate)}</span></>} v={f.room} />
                <DebtRow k="Room service and other charges" v={f.extras} />
                <DebtRow k="Paid so far" v={-f.paid} />
                {walletDebt > 0 && <DebtRow k="Customer account debt" v={walletDebt} />}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-3 font-bold"><span>Owes now</span><span data-no-translate className={f.balance + walletDebt > 0 ? "text-destructive" : ""}>{formatTZS(f.balance + walletDebt)}</span></div>
                {showRooms && <div className="p-2"><Button variant="outline" className="w-full min-h-11 h-auto whitespace-normal" onClick={() => setRoomBill(true)}>Open room bill · pay or check out</Button></div>}
              </div>
            );
          })()}
        </div>
      )}
      {!retail && !roomService && <div className="block text-sm font-medium">Table
        <div className="mt-1 grid grid-cols-2 gap-2">
          <select
            aria-label="Choose a table"
            value={tableAssignments.find((t) => t.table_no.toLowerCase() === tableNo.trim().toLowerCase())?.id ?? ""}
            onChange={(e) => {
              const t = tableAssignments.find((x) => x.id === e.target.value);
              if (!t) { setTableNo(""); setWaiterId(""); return; }
              setTableNo(t.table_no);
              setWaiterId(t.waiter_id);
            }}
            className="h-12 w-full rounded-md border bg-background px-3 text-base"
          >
            <option value="">Choose table…</option>
            {tableAssignments.filter((t) => !qrOnly || t.waiter_id === currentUser.id).map((t) => (
              <option key={t.id} value={t.id}>{t.table_no} · {t.waiter_name}{t.section ? ` (${t.section})` : ""}</option>
            ))}
          </select>
          <Input aria-label="Or type table name" value={tableNo} onChange={(e) => {
            const v = e.target.value;
            setTableNo(v);
            const t = tableAssignments.find((x) => x.table_no.toLowerCase() === v.trim().toLowerCase());
            if (t) setWaiterId(t.waiter_id);
          }} placeholder="Or type e.g. 4" className="h-12 text-base" />
        </div>
      </div>}
      {!roomService && <label className="block text-sm font-medium">Customer name
        <Input value={billLabel} onChange={(e) => setBillLabel(e.target.value)} placeholder="Optional" className="mt-1 h-12 text-base" />
      </label>}
      {!retail && !isWaiter && (
        <label className="block text-sm font-medium">Waiter who served
          <select value={waiterId} onChange={(e) => setWaiterId(e.target.value)} className="mt-1 w-full h-12 rounded-md border bg-background px-3 text-base">
            <option value="">{tableNo.trim() && waiterForTable(tableNo) ? `Table waiter · ${waiterForTable(tableNo)?.waiter_name}` : "No waiter (counter sale)"}</option>
            {servers.map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.staff_role ? ` · ${s.staff_role}` : ""}</option>)}
          </select>
        </label>
      )}

      {/* 2. Items */}
      <div className="border-t pt-3">
        {lines.length === 0 ? (
          <div className="text-base text-muted-foreground py-8 text-center">{retail ? "No products in this bill" : "Tap a drink or dish to add it"}</div>
        ) : (
          <ul className="divide-y max-h-[40vh] overflow-y-auto">
            {lines.map((l) => (
              <li key={l.product.id} className="flex items-center gap-3 py-2">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{l.product.name}</div>
                  <div className="text-sm text-muted-foreground">{formatTZS(l.product.price * l.qty)}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button aria-label="Less" onClick={() => setLineQty(l.product.id, l.qty - 1)} className="w-11 h-11 rounded-full bg-muted grid place-items-center active:scale-95">
                    {l.qty === 1 ? <Trash2 className="w-5 h-5 text-destructive" /> : <Minus className="w-5 h-5" />}
                  </button>
                  <span className="w-8 text-center font-bold text-lg">{l.qty}</span>
                  <button aria-label="More" onClick={() => setLineQty(l.product.id, l.qty + 1)} className="w-11 h-11 rounded-full bg-primary/10 text-primary grid place-items-center active:scale-95"><Plus className="w-5 h-5" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!retail && <Input aria-label="Kitchen / bar notes" value={kitchenNote} onChange={(e) => setKitchenNote(e.target.value)} placeholder="Note for kitchen / bar (optional)" className="h-11" />}

      <div className="border-t pt-3 space-y-1">
        {tax.mode === "exclusive" && lines.length > 0 && <>
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>Subtotal</span><span>{formatTZS(tax.subtotal)}</span></div>
          <div className="flex items-center justify-between text-sm text-muted-foreground"><span>VAT 18%</span><span>{formatTZS(tax.vat)}</span></div>
        </>}
        <div className="flex items-center justify-between text-2xl font-bold"><span>Total</span><span>{formatTZS(total)}</span></div>
        {tax.mode === "inclusive" && tax.vat > 0 && <div className="text-right text-xs text-muted-foreground">VAT included: {formatTZS(tax.vat)}</div>}
      </div>

      {/* 3. Big simple actions */}
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={!lines.length} onClick={doSaveBill} className="h-14 text-base font-bold col-span-2 sm:col-span-1">
          <Save className="w-5 h-5 mr-2" /> {retail ? "Hold sale" : "Save bill"}
        </Button>
        <Button disabled={!lines.length} variant="outline" className="h-14 text-base font-semibold col-span-2 sm:col-span-1" onClick={() => printBill({ items: toItems(), customerName: billLabel || freshCustomer?.full_name || cashName, tableNo, kitchenNote, businessName: store?.name, store })}>
          <Printer className="w-5 h-5 mr-2" /> Print bill
        </Button>
        {roomService ? (
          <>
            <Button disabled={!lines.length || !roomStay} onClick={doChargeRoom} className="min-h-14 h-auto whitespace-normal text-base font-bold col-span-2 bg-success hover:bg-success/90 text-success-foreground">
              <BedDouble className="w-5 h-5 mr-2 shrink-0" /> <span>Charge to room</span> · <span data-no-translate>{formatTZS(total)}</span>
            </Button>
            <p className="col-span-2 rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground">The guest pays this with the room bill. If they are paying now, switch off Room service bill.</p>
          </>
        ) : canTakePayment ? (
          <Button disabled={!lines.length} onClick={() => setPayOpen((v) => !v)} className="h-14 text-base font-bold col-span-2 bg-success hover:bg-success/90 text-success-foreground">
            <Banknote className="w-5 h-5 mr-2" /> {payOpen ? "Hide payment" : `Take payment · ${formatTZS(total)}`}<kbd className="ml-3 hidden sm:inline rounded border border-current/40 px-1.5 py-0.5 text-[11px] font-semibold opacity-80">F1</kbd>
          </Button>
        ) : (
          <p className="col-span-2 rounded-xl bg-muted px-3 py-2.5 text-sm text-muted-foreground">Payments are taken at the cashier counter — save the bill and the cashier will collect it.</p>
        )}
      </div>
      {creditedWaiter && <p className="text-sm text-muted-foreground -mt-2">Credited to <b>{creditedWaiter}</b></p>}

      {payDialog && <PayDialog total={total} onClose={() => setPayDialog(false)}
        onCash={(received) => { setPayDialog(false); setTender("cash"); setCashReceived(received); doCashSale(false, received); }}
        onMobile={(c) => { setPayDialog(false); setChannel(c); setTender("mobile"); setMode("cash"); setPayOpen(true); setCashReceived(total); }} />}
      {payOpen && !roomService && lines.length > 0 && (
        <div className="rounded-2xl border-2 border-success/40 p-3 space-y-3">
          <FiscalTillLine fiscal={fiscal} />
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-muted rounded-xl">
            {walletAllowed && <button onClick={() => setMode("wallet")}
              className={`flex items-center justify-center gap-1.5 h-11 rounded-lg text-sm font-semibold ${mode === "wallet" ? "bg-background shadow-sm" : "text-muted-foreground"} ${walletOnly ? "col-span-2" : ""}`}>
              <Wallet className="w-4 h-4" /> {qrOnly ? "Scan QR" : features.prepaidWallet ? "Wallet" : "Customer credit / debt"}
            </button>}
            {!walletOnly && <button onClick={() => setMode("cash")}
              className={`flex items-center justify-center gap-1.5 h-11 rounded-lg text-sm font-semibold ${mode === "cash" ? "bg-background shadow-sm" : "text-muted-foreground"} ${walletAllowed ? "" : "col-span-2"}`}>
              <Banknote className="w-4 h-4" /> Cash / Lipa Namba
            </button>}
          </div>

          {mode === "wallet" ? (
            <>
              <div className="flex gap-2">
                {!qrOnly && <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or phone" className="pl-9 h-11" />
                </div>}
                <Button type="button" variant="outline" className={`h-11 ${qrOnly ? "flex-1" : ""}`} onClick={() => setShowScanner(true)} aria-label="Scan customer QR">
                  <QrCode className="w-5 h-5" />{qrOnly && <span className="ml-2">Scan customer QR</span>}
                </Button>
              </div>
              {!qrOnly && !freshCustomer && <div className="flex gap-1" aria-label="Customer balance filter">{[["all", "All"], ["credit", "With credit"], ["debt", "Debtors"]].map(([value, label]) => <Button key={value} variant={customerFilter === value ? "secondary" : "ghost"} size="sm" onClick={() => setCustomerFilter(value)}>{label}</Button>)}</div>}
              {!qrOnly && suggestions.length > 0 && (
                <ul className="border rounded-xl overflow-hidden bg-background max-h-56 overflow-y-auto">
                  {suggestions.map((s) => (
                    <li key={s.id}>
                      <Button variant="ghost" onClick={() => pickCustomer(s)} className="w-full h-auto flex items-center gap-2.5 px-3 py-2.5 text-left justify-start">
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-sm truncate">{s.full_name}</div>
                          <div className="text-xs text-muted-foreground">{s.phone}</div>
                        </div>
                        <div className={`text-xs font-bold ${s.wallet_balance < 0 ? "text-destructive" : "text-success"}`}>{formatTZS(s.wallet_balance)}</div>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {freshCustomer && (
                <div className="rounded-xl border p-3 flex items-center gap-3 bg-muted/40">
                  <User className="w-5 h-5 text-primary shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{freshCustomer.full_name}</div>
                    {!qrOnly && <div className={`text-xs font-bold ${freshCustomer.wallet_balance < 0 ? "text-destructive" : "text-success"}`}>{formatTZS(freshCustomer.wallet_balance)}</div>}
                  </div>
                  <button onClick={() => { setCustomer(null); setQuery(""); }} className="p-2 hover:bg-background rounded" aria-label="Remove customer"><X className="w-4 h-4" /></button>
                </div>
              )}
              {freshCustomer && walletShort > 0 && walletOnly && (
                <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm font-medium text-destructive">Wallet short by {formatTZS(walletShort)}. Ask the customer to top up, or save the bill so the cashier can collect it.</div>
              )}
              {freshCustomer && walletShort > 0 && !walletOnly && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                  <div className="text-sm font-semibold text-amber-800">Wallet short by {formatTZS(walletShort)} — collect the rest</div>
                  <Input type="number" value={splitCash || ""} aria-label="Remaining amount received" min={0} max={total} inputMode="numeric" onChange={(e) => setSplitCash(Math.max(0, wholeAmount(Number(e.target.value)) || 0))} className="h-11 font-semibold bg-background" />
                  <TenderPicker tender={tender} onChange={setTender} />
                  {tender === "mobile" && <IncomingLipa storeId={store?.id} reference={mobileRef} onStatus={setLipaCheck} onPick={(p) => { setMobileRef(p.reference); setSplitCash(Math.min(total, p.amount)); }} />}
                  {tender === "mobile" && <div className="relative"><Input value={mobileRef} onChange={(e) => setMobileRef(e.target.value)} placeholder="Lipa reference / token (optional)" className="h-11 pr-12 bg-background" />
                    <Button type="button" variant="ghost" size="icon" aria-label="Scan receipt with camera" onClick={() => setRefScan(true)} className="absolute right-1 top-1/2 -translate-y-1/2 text-primary"><Camera className="w-5 h-5" /></Button></div>}
                  <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={allowDebt} disabled={debtLimit <= 0} onChange={(e) => { setAllowDebt(e.target.checked); setSplitCash(e.target.checked ? 0 : Math.min(total, walletShort)); }} />Pay later · leave the shortage as customer debt</label>
                  <div className="text-xs text-muted-foreground">Debt limit: {formatTZS(debtLimit)}{debtLimit === 0 ? " · disabled in Settings" : ""}</div>
                  {allowDebt && walletPreview && (walletPreview.ok ? <div className="text-destructive font-bold text-sm">Balance after payment: {formatTZS(walletPreview.balanceAfter)}</div> : <div role="alert" className="text-destructive text-sm">{walletPreview.reason}</div>)}
                </div>
              )}
              <Button disabled={!canWallet || !activeShift} onClick={doWalletSale} className="w-full h-14 text-base font-bold bg-success hover:bg-success/90 text-success-foreground">
                <CheckCircle2 className="w-5 h-5 mr-2" /> {autoPrint ? "Pay from wallet & print" : "Pay from wallet"}<kbd className="ml-3 hidden sm:inline rounded border border-current/40 px-1.5 py-0.5 text-[11px] font-semibold opacity-80">F1</kbd>
              </Button>
            </>
          ) : (
            <>
              <TenderPicker tender={tender} onChange={setTender} />
              <label className="block text-sm font-medium">{tender === "cash" ? "Cash received" : "Amount received by Lipa"}
                <Input aria-label="Amount received" type="number" min={0} inputMode="numeric" value={cashReceived || ""} onChange={(e) => setCashReceived(Math.max(0, wholeAmount(Number(e.target.value)) || 0))} placeholder="Amount received" className="mt-1 h-12 text-lg font-semibold" />
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[total, 5000, 10000, 20000, 50000].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map((v) => (
                  <Button variant="secondary" key={v} onClick={() => setCashReceived(v)} className="h-11 text-sm font-semibold">{v === total ? "Exact" : v.toLocaleString()}</Button>
                ))}
              </div>
              {tender === "mobile" && <LipaNumbersList value={store?.lipa_numbers} compact />}
              {tender === "mobile" && <IncomingLipa storeId={store?.id} reference={mobileRef} onStatus={setLipaCheck} onPick={(p) => { setMobileRef(p.reference); setCashReceived(p.amount); }} />}
              {tender === "mobile" && <div className="relative"><Input aria-label="Lipa reference / token (optional)" value={mobileRef} onChange={(e) => setMobileRef(e.target.value)} placeholder="Lipa reference / token (optional)" className="h-11 pr-12" />
                <Button type="button" variant="ghost" size="icon" aria-label="Scan receipt with camera" onClick={() => setRefScan(true)} className="absolute right-1 top-1/2 -translate-y-1/2 text-primary"><Camera className="w-5 h-5" /></Button></div>}
              {refScan && <ReceiptScannerModal onClose={() => setRefScan(false)} onScan={(r) => setMobileRef(r)} />}
              <div className={`flex items-center justify-between rounded-lg p-3 text-lg ${cashReceived >= total ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}>
                <span className="font-medium">Change</span><span className="font-bold">{formatTZS(change)}</span>
              </div>
              {change > 0 && can("customers.topup") && (
                <div className="space-y-2 border-t pt-3">
                    <Input aria-label="Customer phone for saved change" type="tel" value={changePhone} onChange={(e) => setChangePhone(e.target.value)} placeholder="Customer phone / WhatsApp number" className="h-12" />
                    <Input aria-label="Customer name for saved change" value={cashName} onChange={(e) => setCashName(e.target.value)} placeholder="Customer name (optional)" className="h-11" />
                    <div className="text-success text-sm font-semibold">Customer credit: {formatTZS(change)}</div>
                    <p className="text-xs text-muted-foreground">New customers get a wallet: they sign in with this phone number, and their first password is the last 4 digits of it.</p>
                </div>
              )}
              <div className={`grid gap-2 ${change > 0 ? "grid-cols-2" : "grid-cols-1"}`}>
                {change > 0 && <Button variant="outline" disabled={!canCash || !activeShift} onClick={() => doCashSale(false)} className="w-full min-h-14 h-auto py-3 whitespace-normal text-sm font-bold"><Banknote className="w-5 h-5 mr-1 shrink-0" />Return cash change<kbd className="ml-2 hidden sm:inline rounded border border-current/40 px-1.5 py-0.5 text-[11px] font-semibold opacity-80">F1</kbd></Button>}
                <Button disabled={!canCash || !canSaveCredit || !activeShift} onClick={() => doCashSale(change > 0)} className="w-full min-h-14 h-auto py-3 whitespace-normal text-sm font-bold bg-success hover:bg-success/90 text-success-foreground">
                  <CheckCircle2 className="w-5 h-5 mr-2 shrink-0" />{change > 0 ? "Save as credit" : "Confirm"}{change <= 0 && <kbd className="ml-2 hidden sm:inline rounded border border-current/40 px-1.5 py-0.5 text-[11px] font-semibold opacity-80">F1</kbd>}
                </Button>
              </div>
            </>
          )}
          {!retail && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-5 h-5" checked={prepare} onChange={(e) => setPrepare(e.target.checked)} />Send to kitchen / bar after payment</label>}
          {!activeShift && <p className="text-sm text-amber-800">Open a shift before taking payment.</p>}
        </div>
      )}

      {lastReceipt && (
        <div className="rounded-xl border bg-muted/30 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold flex-wrap">
            <Receipt className="w-4 h-4 text-primary" /> Last receipt {lastReceipt.order.receipt_no ?? ""}
            {lastReceipt.order.is_reversal && <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded uppercase font-bold">Credit note</span>}
            {lastReceipt.order.reversed && <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded uppercase font-bold">Reversed</span>}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {lastReceipt.order.customer_name} · {formatTZS(lastReceipt.order.total_amount)}
            {lastReceipt.order.waiter_name && <span> · {lastReceipt.order.waiter_name}</span>}
            {lastReceipt.order.reference && <span className="font-mono"> · ref {lastReceipt.order.reference}</span>}
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <Button size="sm" variant="outline" onClick={() => printReceipt(lastReceipt.order, { ...lastReceipt.extras, store })}><Printer className="w-3.5 h-3.5 mr-1" /> Reprint</Button>
            <Button size="sm" variant="outline" onClick={() => downloadReceipt(lastReceipt.order, lastReceipt.extras)}><Download className="w-3.5 h-3.5 mr-1" /> Download</Button>
            {lastReceipt.order.customer_id !== "walkin" && (
              <>
                <Button size="sm" variant="outline" onClick={() => doSendReceipt("sms")}><MessageSquare className="w-3.5 h-3.5 mr-1" /> SMS</Button>
                <Button size="sm" variant="outline" onClick={() => doSendReceipt("whatsapp")}><MessageSquare className="w-3.5 h-3.5 mr-1" /> WhatsApp</Button>
              </>
            )}
            {!lastReceipt.order.is_reversal && !lastReceipt.order.reversed && (
              hasStaffRole("supervisor")
                ? <Button size="sm" variant="outline" onClick={doRefund} className="text-destructive"><RotateCcw className="w-3.5 h-3.5 mr-1" /> Refund</Button>
                : <Button size="sm" variant="outline" onClick={doRequestRefund}><RotateCcw className="w-3.5 h-3.5 mr-1" />Request refund</Button>
            )}
          </div>
          {store && <FiscalLastReceipt fiscal={fiscal} order={lastReceipt.order} storeId={store.id} canSkip={can("team.manage_cashier")} />}
        </div>
      )}

      {can("customers.topup") && freshCustomer && !qrOnly && (
        <details className="rounded-xl border p-3">
          <summary className="text-sm font-semibold cursor-pointer">{features.prepaidWallet ? `Top up ${freshCustomer.full_name}'s wallet` : `Settle debt / add credit · ${freshCustomer.full_name}`}</summary>
          <div className="mt-2 space-y-2">
            <TenderPicker tender={topupTender} onChange={setTopupTender} />
            {topupTender === "mobile" && <Input value={topupRef} onChange={(e) => setTopupRef(e.target.value)} placeholder="Lipa Namba code" className="font-mono" />}
            <div className="flex gap-2">
              <Input type="number" value={topupAmt} onChange={(e) => setTopupAmt(Number(e.target.value) || 0)} className="h-11 font-semibold" />
              <Button disabled={topupAmt <= 0} onClick={doTopUp} variant="outline" className="h-11"><ArrowUpCircle className="w-4 h-4 mr-1.5" /> Top up</Button>
            </div>
          </div>
        </details>
      )}
    </div>
  );

  return (
    <StaffShell active="pos">
      {!activeShift && (
        <div className="mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border border-amber-400/60 bg-amber-50 px-3 py-1.5 sm:p-3 flex items-center justify-between gap-3 text-amber-900">
          <span className="flex items-center gap-2 text-xs sm:text-sm"><ClipboardCheck className="w-4 h-4 shrink-0" /> <span className="sm:hidden">No shift open · payments need a shift</span><span className="hidden sm:inline">No shift open. You can save bills; payments need a shift.</span></span>
          <Link to="/shift" className="text-sm font-bold underline shrink-0">Open shift</Link>
        </div>
      )}
      {activeShift && isStaleShift(activeShift) && (
        <div role="alert" className="mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border border-red-400/60 bg-red-50 px-3 py-2 sm:p-3 flex items-center justify-between gap-3 text-red-900">
          <span className="flex items-center gap-2 text-xs sm:text-sm"><ClipboardCheck className="w-4 h-4 shrink-0" /> Your shift has been open for {Math.floor((Date.now() - activeShift.opened_at) / 86_400_000)} day(s). Close it and open a new one{isOnline ? " before selling" : " when you are back online"}.</span>
          <Link to="/shift" className="text-sm font-bold underline shrink-0">Close shift</Link>
        </div>
      )}
      {!isOnline && (
        <div className="mb-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive flex items-center gap-2">
          <WifiOff className="w-4 h-4" /> Offline — everything is saved on this device ({pendingSales.length} waiting).
        </div>
      )}
      {isOnline && pendingSales.length > 0 && (
        <div className="mb-3 rounded-2xl border border-primary/40 bg-primary/5 p-3 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-sm text-primary"><CloudUpload className="w-4 h-4" /> {pendingSales.length} sale(s) ready to send.</span>
          <Button size="sm" onClick={doSync}>Send now</Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_340px] lg:grid-cols-[minmax(0,1fr)_400px] gap-4 lg:gap-6 pb-28 md:pb-0">
        <section className="min-w-0">
          <div className="flex items-center gap-2 sm:grid sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <div className="relative flex-1 min-w-0 sm:flex-none">
              <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} aria-label="Find product" onKeyDown={(e) => { if (e.key === "Enter" && itemSearch.trim()) { const code = itemSearch.trim().toLowerCase(); if (codeIndex.has(code)) { e.preventDefault(); if (scanProduct(itemSearch)) scanBeep(); setItemSearch(""); } } }} placeholder={retail ? "Find product or barcode" : "Find item or scan"} className="pl-10 h-12 text-base" />
            </div>
            <Button variant="outline" onClick={() => setShowBarcode(true)} aria-label="Scan item barcode" className="h-12 w-12 px-0 shrink-0 sm:w-auto sm:px-4 text-base font-semibold"><ScanBarcode className="w-5 h-5 sm:mr-2" /><span className="hidden sm:inline">Scan</span></Button>
            {retail && ["owner", "supervisor", "cashier"].includes(currentUser?.staff_role ?? "") && <ReturnDialog />}
            {retail && ["owner", "supervisor"].includes(currentUser?.staff_role ?? "") && <StaffCredit items={lines.map((l) => ({ product_id: l.product.id, name: l.product.name, price: l.product.price, qty: l.qty }))} onDone={(m) => { showToast(m); if (m.endsWith("recorded")) setLines([]); }} />}
            <Button variant="outline" onClick={() => setShowTabs(true)} aria-label="Saved bills" className="h-12 w-12 px-0 shrink-0 sm:w-auto sm:px-4 text-base font-semibold relative">
              <ListOrdered className="w-5 h-5 sm:mr-2" /><span className="hidden sm:inline">Saved bills</span>
              {openBills.length > 0 && <span className="absolute -top-1.5 -right-1.5 sm:static sm:ml-1.5 min-w-6 h-6 px-1.5 rounded-full bg-primary text-primary-foreground text-xs font-bold grid place-items-center">{openBills.length}</span>}
            </Button>
          </div>

          {(departments.length > 1 || showRooms) && (
            <div className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(departments.length + 1 + (showRooms ? 1 : 0), 4)}, minmax(0, 1fr))` }} role="group" aria-label="Product type">
              {(["all", ...departments] as const).map((kind) => (
                <Button key={kind} variant={productKind === kind ? "default" : "outline"} className="h-11 text-base" onClick={() => { setProductKind(kind); setCategory("All"); }}>
                  {kind === "all" ? "All" : deptLabel(kind)}
                </Button>
              ))}
              {showRooms && <Button variant={productKind === "rooms" ? "default" : "outline"} className="h-11 text-base px-2" onClick={() => setProductKind("rooms")}><BedDouble className="w-4 h-4 shrink-0" />Rooms</Button>}
            </div>
          )}

          {productKind === "rooms" && showRooms && <PosRoomBoard onRoomService={(id) => { setProductKind("all"); setCategory("All"); setRoomService(true); const st = hotelStays.find((x) => x.id === id); setRoomStayId(id); setTableNo(st ? `Room ${st.room_no}` : ""); setBillLabel(st?.guest_name ?? ""); setPayOpen(false); }} />}
          <div className={`mt-3 flex gap-2 overflow-x-auto pb-1 ${productKind === "rooms" ? "hidden" : ""}`}>
            {categories.map((c) => (
              <button key={c} onClick={() => setCategory(c)}
                className={`h-10 px-4 rounded-full text-sm font-semibold whitespace-nowrap border ${category === c ? "bg-foreground text-background border-foreground" : "bg-surface border-border"}`}>{c}</button>
            ))}
          </div>

          <div className={`mt-3 grid grid-cols-2 min-[480px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 ${productKind === "rooms" ? "hidden" : ""}`}>
            {visible.map((p) => {
              const plates = remainingStock(availablePlates(p.id), p.id, lineItems, openBills, billId);
              const soldOut = plates !== null && plates <= 0;
              const inBill = lines.find((l) => l.product.id === p.id)?.qty ?? 0;
              return (
                <button key={p.id} onClick={() => addLine(p)} disabled={soldOut && !inBill}
                  className={`relative bg-surface border-2 rounded-2xl p-2 text-left transition active:scale-[0.97] ${inBill ? "border-primary" : "border-border hover:border-primary/50"} ${soldOut ? "opacity-40 grayscale cursor-not-allowed" : ""}`}>
                  {inBill > 0 && <span className="absolute top-1 right-1 z-10 min-w-7 h-7 px-1.5 rounded-full bg-primary text-primary-foreground text-sm font-bold grid place-items-center">{inBill}</span>}
                  {p.image ? (
                    <div className="aspect-square w-full rounded-xl bg-muted overflow-hidden grid place-items-center">
                      <img src={p.image} alt={p.name} loading="lazy" className="w-full h-full object-contain" />
                    </div>
                  ) : (
                    <div className={`aspect-square w-full rounded-xl bg-gradient-to-br ${p.gradient} grid place-items-center text-5xl`}><ItemIcon emoji={p.emoji} /></div>
                  )}
                  <div className="mt-2 font-semibold text-sm leading-tight line-clamp-2">{p.name}</div>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="font-bold text-primary text-sm">{formatTZS(p.price)}</span>
                    {plates !== null && <span className={`text-xs font-semibold ${soldOut ? "text-destructive" : "text-muted-foreground"}`}>{soldOut ? (retail ? "Out of stock" : "Sold out") : `${plates} ${p.unit ?? (retail ? "pcs" : "")} left`}</span>}
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && <div className="col-span-full text-center text-muted-foreground py-10"><div>No items found</div>{hideEmpty && products.length > 0 && <div className="mt-1 text-sm">Items with no stock are hidden. Search or scan to find them.</div>}</div>}
            {filtered.length > visible.length && (
              <div className="col-span-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-muted/40 p-3 text-sm">
                <div className="min-w-0 text-muted-foreground"><span className="font-semibold text-foreground"><span>Showing</span> <span data-no-translate>{visible.length} / {filtered.length.toLocaleString()}</span></span><span className="block">Type a name or scan to find an item faster</span></div>
                <Button variant="outline" className="h-11 shrink-0" onClick={() => setShownCount((n) => n + PAGE)}>Show more</Button>
              </div>
            )}
          </div>
        </section>

        <aside className="hidden md:block bg-surface border rounded-2xl p-4 lg:p-5 h-fit md:sticky md:top-24 max-h-[calc(100vh-7rem)] overflow-y-auto">
          {billPanel}
        </aside>
      </div>

      {/* Phone: bottom bar + bill sheet */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        <Button variant="outline" onClick={() => setShowTabs(true)} className="h-14 px-4 relative">
          <ListOrdered className="w-5 h-5" />
          {openBills.length > 0 && <span className="ml-1 font-bold">{openBills.length}</span>}
        </Button>
        <Button onClick={() => setShowBill(true)} className="h-14 text-base font-bold justify-between px-4">
          <span>Bill · {itemCount} item{itemCount === 1 ? "" : "s"}</span><span>{formatTZS(total)}</span>
        </Button>
      </div>
      {showBill && (
        <div className="md:hidden fixed inset-0 z-50 bg-foreground/40" onClick={() => setShowBill(false)}>
          <div className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-3xl bg-surface p-4 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end -mt-1 mb-1">
              <button onClick={() => setShowBill(false)} className="p-2 rounded-full bg-muted" aria-label="Close bill"><X className="w-5 h-5" /></button>
            </div>
            {billPanel}
          </div>
        </div>
      )}

      {/* Saved bills drawer */}
      {showTabs && (
        <div className="fixed inset-0 z-50 bg-foreground/40" onClick={() => setShowTabs(false)}>
          <div className="absolute right-0 inset-y-0 w-full sm:w-[420px] bg-surface p-4 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-bold">Saved bills ({openBills.length})</h2>
              <button onClick={() => setShowTabs(false)} className="p-2 rounded-full bg-muted" aria-label="Close"><X className="w-5 h-5" /></button>
            </div>
            {lines.length > 0 && !billId && <p className="mb-3 text-sm rounded-lg bg-amber-50 text-amber-900 p-2">You have an unsaved bill. Save it first or it will be replaced when you open another.</p>}
            {openBills.length === 0 ? (
              <p className="text-muted-foreground text-center py-10">No saved bills. Add items and tap <b>Save bill</b>.</p>
            ) : (
              <ul className="space-y-2">
                {openBills.map((b) => {
                  const sum = b.items.reduce((s, i) => s + i.price * i.qty, 0);
                  const count = b.items.reduce((s, i) => s + i.qty, 0);
                  const mins = Math.max(0, Math.round((Date.now() - b.created_at) / 60000));
                  return (
                    <li key={b.id} className={`rounded-2xl border-2 ${b.id === billId ? "border-primary" : "border-border"}`}>
                      <button onClick={() => openSavedBill(b.id)} className="w-full text-left p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-lg truncate">{b.label}</span>
                          <span className="font-bold shrink-0">{formatTZS(sum)}</span>
                        </div>
                        <div className="text-sm text-muted-foreground">{count} item{count === 1 ? "" : "s"} · {b.waiter_name ?? "—"} · {mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h`} ago</div>
                      </button>
                      {(!isWaiter || b.created_by_id === currentUser.id) && (
                        <div className="px-3 pb-2 flex justify-end">
                          <button onClick={() => cancelSavedBill(b.id)} className="text-xs text-destructive font-semibold">Remove</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {showBarcode && <BarcodeScannerModal continuous title="Scan items into bill" onClose={() => setShowBarcode(false)} onScan={(c) => { scanProduct(c); }} />}
      {showScanner && <QRScannerModal onClose={() => setShowScanner(false)} onScan={onScan} />}

      {pinCustomer && (
        <WalletPinDialog
          title={`${pinCustomer.full_name}'s wallet PIN`}
          subtitle="This wallet is PIN protected. Ask the customer to enter their PIN to authorise charging it."
          onCancel={() => { setPinCustomer(null); showToast("Wallet locked — PIN required"); }}
          onVerify={(pin) => {
            if (!verifyWalletPin(pinCustomer.id, pin)) return "Incorrect PIN";
            setWalletUnlocked((prev) => [...prev, pinCustomer.id]);
            setCustomer(pinCustomer);
            setPinCustomer(null);
            showToast(`Wallet unlocked — ${pinCustomer.full_name}`);
            return true;
          }}
        />
      )}

      {roomBill && roomStay && <FolioDialog stayId={roomStay.id} onClose={() => setRoomBill(false)} />}
      {toast && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-foreground text-background px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-success" /> {toast}
        </div>
      )}
    </StaffShell>
  );
}

function DebtRow({ k, v }: { k: React.ReactNode; v: number }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2"><span className="min-w-0 break-words text-muted-foreground">{k}</span><span data-no-translate className="shrink-0 font-medium">{formatTZS(v)}</span></div>;
}

function TenderPicker({ tender, onChange }: { tender: Tender; onChange: (t: Tender) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 p-1 bg-muted rounded-lg">
      <button type="button" onClick={() => onChange("cash")}
        className={`flex items-center justify-center gap-1.5 h-11 rounded-md text-sm font-semibold transition ${tender === "cash" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}>
        <Banknote className="w-3.5 h-3.5" /> Cash
      </button>
      <button type="button" onClick={() => onChange("mobile")}
        className={`flex items-center justify-center gap-1.5 h-11 rounded-md text-sm font-semibold transition ${tender === "mobile" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}>
        <Smartphone className="w-3.5 h-3.5" /> Mobile · Lipa Namba
      </button>
    </div>
  );
}
