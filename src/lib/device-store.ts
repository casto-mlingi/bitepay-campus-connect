/**
 * Large, reliable on-device storage for the working snapshot.
 *
 * localStorage holds only ~5 MB and a full write fails silently once a big
 * catalog (e.g. 17k supermarket items) exceeds it, so unsent sales could live
 * only in the open tab. IndexedDB holds hundreds of MB and reports failures.
 * Values are plain strings; small flags (revision, dirty, etag) stay in
 * localStorage. No dependency: one object store, get/put/delete.
 */
const DB_NAME = "bitepay-device";
const STORE = "kv";
let opening: Promise<IDBDatabase> | null = null;

export const deviceStoreAvailable = () => typeof indexedDB !== "undefined";

function open(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    req.onerror = () => { opening = null; reject(req.error ?? new Error("Phone storage unavailable")); };
    req.onblocked = () => { opening = null; reject(new Error("Phone storage is busy in another tab")); };
  });
  return opening;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    // Resolve only when the transaction has committed to disk, not when the request is queued.
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error ?? new Error("Phone storage write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("Phone storage is full"));
  }));
}

export const deviceGet = (key: string) => run<string>("readonly", (s) => s.get(key) as IDBRequest<string>).then((v) => (typeof v === "string" ? v : null));
export const devicePut = (key: string, value: string) => run("readwrite", (s) => { s.put(value, key); }).then(() => undefined);
export const deviceDelete = (key: string) => run("readwrite", (s) => { s.delete(key); }).then(() => undefined);

/**
 * Serial writer for one key: only the newest value is written next, so rapid
 * edits never pile up and a slow write never overtakes a newer one.
 */
export function createLatestWriter(key: string, onResult: (ok: boolean, error?: string) => void) {
  let writing = false;
  let next: string | null = null;
  const pump = async () => {
    if (writing || next === null) return;
    writing = true;
    const value = next;
    next = null;
    try { await devicePut(key, value); onResult(true); }
    catch (e) { onResult(false, e instanceof Error ? e.message : String(e)); }
    finally { writing = false; void pump(); }
  };
  return {
    write(value: string) { next = value; void pump(); },
    /** True while a value is queued or being written. */
    busy: () => writing || next !== null,
  };
}

// ---- Per-field snapshot storage ----
// Each top-level field (products, orders, …) is its own record, stored as a
// structured clone (no JSON). A sale rewrites only the fields it changed, so a
// 17k-item catalog is not re-encoded on every sale.
const FIELD_PREFIX = "f:";
const FIELD_LIST = "f:__fields";

/** The saved working copy, or null when none was saved in this format. */
export async function deviceLoadFields(): Promise<Record<string, unknown> | null> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const store = tx.objectStore(STORE);
    const listReq = store.get(FIELD_LIST);
    const out: Record<string, unknown> = {};
    listReq.onsuccess = () => {
      const fields = listReq.result as string[] | undefined;
      if (!Array.isArray(fields)) return;
      for (const f of fields) {
        const r = store.get(FIELD_PREFIX + f);
        r.onsuccess = () => { if (r.result !== undefined) out[f] = r.result; };
      }
    };
    tx.oncomplete = () => resolve(Array.isArray(listReq.result) ? out : null);
    tx.onerror = () => reject(tx.error ?? new Error("Phone storage read failed"));
  });
}

/**
 * Serial writer for changed fields: rapid edits coalesce (newest value per
 * field wins) and each batch commits in one transaction, together with the
 * field list, so a reload never sees a half-written set.
 */
export function createFieldWriter(onResult: (ok: boolean, error?: string) => void) {
  let writing = false;
  let next = new Map<string, unknown>();
  const known = new Set<string>();
  const pump = async () => {
    if (writing || next.size === 0) return;
    writing = true;
    const batch = next;
    next = new Map();
    for (const f of batch.keys()) known.add(f);
    const list = [...known];
    try {
      await run("readwrite", (s) => {
        for (const [f, v] of batch) s.put(v, FIELD_PREFIX + f);
        s.put(list, FIELD_LIST);
      });
      onResult(true);
    } catch (e) {
      // Keep the failed values queued (unless newer ones arrived) so the next write retries them.
      for (const [f, v] of batch) if (!next.has(f)) next.set(f, v);
      onResult(false, e instanceof Error ? e.message : String(e));
      writing = false;
      return;
    }
    writing = false;
    void pump();
  };
  return {
    /** Seed the field list from what is already stored. */
    remember(fields: string[]) { for (const f of fields) known.add(f); },
    write(fields: Record<string, unknown>) { for (const [f, v] of Object.entries(fields)) next.set(f, v); void pump(); },
    busy: () => writing || next.size > 0,
  };
}
