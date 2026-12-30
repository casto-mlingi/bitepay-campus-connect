/**
 * Template for a real machine. Copy this file to <driver-name>.mjs (for example mybrand.mjs), type
 * that name in BytePay under Settings → Fiscal machines → Driver, and fill in the three functions
 * from the machine's manual (its "fiscal printer protocol" or SDK). Ask the supplier who installed
 * the machine for it, and whether this exact model accepts sales from a computer at all.
 *
 * What BytePay gives you:
 *   device   { host, port, driver, serial, fields: { "Baud rate": "115200", ... }, tax_map, pay_map }
 *            fields are the "More settings" typed in BytePay; hidden values arrive here too.
 *   payload  the receipt (docs/efd-devices.md has every field): payload.lines[], payload.payments[],
 *            payload.total, payload.vat_total, payload.prices_include_vat, payload.refund_of
 *            Tax names and payment names are already the machine's own (device.tax_map / pay_map).
 *   ctx      { log(...), data (a small object saved between runs), save(), device }
 *
 * What you return: { fiscal_no, fiscal_code?, verify_url?, device_serial?, z_no? }
 *   fiscal_no  is REQUIRED: the receipt number the machine printed. Never invent one.
 *
 * What you throw (import DriverError from "../bridge.mjs"):
 *   new DriverError("Out of paper", { retry: true })        nothing printed; try again later
 *   new DriverError("Rejected: bad tax group")              nothing printed; do not retry
 *   new DriverError("Cable dropped", { maybePrinted: true }) the machine may have printed; a person must check
 * Use maybePrinted whenever the print command was sent and you did not get a clear answer. Printing
 * the same sale twice puts it on the tax record twice.
 */
import { DriverError } from "../bridge.mjs";

export default {
  /** Check the machine answers, without printing a fiscal receipt. Return { device_serial }. */
  async selfTest(device, ctx) {
    throw new DriverError("This driver is only a template. Fill in selfTest() from the machine's manual.");
  },
  /** Open a fiscal receipt, add each line, add each payment, close it. Return the receipt number. */
  async sale(payload, device, ctx) {
    throw new DriverError("This driver is only a template. Fill in sale() from the machine's manual.");
  },
  /** A refund / credit note. payload.refund_of.fiscal_no is the original receipt number when BytePay knows it. */
  async refund(payload, device, ctx) {
    throw new DriverError("This driver is only a template. Fill in refund() from the machine's manual.");
  },
};
