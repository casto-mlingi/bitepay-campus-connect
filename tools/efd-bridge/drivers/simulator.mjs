/**
 * The "simulator" driver: pretends to be a fiscal machine so BitePay can be tested without one.
 * It prints the receipt on screen, hands out numbers 0000001, 0000002... and keeps them in the
 * bridge's saved state. It is NOT a fiscal machine: receipts it "prints" mean nothing to TRA.
 *
 * Settings you can put in BitePay (Settings → Fiscal machines → More settings) to try the problems:
 *   fail          any text: every receipt fails with that text and BitePay tries again later
 *   fail_hard     any text: every receipt fails with that text and is not retried
 *   unsure        any text: the receipt "prints" but the bridge says it cannot be sure
 *   delay_ms      wait this long before answering (to watch "Printing on the machine")
 */
import { DriverError } from "../bridge.mjs";

const money = (n) => Number(n).toLocaleString("en-US");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function slip(p, number, serial) {
  const w = 40, line = (a, b = "") => a + " ".repeat(Math.max(1, w - a.length - b.length)) + b;
  const out = [`${"=".repeat(w)}`, line("SIMULATED FISCAL RECEIPT"), line(`${p.kind === "refund" ? "REFUND" : "SALE"}  no. ${number}`, `SN ${serial}`), `${"-".repeat(w)}`];
  for (const l of p.lines) out.push(line(`${l.name.slice(0, 22)} ${l.qty}x${money(l.price)} [${l.tax_name}]`, money(l.total)));
  out.push("-".repeat(w), line("VAT", money(p.vat_total)), line("TOTAL", money(p.total)));
  for (const x of p.payments) out.push(line(`  ${x.name}`, money(x.amount)));
  out.push("=".repeat(w));
  return out.join("\n");
}

export default {
  async selfTest(device) {
    const f = device.fields ?? {};
    if (f.fail || f.fail_hard) throw new DriverError(String(f.fail || f.fail_hard), { retry: false });
    return { device_serial: device.serial || "SIM-0001" };
  },
  async sale(payload, device, ctx) { return run(payload, device, ctx); },
  async refund(payload, device, ctx) { return run(payload, device, ctx); },
};

async function run(payload, device, ctx) {
  const f = device.fields ?? {};
  if (f.delay_ms) await wait(Math.min(20_000, Number(f.delay_ms) || 0));
  if (f.fail) throw new DriverError(String(f.fail), { retry: true });
  if (f.fail_hard) throw new DriverError(String(f.fail_hard), { retry: false });
  const n = (ctx.data.n = (ctx.data.n ?? 0) + 1);
  const number = String(n).padStart(7, "0");
  const serial = device.serial || "SIM-0001";
  ctx.save();
  console.log("\n" + slip(payload, number, serial) + "\n");
  if (f.unsure) throw new DriverError(String(f.unsure), { maybePrinted: true });
  return { fiscal_no: number, fiscal_code: `SIM${number}`, device_serial: serial };
}
