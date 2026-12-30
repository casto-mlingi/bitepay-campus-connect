/**
 * Fiscal machines (EFD): storage, the queue of receipts, and what a bridge program may do.
 *
 * Machines and their receipts live in their own tables, never in the main snapshot, so a hidden
 * setting (a machine password) is never sent to a till and a fiscal record is never merged or
 * overwritten by a device. Pairing keys are stored only as SHA-256 hashes. A receipt is "done"
 * only when the bridge reports the number the machine printed (or a person types it from the slip).
 * The same SQL is in scripts/fiscal-devices.sql; running either is safe more than once.
 */
import { createHash, randomBytes } from "node:crypto";
import type { getSql } from "@/lib/db.server";
import {
  cleanDeviceInput, publicFields, bridgeHealth, newBridgeKey, afterFailure, retryDelayMs, payloadError, cleanFiscalNo, parseBridgeResult, applyMaps,
  JOB_LEASE_MS, PULL_BATCH, MAX_DEVICES_PER_STORE, FISCAL_PROTOCOL,
  type FiscalConfig, type FiscalPayload, type JobStatus, type FiscalKind, type Health, type FiscalMode, type PublicField,
} from "./fiscal";

type Sql = ReturnType<typeof getSql>;
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let ensured: Promise<void> | null = null;

/** Creates the fiscal tables once per server process (idempotent). */
export function ensureFiscalTables(sql: Sql): Promise<void> {
  ensured ??= (async () => {
    await sql`create table if not exists fiscal_devices (
      id text primary key,
      store_id text not null,
      label text not null,
      brand text not null default '',
      model text not null default '',
      serial text not null default '',
      mode text not null default 'bridge',
      enabled boolean not null default true,
      config jsonb not null default '{}'::jsonb,
      key_hash text,
      key_created_at timestamptz,
      last_seen timestamptz,
      bridge_version text,
      bridge_driver text,
      created_by text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      retired_at timestamptz
    )`;
    await sql`create index if not exists fiscal_devices_store on fiscal_devices (store_id)`;
    await sql`create unique index if not exists fiscal_devices_key on fiscal_devices (key_hash) where key_hash is not null`;
    await sql`create table if not exists fiscal_jobs (
      id text primary key,
      store_id text not null,
      device_id text not null,
      kind text not null,
      ref text not null,
      payload jsonb not null,
      status text not null default 'queued',
      attempts int not null default 0,
      lease_until timestamptz,
      started_at timestamptz,
      fiscal_no text,
      fiscal_code text,
      verify_url text,
      device_serial text,
      z_no text,
      source text not null default 'bridge',
      error text,
      created_by text,
      resolved_by text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      done_at timestamptz,
      unique (device_id, kind, ref)
    )`;
    await sql`create index if not exists fiscal_jobs_open on fiscal_jobs (device_id, created_at) where status in ('queued','sending')`;
    await sql`create index if not exists fiscal_jobs_store_ref on fiscal_jobs (store_id, ref)`;
    await sql`create index if not exists fiscal_jobs_store_status on fiscal_jobs (store_id, status)`;
  })().catch((e) => { ensured = null; throw e; });
  return ensured;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ms = (v: unknown) => (v == null ? null : new Date(v as string).getTime());
const newId = (prefix: string, bytes: number) => `${prefix}${randomBytes(bytes).toString("hex")}`;

/* ---------- Machines ---------- */

export type Device = {
  id: string; store_id: string; label: string; brand: string; model: string; serial: string;
  mode: FiscalMode; enabled: boolean; config: FiscalConfig; has_key: boolean; key_created_at: number | null;
  last_seen: number | null; bridge_version: string | null; bridge_driver: string | null; created_at: number;
};
const toDevice = (r: Row): Device => ({
  id: r.id, store_id: r.store_id, label: r.label, brand: r.brand, model: r.model, serial: r.serial,
  mode: r.mode === "manual" ? "manual" : "bridge", enabled: r.enabled, config: r.config as FiscalConfig,
  has_key: !!r.key_hash, key_created_at: ms(r.key_created_at), last_seen: ms(r.last_seen),
  bridge_version: r.bridge_version, bridge_driver: r.bridge_driver, created_at: ms(r.created_at) as number,
});

/** What the Settings screen and the tills may see of a machine. Hidden values are never included. */
export type PublicDevice = Omit<Device, "config"> & { config: Omit<FiscalConfig, "fields"> & { fields: PublicField[] }; health: Health };
export const toPublic = (d: Device, now: number): PublicDevice => ({ ...d, config: { ...d.config, fields: publicFields(d.config.fields ?? []) }, health: bridgeHealth(d, now) });

export async function devicesOf(sql: Sql, storeId: string): Promise<Device[]> {
  await ensureFiscalTables(sql);
  const rows = await sql`select * from fiscal_devices where store_id = ${storeId} and retired_at is null order by created_at`;
  return rows.map(toDevice);
}
export async function deviceOf(sql: Sql, storeId: string, id: string): Promise<Device | null> {
  await ensureFiscalTables(sql);
  const [r] = await sql`select * from fiscal_devices where id = ${id} and store_id = ${storeId} and retired_at is null`;
  return r ? toDevice(r) : null;
}

/** Adds a machine (id null) or changes one. Hidden values left empty keep what was saved. */
export async function saveDevice(sql: Sql, storeId: string, id: string | null, raw: unknown, uid: string): Promise<{ ok: true; device: Device; created: boolean } | { ok: false; error: string }> {
  await ensureFiscalTables(sql);
  const prev = id ? await deviceOf(sql, storeId, id) : null;
  if (id && !prev) return { ok: false, error: "This machine no longer exists." };
  const r = cleanDeviceInput(raw, prev?.config);
  if (!r.ok) return r;
  const v = r.value;
  if (!prev) {
    const [{ n }] = await sql`select count(*)::int as n from fiscal_devices where store_id = ${storeId} and retired_at is null`;
    if (n >= MAX_DEVICES_PER_STORE) return { ok: false, error: `A store can have up to ${MAX_DEVICES_PER_STORE} machines.` };
    const nid = newId("fd_", 8);
    await sql`insert into fiscal_devices (id, store_id, label, brand, model, serial, mode, enabled, config, created_by)
      values (${nid}, ${storeId}, ${v.label}, ${v.brand}, ${v.model}, ${v.serial}, ${v.mode}, ${v.enabled}, ${sql.json(v.config as never)}, ${uid})`;
    return { ok: true, device: (await deviceOf(sql, storeId, nid))!, created: true };
  }
  await sql`update fiscal_devices set label = ${v.label}, brand = ${v.brand}, model = ${v.model}, serial = ${v.serial}, mode = ${v.mode},
    enabled = ${v.enabled}, config = ${sql.json(v.config as never)}, updated_at = now() where id = ${prev.id}`;
  return { ok: true, device: (await deviceOf(sql, storeId, prev.id))!, created: false };
}

/** A new pairing key. Shown once; the earlier key stops working at once. */
export async function issueKey(sql: Sql, storeId: string, deviceId: string): Promise<string | null> {
  const d = await deviceOf(sql, storeId, deviceId);
  if (!d || d.mode !== "bridge") return null;
  const key = newBridgeKey(randomBytes(32));
  await sql`update fiscal_devices set key_hash = ${sha(key)}, key_created_at = now(), last_seen = null, updated_at = now() where id = ${deviceId}`;
  return key;
}
export async function revokeKey(sql: Sql, storeId: string, deviceId: string) {
  await ensureFiscalTables(sql);
  await sql`update fiscal_devices set key_hash = null, updated_at = now() where id = ${deviceId} and store_id = ${storeId}`;
}
/** A machine with receipts is never deleted: it is retired, so its fiscal records stay readable. */
export async function retireDevice(sql: Sql, storeId: string, deviceId: string) {
  await ensureFiscalTables(sql);
  await sql`update fiscal_devices set retired_at = now(), key_hash = null, enabled = false, updated_at = now() where id = ${deviceId} and store_id = ${storeId}`;
  await sql`update fiscal_jobs set status = 'cancelled', error = 'Machine removed', updated_at = now() where device_id = ${deviceId} and status in ('queued','sending')`;
}

/* ---------- Receipts (jobs) ---------- */

export type Job = {
  id: string; store_id: string; device_id: string; kind: FiscalKind; ref: string; status: JobStatus; attempts: number;
  fiscal_no: string | null; fiscal_code: string | null; verify_url: string | null; device_serial: string | null; z_no: string | null;
  source: "bridge" | "manual"; error: string | null; created_at: number; updated_at: number; done_at: number | null;
};
const toJob = (r: Row): Job => ({
  id: r.id, store_id: r.store_id, device_id: r.device_id, kind: r.kind, ref: r.ref, status: r.status, attempts: r.attempts,
  fiscal_no: r.fiscal_no, fiscal_code: r.fiscal_code, verify_url: r.verify_url, device_serial: r.device_serial, z_no: r.z_no,
  source: r.source === "manual" ? "manual" : "bridge", error: r.error, created_at: ms(r.created_at) as number, updated_at: ms(r.updated_at) as number, done_at: ms(r.done_at),
});

/**
 * Receipts the bridge was given but never confirmed receiving go back to the queue (it never saw
 * them). Receipts it confirmed starting and then went silent on need a person: the machine may
 * or may not have printed, and printing twice would put the same sale on the tax record twice.
 */
async function settleLeases(sql: Sql, deviceId: string) {
  await sql`update fiscal_jobs set status = 'queued', lease_until = null, updated_at = now()
    where device_id = ${deviceId} and status = 'sending' and started_at is null and lease_until < now()`;
  await sql`update fiscal_jobs set status = case when kind = 'test' then 'failed' else 'needs_check' end,
    error = 'The bridge stopped answering while printing. Check the machine before sending this again.', updated_at = now()
    where device_id = ${deviceId} and status = 'sending' and started_at is not null and lease_until < now()`;
}

/** Puts one receipt in the queue. The same sale on the same machine is queued only once. */
export async function queueJob(sql: Sql, storeId: string, device: Device, payload: FiscalPayload | { kind: "test"; ref: string; protocol: number }, uid: string): Promise<{ ok: true; job: Job; existing: boolean } | { ok: false; error: string }> {
  await ensureFiscalTables(sql);
  if (!device.enabled) return { ok: false, error: "This machine is switched off in Settings." };
  if (device.mode !== "bridge") return { ok: false, error: "This machine takes its receipt number by hand." };
  const kind = payload.kind as FiscalKind;
  if (kind !== "test") {
    const bad = payloadError(payload);
    if (bad) return { ok: false, error: bad };
  }
  let body: unknown = payload;
  if (kind !== "test") body = applyMaps(payload as FiscalPayload, device.config);
  if (kind === "refund") {
    const p = body as FiscalPayload;
    const [orig] = p.refund_of ? await sql`select fiscal_no from fiscal_jobs where device_id = ${device.id} and kind = 'sale' and ref = ${p.refund_of.ref} and status = 'done'` : [];
    body = { ...p, refund_of: p.refund_of ? { ...p.refund_of, fiscal_no: orig?.fiscal_no ?? null } : null };
  }
  const id = newId("fj_", 10);
  const [ins] = await sql`insert into fiscal_jobs (id, store_id, device_id, kind, ref, payload, created_by)
    values (${id}, ${storeId}, ${device.id}, ${kind}, ${payload.ref}, ${sql.json(body as never)}, ${uid})
    on conflict (device_id, kind, ref) do nothing returning *`;
  if (ins) return { ok: true, job: toJob(ins), existing: false };
  const [old] = await sql`select * from fiscal_jobs where device_id = ${device.id} and kind = ${kind} and ref = ${payload.ref}`;
  return { ok: true, job: toJob(old), existing: true };
}

export async function jobById(sql: Sql, storeId: string, id: string): Promise<Job | null> {
  await ensureFiscalTables(sql);
  const [r] = await sql`select * from fiscal_jobs where id = ${id} and store_id = ${storeId}`;
  return r ? toJob(r) : null;
}

/** The newest receipt of each sale reference, for the till and the sales list. */
export async function jobsForRefs(sql: Sql, storeId: string, refs: string[]): Promise<Job[]> {
  await ensureFiscalTables(sql);
  if (!refs.length) return [];
  const rows = await sql`select distinct on (ref) * from fiscal_jobs where store_id = ${storeId} and ref in ${sql(refs)} and kind <> 'test' order by ref, created_at desc`;
  return rows.map(toJob);
}

/** Receipts that need somebody: not printed yet after a while, failed, or the machine may or may not have printed. */
export async function attention(sql: Sql, storeId: string, now: number): Promise<Job[]> {
  await ensureFiscalTables(sql);
  const rows = await sql`select * from fiscal_jobs where store_id = ${storeId} and kind <> 'test'
    and (status in ('failed','needs_check') or (status in ('queued','sending') and created_at < ${new Date(now - 120_000)}))
    order by created_at desc limit 50`;
  return rows.map(toJob);
}
export async function counts(sql: Sql, storeId: string): Promise<Record<string, { open: number; problems: number; done: number }>> {
  await ensureFiscalTables(sql);
  const rows = await sql`select device_id,
      count(*) filter (where status in ('queued','sending'))::int as open,
      count(*) filter (where status in ('failed','needs_check'))::int as problems,
      count(*) filter (where status = 'done')::int as done
    from fiscal_jobs where store_id = ${storeId} and kind <> 'test' group by device_id`;
  return Object.fromEntries(rows.map((r) => [r.device_id as string, { open: r.open as number, problems: r.problems as number, done: r.done as number }]));
}

/** Staff put a receipt that failed (or may not have printed) back in the queue. */
export async function retryJob(sql: Sql, storeId: string, jobId: string): Promise<boolean> {
  await ensureFiscalTables(sql);
  const r = await sql`update fiscal_jobs set status = 'queued', attempts = 0, started_at = null, lease_until = null, error = null, updated_at = now()
    where id = ${jobId} and store_id = ${storeId} and status in ('failed','needs_check') returning id`;
  return r.length > 0;
}

/** A supervisor decides the sale goes without a fiscal receipt. The reason stays on the record. */
export async function skipJob(sql: Sql, storeId: string, jobId: string, reason: string, uid: string): Promise<boolean> {
  if (reason.trim().length < 3) return false; // a skipped receipt always keeps a reason
  await ensureFiscalTables(sql);
  const r = await sql`update fiscal_jobs set status = 'cancelled', error = ${reason.trim().slice(0, 300)}, resolved_by = ${uid}, updated_at = now()
    where id = ${jobId} and store_id = ${storeId} and status in ('queued','sending','failed','needs_check') returning id`;
  return r.length > 0;
}

/**
 * The cashier read the number off the machine's slip. Works for a machine set to hand entry, and
 * for a receipt the bridge could not confirm. Entered numbers are marked as typed by hand.
 */
export async function enterNumber(sql: Sql, storeId: string, device: Device, input: { ref: string; kind: "sale" | "refund"; fiscal_no: string }, uid: string, payload?: FiscalPayload): Promise<{ ok: true; job: Job } | { ok: false; error: string }> {
  await ensureFiscalTables(sql);
  const no = cleanFiscalNo(input.fiscal_no);
  if (!no) return { ok: false, error: "Type the receipt number exactly as printed on the machine's slip (letters, numbers and . - / only)." };
  const [dup] = await sql`select ref from fiscal_jobs where device_id = ${device.id} and fiscal_no = ${no} and status = 'done' and kind = ${input.kind} and ref <> ${input.ref} limit 1`;
  if (dup) return { ok: false, error: "This receipt number was already used for another sale on this machine." };
  const id = newId("fj_", 10);
  const [r] = await sql`insert into fiscal_jobs (id, store_id, device_id, kind, ref, payload, status, fiscal_no, source, created_by, resolved_by, done_at)
    values (${id}, ${storeId}, ${device.id}, ${input.kind}, ${input.ref}, ${sql.json((payload ?? { kind: input.kind, ref: input.ref, protocol: FISCAL_PROTOCOL }) as never)}, 'done', ${no}, 'manual', ${uid}, ${uid}, now())
    on conflict (device_id, kind, ref) do update set status = 'done', fiscal_no = ${no}, source = 'manual', error = null, resolved_by = ${uid}, done_at = now(), updated_at = now()
      where fiscal_jobs.status <> 'done'
    returning *`;
  if (r) return { ok: true, job: toJob(r) };
  const [old] = await sql`select * from fiscal_jobs where device_id = ${device.id} and kind = ${input.kind} and ref = ${input.ref}`;
  return { ok: false, error: `This sale already has fiscal receipt ${old?.fiscal_no ?? ""}.` };
}

/* ---------- The bridge's side ---------- */

export type PullReply = {
  status: 200 | 401;
  body: unknown;
};

/** Finds the machine a pairing key belongs to. */
async function deviceByKey(sql: Sql, key: string): Promise<Device | null> {
  await ensureFiscalTables(sql);
  const [r] = await sql`select * from fiscal_devices where key_hash = ${sha(key)} and retired_at is null`;
  return r ? toDevice(r) : null;
}

/** "Is there a receipt for my machine?" Marks the bridge as seen and hands out up to PULL_BATCH receipts. */
export async function pull(sql: Sql, key: string, info: { version?: unknown; driver?: unknown }): Promise<PullReply> {
  const d = await deviceByKey(sql, key);
  if (!d) return { status: 401, body: { ok: false, error: "Unknown key" } };
  const version = typeof info.version === "string" ? info.version.slice(0, 30) : null;
  const driver = typeof info.driver === "string" ? info.driver.slice(0, 40) : null;
  await sql`update fiscal_devices set last_seen = now(), bridge_version = ${version}, bridge_driver = ${driver} where id = ${d.id}`;
  const cfg = d.config;
  const device = {
    id: d.id, label: d.label, brand: d.brand, model: d.model, serial: d.serial,
    host: cfg.host, port: cfg.port, driver: cfg.driver,
    fields: Object.fromEntries((cfg.fields ?? []).map((f) => [f.name, f.value])),
    tax_map: cfg.tax_map, pay_map: cfg.pay_map,
  };
  if (!d.enabled) return { status: 200, body: { protocol: FISCAL_PROTOCOL, device, enabled: false, jobs: [], poll_ms: 15_000 } };
  await settleLeases(sql, d.id);
  // A test that nobody answered within two minutes is over; a receipt waits as long as it must.
  await sql`update fiscal_jobs set status = 'failed', error = 'No answer from the bridge', updated_at = now() where device_id = ${d.id} and kind = 'test' and status in ('queued','sending') and created_at < now() - interval '2 minutes'`;
  const taken = await sql`update fiscal_jobs set status = 'sending', attempts = attempts + 1, started_at = null, lease_until = ${new Date(Date.now() + JOB_LEASE_MS)}, updated_at = now()
    where id in (select id from fiscal_jobs where device_id = ${d.id} and status = 'queued' and (lease_until is null or lease_until <= now()) order by created_at limit ${PULL_BATCH} for update skip locked)
    returning id, kind, attempts, payload, created_at`;
  // UPDATE ... RETURNING has no order; receipts must reach the machine in the order they were rung up.
  const jobs = [...taken].sort((x, y) => ms(x.created_at)! - ms(y.created_at)!).map((j) => ({ id: j.id as string, kind: j.kind as FiscalKind, attempt: j.attempts as number, payload: j.payload }));
  return { status: 200, body: { protocol: FISCAL_PROTOCOL, device, enabled: true, jobs, poll_ms: 4_000 } };
}

/**
 * The bridge's answers. "started" means it has the receipt and is about to print (so a later
 * silence needs a person). Answers are safe to repeat: a finished receipt never changes.
 */
export async function receiveResult(sql: Sql, key: string, raw: unknown): Promise<{ status: number; body: unknown }> {
  const d = await deviceByKey(sql, key);
  if (!d) return { status: 401, body: { ok: false, error: "Unknown key" } };
  const rr = (raw ?? {}) as Record<string, unknown>;
  const jobId = typeof rr.job_id === "string" ? rr.job_id : "";
  if (rr.outcome === "started") {
    const r = await sql`update fiscal_jobs set started_at = now(), lease_until = ${new Date(Date.now() + JOB_LEASE_MS * 2)}, updated_at = now()
      where id = ${jobId} and device_id = ${d.id} and status = 'sending' returning id`;
    return { status: 200, body: { ok: true, accepted: r.length > 0 } };
  }
  const res = parseBridgeResult(raw);
  if (!res.ok) return { status: 400, body: { ok: false, error: res.error } };
  const [job] = await sql`select * from fiscal_jobs where id = ${res.job_id} and device_id = ${d.id}`;
  if (!job) return { status: 404, body: { ok: false, error: "Unknown receipt" } };
  if (job.status === "done") return { status: 200, body: { ok: true, already: true } };
  if (job.status === "cancelled") return { status: 200, body: { ok: true, ignored: "cancelled" } };

  if (res.outcome === "done") {
    const [dup] = job.kind === "test" ? [] : await sql`select ref from fiscal_jobs where device_id = ${d.id} and kind = ${job.kind} and fiscal_no = ${res.fiscal_no} and status = 'done' and ref <> ${job.ref} limit 1`;
    if (dup) {
      await sql`update fiscal_jobs set status = 'needs_check', error = ${`The machine returned receipt number ${res.fiscal_no}, which belongs to another sale. Check the machine.`}, updated_at = now() where id = ${job.id}`;
      return { status: 200, body: { ok: true, flagged: true } };
    }
    await sql`update fiscal_jobs set status = 'done', fiscal_no = ${res.fiscal_no}, fiscal_code = ${res.fiscal_code}, verify_url = ${res.verify_url},
      device_serial = ${res.device_serial}, z_no = ${res.z_no}, source = 'bridge', error = null, lease_until = null, done_at = now(), updated_at = now() where id = ${job.id}`;
    return { status: 200, body: { ok: true } };
  }
  if (res.outcome === "unknown") {
    // Only a receipt still waiting on the machine can become "needs check". One that a person already
    // sent again (queued) or settled (done, failed, cancelled) must not be pushed back by an old answer.
    await sql`update fiscal_jobs set status = 'needs_check', error = ${res.error}, lease_until = null, updated_at = now() where id = ${job.id} and status in ('sending','needs_check')`;
    return { status: 200, body: { ok: true } };
  }
  const next = job.kind === "test" ? "failed" : afterFailure(job.attempts as number, res.retry);
  // A receipt waiting to be tried again keeps its pause in lease_until (only the pull reads it for queued ones).
  const pause = next === "queued" ? new Date(Date.now() + retryDelayMs(job.attempts as number)) : null;
  await sql`update fiscal_jobs set status = ${next}, error = ${res.error}, lease_until = ${pause}, started_at = null, updated_at = now() where id = ${job.id}`;
  return { status: 200, body: { ok: true, will_retry: next === "queued" } };
}
