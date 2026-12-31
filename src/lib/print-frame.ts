/**
 * Prints a finished page through a hidden frame, like a receipt: only that page is printed (nothing of the app
 * around it, so no blank pages) and no new window is opened for a pop-up blocker to stop.
 */
export function printHtml(html: string): boolean {
  if (typeof document === "undefined") return false;
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  const w = frame.contentWindow;
  if (!w) { frame.remove(); return false; }
  setTimeout(() => frame.remove(), 60_000);
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 200);
  return true;
}
