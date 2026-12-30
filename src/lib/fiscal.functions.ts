/**
 * Fiscal machines (EFD) for signed-in staff: the owner adds and tests machines in Settings, and
 * the till sends each finished sale to the machine and watches the answer. The bridge program
 * itself talks to the public routes under /api/public/fiscal (see fiscal.server.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { requireStaffAt } from "./staff-guard.server";
import { FISCAL_PROTOCOL, formatBridgeKey, bridgeHealth } from "./fiscal";

const Store = z.object({ store_id: z.string().min(1).max(120) });
const Dev = Store.extend({ device_id: z.string().min(1).max(60) });
const Job = Store.extend({ job_id: z.string().min(1).max(60) });

async function deviceOrThrow(sql: Parameters<typeof import("./fiscal.server").deviceOf>[0], storeId: string, id: string) {
  const { deviceOf } = await import("./fiscal.server");
  const d = await deviceOf(sql, storeId, id);
  if (!d) throw new Error("This machine was not found. Reload the page.");
  return d;
}

/** Owner: every machine of the store with its bridge status, counts and the receipts that need a person. */
export const fiscalOverview = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Store.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "settings.manage");
    const { devicesOf, toPublic, counts, attention } = await import("./fiscal.server");
    const now = Date.now();
    const [devices, cnt, att] = await Promise.all([devicesOf(sql, data.store_id), counts(sql, data.store_id), attention(sql, data.store_id, now)]);
    return { now, devices: devices.map((d) => ({ ...toPublic(d, now), counts: cnt[d.id] ?? { open: 0, problems: 0, done: 0 } })), attention: att };
  });

/** Owner: add a machine (id empty) or change one. A new bridge machine comes with its pairing key, shown once. */
export const saveFiscalDevice = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Store.extend({ id: z.string().max(60).nullish(), device: z.unknown() }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, uid } = await requireStaffAt(data.store_id, "settings.manage");
    const { saveDevice, issueKey, toPublic, deviceOf } = await import("./fiscal.server");
    const r = await saveDevice(sql, data.store_id, data.id || null, data.device, uid);
    if (!r.ok) throw new Error(r.error);
    let key: { code: string; display: string } | null = null;
    if (r.created && r.device.mode === "bridge") {
      const code = await issueKey(sql, data.store_id, r.device.id);
      if (code) key = { code, display: formatBridgeKey(code) };
    }
    return { device: toPublic((await deviceOf(sql, data.store_id, r.device.id)) ?? r.device, Date.now()), key };
  });

/** Owner: a new pairing key. The earlier key stops working at once, so the bridge must be given the new one. */
export const issueFiscalKey = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Dev.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "settings.manage");
    const { issueKey } = await import("./fiscal.server");
    const code = await issueKey(sql, data.store_id, data.device_id);
    if (!code) throw new Error("Only a machine that works through a bridge program has a pairing key.");
    return { code, display: formatBridgeKey(code) };
  });

export const revokeFiscalKey = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Dev.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "settings.manage");
    const { revokeKey } = await import("./fiscal.server");
    await revokeKey(sql, data.store_id, data.device_id);
    return { ok: true as const };
  });

export const retireFiscalDevice = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Dev.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "settings.manage");
    const { retireDevice } = await import("./fiscal.server");
    await retireDevice(sql, data.store_id, data.device_id);
    return { ok: true as const };
  });

/** Owner: ask the bridge to check the machine (no sale, no fiscal receipt). Poll fiscalJobStatus for the answer. */
export const testFiscalDevice = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Dev.parse(raw))
  .handler(async ({ data }) => {
    const { sql, uid } = await requireStaffAt(data.store_id, "settings.manage");
    const { queueJob } = await import("./fiscal.server");
    const d = await deviceOrThrow(sql, data.store_id, data.device_id);
    const r = await queueJob(sql, data.store_id, d, { kind: "test", ref: `test-${randomBytes(6).toString("hex")}`, protocol: FISCAL_PROTOCOL }, uid);
    if (!r.ok) throw new Error(r.error);
    return { job_id: r.job.id };
  });

/** The till: the machines this store can print on (no settings, no hidden values). */
export const fiscalForPos = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Store.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "pos.sell");
    const { devicesOf } = await import("./fiscal.server");
    const now = Date.now();
    const list = (await devicesOf(sql, data.store_id)).filter((d) => d.enabled);
    return { devices: list.map((d) => ({ id: d.id, label: d.label, brand: d.brand, model: d.model, mode: d.mode, health: bridgeHealth(d, now) })) };
  });

/** The till: send a finished sale or credit note to a machine. Sending the same sale twice does nothing. */
export const queueFiscalReceipt = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Dev.extend({ payload: z.unknown() }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, uid } = await requireStaffAt(data.store_id, "pos.sell");
    const { queueJob } = await import("./fiscal.server");
    const d = await deviceOrThrow(sql, data.store_id, data.device_id);
    const r = await queueJob(sql, data.store_id, d, data.payload as never, uid);
    if (!r.ok) throw new Error(r.error);
    return { job: r.job, existing: r.existing };
  });

/** The till: where each sale stands on the machine. */
export const fiscalJobsFor = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Store.extend({ refs: z.array(z.string().min(1).max(80)).max(100) }).parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "pos.sell");
    const { jobsForRefs } = await import("./fiscal.server");
    return { jobs: await jobsForRefs(sql, data.store_id, data.refs) };
  });

export const fiscalJobStatus = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Job.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "pos.sell");
    const { jobById } = await import("./fiscal.server");
    return { job: await jobById(sql, data.store_id, data.job_id) };
  });

/** The till: try a failed receipt again (after the paper or the cable is fixed). */
export const retryFiscalJob = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Job.parse(raw))
  .handler(async ({ data }) => {
    const { sql } = await requireStaffAt(data.store_id, "pos.sell");
    const { retryJob } = await import("./fiscal.server");
    return { ok: await retryJob(sql, data.store_id, data.job_id) };
  });

/** Supervisor or owner: this sale goes without a fiscal receipt. A reason is required and kept. */
export const skipFiscalJob = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Job.extend({ reason: z.string().trim().min(3).max(300) }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, uid } = await requireStaffAt(data.store_id, "team.manage_cashier");
    const { skipJob } = await import("./fiscal.server");
    return { ok: await skipJob(sql, data.store_id, data.job_id, data.reason, uid) };
  });

/** The till: the cashier types the number printed on the machine's slip. */
export const enterFiscalNumber = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => Dev.extend({ ref: z.string().min(1).max(80), kind: z.enum(["sale", "refund"]), fiscal_no: z.string().min(1).max(60), payload: z.unknown().optional() }).parse(raw))
  .handler(async ({ data }) => {
    const { sql, uid } = await requireStaffAt(data.store_id, "pos.sell");
    const { enterNumber } = await import("./fiscal.server");
    const d = await deviceOrThrow(sql, data.store_id, data.device_id);
    const r = await enterNumber(sql, data.store_id, d, { ref: data.ref, kind: data.kind, fiscal_no: data.fiscal_no }, uid, data.payload as never);
    if (!r.ok) throw new Error(r.error);
    return { job: r.job };
  });
