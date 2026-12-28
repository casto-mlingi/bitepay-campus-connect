#!/usr/bin/env node
/**
 * BitePay EFD bridge: runs on a computer in the shop, on the same network as the fiscal machine.
 *
 *   every few seconds   ask BitePay: "is there a receipt for my machine?"
 *   for each receipt    tell BitePay it has it (so a crash is never mistaken for "not printed"),
 *                       print it on the machine through the driver, report the fiscal number back.
 *
 * It only ever calls OUT to BitePay. Nothing connects into the shop. It never prints the same sale
 * twice: finished receipts and receipts "in the middle of printing" are kept in bridge-state.json,
 * and an answer BitePay did not get is sent again until it does.
 *
 * Needs Node 18 or newer. No packages to install.   Usage: node bridge.mjs [config.json]
 */
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const VERSION = "0.1.0";
const here = dirname(fileURLToPath(import.meta.url));

const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const log = (...a) => console.log(stamp(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What a driver throws. `maybePrinted: true` means the machine may have printed (a cable dropped after the print command). */
export class DriverError extends Error {
  constructor(message, { retry = false, maybePrinted = false } = {}) { super(message); this.retry = retry; this.maybePrinted = maybePrinted; }
}

export function loadConfig(path) {
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  const server = String(cfg.server ?? "").trim().replace(/\/+$/, "");
  const key = String(cfg.key ?? "").trim();
  if (!/^https?:\/\//i.test(server)) throw new Error('config.json: "server" must start with https:// (the address you opened BitePay with).');
  if (key.replace(/[\s-]/g, "").length !== 20) throw new Error('config.json: "key" must be the 20-letter pairing key shown in BitePay (dashes are fine).');
  return { server, key, stateFile: resolve(dirname(path), cfg.state_file ?? "bridge-state.json"), driverDir: resolve(dirname(path), cfg.driver_dir ?? join(here, "drivers")) };
}

/* ---------- Saved state: what was printed, what is printing, what BitePay has not been told yet ---------- */

export function loadState(file) {
  try { const s = JSON.parse(readFileSync(file, "utf8")); return { done: s.done ?? {}, printing: s.printing ?? {}, results: s.results ?? [], data: s.data ?? {} }; }
  catch { return { done: {}, printing: {}, results: [], data: {} }; }
}
export function saveState(file, state) {
  const keys = Object.keys(state.done);
  if (keys.length > 5000) for (const k of keys.slice(0, keys.length - 5000)) delete state.done[k]; // oldest first
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, file); // a power cut leaves the old file or the new one, never half of one
}

/* ---------- Talking to BitePay ---------- */

async function call(cfg, path, body) {
  const res = await fetch(cfg.server + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  let json = {};
  try { json = await res.json(); } catch { /* an empty or odd reply */ }
  return { status: res.status, json };
}

/** Sends every answer BitePay has not accepted yet. An answer stays saved until BitePay says 200. */
export async function flushResults(cfg, state) {
  while (state.results.length) {
    const r = state.results[0];
    const out = await call(cfg, "/api/public/fiscal/result", r);
    if (out.status === 200 || out.status === 404 || out.status === 400) { state.results.shift(); saveState(cfg.stateFile, state); if (out.status !== 200) log(`BitePay refused an answer (${out.status}): ${out.json?.error ?? ""}`); }
    else throw new Error(`BitePay answered ${out.status} while sending a result`);
  }
}

/* ---------- Drivers ---------- */

const drivers = new Map();
export async function driverFor(cfg, name) {
  if (!/^[a-z0-9][a-z0-9._-]{0,39}$/.test(name)) throw new Error(`Bad driver name "${name}"`);
  if (!drivers.has(name)) {
    const file = join(cfg.driverDir, `${name}.mjs`);
    if (!existsSync(file)) throw new DriverError(`No driver "${name}" in ${cfg.driverDir}. Ask your installer for the ${name}.mjs file and put it there.`);
    drivers.set(name, (await import(pathToFileURL(file).href)).default);
  }
  return drivers.get(name);
}

/** Runs one receipt through the driver. Returns the answer to send to BitePay. */
async function print(cfg, state, job, device) {
  const driver = await driverFor(cfg, device.driver);
  const data = (state.data[device.driver] ??= {});
  const ctx = { log, data, device, save: () => saveState(cfg.stateFile, state) };
  if (job.kind === "test") {
    const r = await driver.selfTest(device, ctx);
    return { fiscal_no: "TEST", device_serial: r?.device_serial ?? null };
  }
  if (job.kind === "refund") return driver.refund(job.payload, device, ctx);
  return driver.sale(job.payload, device, ctx);
}

/** One receipt, start to finish, with every step saved before the next one begins. */
export async function handle(cfg, state, job, device) {
  const doneKey = `${job.kind}:${job.payload?.ref ?? job.id}`;
  const answer = (body) => { state.results.push({ job_id: job.id, ...body }); saveState(cfg.stateFile, state); };

  if (job.kind !== "test" && state.done[doneKey]) { log(`Receipt ${doneKey} was already printed; telling BitePay again, not printing again.`); answer({ ok: true, ...state.done[doneKey] }); return; }
  if (state.printing[job.id]) { log(`Receipt ${job.id} was being printed when the bridge stopped. Not printing it again.`); delete state.printing[job.id]; answer({ outcome: "unknown", error: "The bridge stopped while this receipt was printing. Look at the machine's last slip." }); return; }

  const started = await call(cfg, "/api/public/fiscal/result", { job_id: job.id, outcome: "started" });
  if (started.status !== 200 || started.json?.accepted === false) { log(`Could not confirm receipt ${job.id} (${started.status}). Leaving it for BitePay to offer again.`); return; }

  state.printing[job.id] = { kind: job.kind, ref: job.payload?.ref ?? null, at: Date.now() };
  saveState(cfg.stateFile, state);
  try {
    const result = await print(cfg, state, job, device);
    if (job.kind !== "test") state.done[doneKey] = result;
    delete state.printing[job.id];
    answer({ ok: true, ...result });
    log(`${job.kind} ${job.payload?.ref ?? ""} printed: fiscal number ${result.fiscal_no}`);
  } catch (e) {
    delete state.printing[job.id];
    const err = e instanceof DriverError ? e : new DriverError(e?.message ?? String(e), { retry: false, maybePrinted: true }); // an unexpected error: assume it may have printed
    log(`${job.kind} ${job.payload?.ref ?? ""} failed: ${err.message}`);
    answer(err.maybePrinted ? { outcome: "unknown", error: err.message } : { ok: false, error: err.message, retry: err.retry });
  }
}

/**
 * A receipt that was "in the middle of printing" when the bridge stopped (power cut, closed window).
 * Nobody can know if the slip came out, so BitePay is told "unknown" once and the note is cleared.
 * Clearing it matters: if the owner checks the machine and presses "Try again", the receipt comes
 * back with the same id and must be allowed to print then.
 */
export function settleStale(cfg, state) {
  const ids = Object.keys(state.printing);
  for (const id of ids) {
    log(`Receipt ${id} was being printed when the bridge stopped. Telling BitePay to check the machine; it will not be printed again by itself.`);
    state.results.push({ job_id: id, outcome: "unknown", error: "The bridge stopped while this receipt was printing. Look at the machine's last slip." });
    delete state.printing[id];
  }
  if (ids.length) saveState(cfg.stateFile, state);
  return ids.length;
}

export async function runOnce(cfg, state, info = {}) {
  await flushResults(cfg, state);
  const pulled = await call(cfg, "/api/public/fiscal/pull", { version: VERSION, driver: info.driver ?? null });
  if (pulled.status === 401) throw Object.assign(new Error("BitePay does not accept this pairing key. Make a new key in Settings → Fiscal machines."), { fatalFor: 30_000 });
  if (pulled.status !== 200) throw new Error(`BitePay answered ${pulled.status}`);
  const { device, jobs = [], enabled, poll_ms } = pulled.json;
  info.driver = device?.driver;
  if (enabled === false) return { wait: poll_ms ?? 15_000, note: "this machine is switched off in BitePay" };
  for (const job of jobs) await handle(cfg, state, job, device);
  await flushResults(cfg, state);
  return { wait: jobs.length ? 500 : (poll_ms ?? 4_000), jobs: jobs.length };
}

async function main() {
  const path = resolve(process.argv[2] ?? join(process.cwd(), "config.json"));
  if (!existsSync(path)) { console.error(`No config file at ${path}. Copy config.example.json to config.json and fill it in.`); process.exit(1); }
  const cfg = loadConfig(path);
  const state = loadState(cfg.stateFile);
  log(`BitePay EFD bridge ${VERSION} started. Server ${cfg.server}`);
  settleStale(cfg, state);
  const info = {};
  let quiet = false;
  for (;;) {
    let wait = 10_000;
    try {
      const r = await runOnce(cfg, state, info);
      wait = r.wait;
      if (quiet) { log("Connected to BitePay again."); quiet = false; }
      if (r.note && !quiet) log(r.note);
    } catch (e) {
      if (!quiet || e.fatalFor) log(`Problem: ${e.message}`);
      quiet = true;
      wait = e.fatalFor ?? 10_000;
    }
    await sleep(wait);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
