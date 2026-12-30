export type DeviceLabel = "Phone" | "Tablet" | "Computer";

/** A plain name for where a shift was started, so a cashier on a second device can tell which one holds it. */
export function deviceLabelFrom(ua: string, touch: boolean, width: number): DeviceLabel {
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "Tablet";
  if (/iPhone|iPod|Mobile/i.test(ua)) return "Phone";
  if (touch && width < 600) return "Phone";
  return "Computer";
}

export function currentDeviceLabel(): DeviceLabel {
  if (typeof navigator === "undefined") return "Computer";
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return deviceLabelFrom(navigator.userAgent, touch, typeof innerWidth === "number" ? innerWidth : 1024);
}
