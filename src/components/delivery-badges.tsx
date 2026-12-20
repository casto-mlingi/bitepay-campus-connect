import { formatTZS, type Order } from "@/lib/store";
import { deliveryStage, outstanding, STAGE_LABEL, type DeliveryStage } from "@/lib/delivery";

/** One look for an online order's stage and payment, shared by the Online orders board, the rider screen and the Sales list. */
export const STAGE_CLS: Record<DeliveryStage, string> = {
  awaiting_payment: "bg-amber-100 text-amber-800", new: "bg-primary/10 text-primary", packing: "bg-sky-100 text-sky-800",
  packed: "bg-violet-100 text-violet-800", on_the_way: "bg-indigo-100 text-indigo-800", done: "bg-emerald-100 text-emerald-800", cancelled: "bg-rose-100 text-rose-800",
};

export function StageChip({ o }: { o: Order }) {
  const stage = deliveryStage(o);
  return <span className={`shrink-0 text-xs font-semibold px-2 py-1 rounded-full ${STAGE_CLS[stage]}`}>{STAGE_LABEL[stage]}</span>;
}

/** Paid or not, and if not, how much the rider (or the counter at pickup) must collect. */
export function payState(o: Order): { text: string; tone: "paid" | "wait" | "due" } | null {
  if (deliveryStage(o) === "cancelled") return null;
  const due = outstanding(o);
  if (o.payment_method === "wallet") return { text: "Paid · wallet", tone: "paid" };
  if (o.payment_method === "lipa") return o.payment_status === "paid" ? { text: "Paid · Lipa Namba", tone: "paid" } : { text: "Waiting for Lipa Namba", tone: "wait" };
  if (due > 0) return { text: `Collect ${formatTZS(due)} ${o.delivery_type === "delivery" ? "on delivery" : "at pickup"}`, tone: "due" };
  return { text: o.status === "completed" ? "Paid on delivery" : "Paid", tone: "paid" };
}

const TONE: Record<"paid" | "wait" | "due", string> = {
  paid: "bg-emerald-100 text-emerald-800",
  wait: "bg-amber-100 text-amber-800",
  due: "bg-destructive text-destructive-foreground",
};

export function PayChip({ o }: { o: Order }) {
  const p = payState(o);
  if (!p) return null;
  return <span className={`text-xs font-bold px-2 py-1 rounded-full ${TONE[p.tone]}`}>{p.text}</span>;
}
