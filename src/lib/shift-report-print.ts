import { receiptCss } from "./receipt";
import { shiftReportHtml, SHIFT_REPORT_CSS, type ShiftReport } from "./shift-report";
import type { Store } from "./store";

/** The whole printable page: till-paper width comes from the store's receipt paper (80mm or 58mm). */
export function shiftReportDocument(report: ShiftReport, store?: Store | null, copy = false): string {
  const title = `${report.kind} report ${report.shiftId}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/[<>&]/g, "")}</title><style>${receiptCss(store)}${SHIFT_REPORT_CSS}</style></head><body>${shiftReportHtml(report, { storeName: store?.name, copy })}</body></html>`;
}

/** Prints through a hidden frame, like a receipt: no new window for a pop-up blocker to stop. */
export function printShiftReport(report: ShiftReport, store?: Store | null, copy = false): boolean {
  if (typeof document === "undefined") return false;
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  const w = frame.contentWindow;
  if (!w) { frame.remove(); return false; }
  setTimeout(() => frame.remove(), 60_000);
  w.document.write(shiftReportDocument(report, store, copy));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 200);
  return true;
}
