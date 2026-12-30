/**
 * Next receipt number of the day. A device may have been offline or restarted, and the same cashier may sell from two devices,
 * so the number continues after the highest receipt already seen today, not only after this device's own counter.
 */
export function nextReceiptSeq(prev: { day: string; n: number }, day: string, existing: (string | undefined)[]): { day: string; n: number } {
  const re = new RegExp(`^R-${day}-(\\d+)$`);
  let max = prev.day === day ? prev.n : 0;
  for (const no of existing) {
    const m = no ? re.exec(no) : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  return { day, n: max + 1 };
}
