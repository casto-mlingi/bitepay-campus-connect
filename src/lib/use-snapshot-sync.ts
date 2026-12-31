/**
 * Offline-first snapshot sync with automatic merging.
 *
 * - Every state change is mirrored to localStorage immediately (works offline).
 * - When online, the snapshot is pushed to Postgres almost immediately.
 * - On boot (and on manual pull) the remote snapshot is fetched.
 * - When this device and the database both changed, the two snapshots are
 *   merged record-by-record (see `mergeSnapshots`) and the result is published.
 *   The user is never asked to choose a winner and nothing is discarded, so the
 *   same device can be shared by many owners without any prompts.
 * - Downloads carry the last view tag (etag): an unchanged view costs a few
 *   bytes. Uploads send only rows that changed since the last agreed copy
 *   (identity diff, see changedRows); the server lays them over its copy.
 * - Change detection uses object identity, never a key-sorted re-serialization
 *   of the whole store on every edit.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pushSnapshot, pullSnapshot } from "@/lib/sync.functions";
import { CAN_UNPACK, unpackView } from "@/lib/sync-pack";
import { mergeSnapshots } from "@/lib/snapshot-merge";
import { isLocalSyncHost } from "@/lib/snapshot-safety";
import { canonicalStringify, retainDeviceState } from "@/lib/sync-checkpoint";
import { changedRows, chunkDelta, limitToView, type SnapshotData } from "@/lib/snapshot-scope";
import { createFieldWriter, deviceDelete, deviceGet, deviceLoadFields, devicePut, deviceStoreAvailable } from "@/lib/device-store";
import { applyViewDelta, type ViewDelta } from "@/lib/view-delta";

export const SNAPSHOT_KEY = "bitepay.snapshot.v1";
const DIRTY_KEY = `${SNAPSHOT_KEY}.dirty`;
/** Revision the local snapshot was last known to agree with the server on. */
const BASE_KEY = `${SNAPSHOT_KEY}.base`;
/** Tag of the last downloaded view; lets the server answer "not modified". */
const ETAG_KEY = `${SNAPSHOT_KEY}.etag`;
export const DB_PROFILE_KEY = "bitepay.active_db_profile";
export type DbProfileId = "memory" | "postgres";

export function activeDbProfile(): DbProfileId {
  if (typeof window === "undefined") return "postgres";
  return (localStorage.getItem(DB_PROFILE_KEY) as DbProfileId) || "postgres";
}

export type SyncStatus = "idle" | "pulling" | "pushing" | "merging" | "synced" | "offline" | "error";

export type SyncState = {
  status: SyncStatus;
  revision: number;
  lastSyncedAt: number | null;
  pendingPush: boolean;
  error: string | null;
  /** false when the last save to this device's storage failed (work is then only in the open app). */
  savedOnDevice: boolean;
  deviceError: string | null;
  /** Records changed on this device and not yet in the database (null = not counted yet). */
  waiting: number | null;
  /** Kept for API compatibility — conflicts are merged automatically now. */
  conflict: null;
};

/** Routine calls; first downloads and large uploads get the long limit (big catalogs on slow links). */
const SYNC_TIMEOUT_MS = 20_000;
const LONG_SYNC_TIMEOUT_MS = 60_000;
const LARGE_PAYLOAD = 1_000_000;
const FULL_UPLOAD_EVERY_MS = 30 * 60_000;
/** How often a hidden tab / backgrounded app checks for news (visible screens: every ~5 s). */
const HIDDEN_CHECK_MS = 60_000;
/** Previous device copy kept once for recovery (moved from localStorage into device storage). */
const RECOVERY_KEY = `${SNAPSHOT_KEY}.recovery`;

/** Server calls that may come back as gzip text: ask for it when this device can unpack it, and unpack it on arrival. */
type PushArg = NonNullable<Parameters<typeof pushSnapshot>[0]>;
type PullArg = NonNullable<Parameters<typeof pullSnapshot>[0]>;
const pushView = async (arg: PushArg) => unpackView(await pushSnapshot({ data: { ...(arg.data as NonNullable<PushArg["data"]>), gzip: CAN_UNPACK } }));
const pullView = async (arg: PullArg) => unpackView(await pullSnapshot({ data: { ...(arg.data as NonNullable<PullArg["data"]>), gzip: CAN_UNPACK } }));

async function withTimeout<T>(operation: Promise<T>, label: string, ms = SYNC_TIMEOUT_MS): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timed out. Retrying automatically.`)), ms);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

type Options<T> = {
  /** Serializable snapshot of everything we want to persist. */
  snapshot: T;
  /** Applies a snapshot coming from localStorage or the remote database. */
  apply: (snapshot: T) => void;
  /** Sync key (one row per deployment). */
  key?: string;
  isOnline: boolean;
};

/** Same data without serializing: every field of `adopted` is the same object in `current`. */
function sameFields(current: unknown, adopted: unknown): boolean {
  if (!current || !adopted || typeof current !== "object" || typeof adopted !== "object") return false;
  const a = current as Record<string, unknown>, b = adopted as Record<string, unknown>;
  for (const k of Object.keys(b)) if (a[k] !== b[k]) return false;
  return true;
}

export function useSnapshotSync<T>({ snapshot, apply, key = "global", isOnline }: Options<T>) {
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState<SyncState>({
    status: "idle",
    revision: 0,
    lastSyncedAt: null,
    pendingPush: false,
    error: null,
    savedOnDevice: true,
    deviceError: null,
    waiting: null,
    conflict: null,
  });
  const revisionRef = useRef(0);
  const baseRevisionRef = useRef(0);
  const changeRef = useRef(0);
  const readyRef = useRef(false);
  const dirtyRef = useRef(false);
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Snapshot just applied from storage/server; its echo through React state is not a local edit. */
  const suppressedRef = useRef<T | null>(null);
  /** Last copy known to match the server view; uploads send rows that differ from it. */
  const syncedRef = useRef<T | null>(null);
  const etagRef = useRef<string | null>(null);
  const lastFullRef = useRef(Date.now());
  /** One serialization per change, reused by the full upload path. */
  const serializedRef = useRef<{ snap: T; text: string } | null>(null);
  const serialize = useCallback((snap: T) => {
    if (serializedRef.current?.snap === snap) return serializedRef.current.text;
    const text = JSON.stringify(snap);
    serializedRef.current = { snap, text };
    return text;
  }, []);
  const saveEtag = useCallback((etag: string | null | undefined) => {
    etagRef.current = etag ?? null;
    try { if (etag) localStorage.setItem(ETAG_KEY, etag); else localStorage.removeItem(ETAG_KEY); } catch { /* optional */ }
  }, []);
  const busyRef = useRef(false);
  // Transient network/database hiccups shouldn't paint the UI red — only show
  // the error state once several consecutive attempts have failed.
  const failRef = useRef(0);
  // Exponential backoff with jitter: slow links get breathing room instead of
  // a request storm, and the next attempt is scheduled automatically.
  const nextTryRef = useRef(0);
  /** How many changed records are still not in the database (null when unknown). */
  const countWaiting = useCallback(() => {
    if (!dirtyRef.current) return 0;
    return syncedRef.current ? changedRows(snapshotRef.current as SnapshotData, syncedRef.current as SnapshotData).count : null;
  }, []);
  const noteFailure = useCallback((err: unknown, pendingPush: boolean) => {
    failRef.current += 1;
    const delay = Math.min(60_000, 2_000 * 2 ** (failRef.current - 1));
    nextTryRef.current = Date.now() + delay + Math.random() * 1_000;
    const message = err instanceof Error ? err.message : String(err);
    const needsSignIn = /sign in again|account is unavailable/i.test(message);
    if (failRef.current < 3 && !needsSignIn) {
      setState((s) => ({ ...s, status: "idle", pendingPush: pendingPush || s.pendingPush, error: null }));
      return;
    }
    let waiting: number | null = null;
    try { waiting = countWaiting(); } catch { /* unknown */ }
    setState((s) => ({ ...s, status: "error", pendingPush: pendingPush || s.pendingPush, error: message, waiting }));
  }, [countWaiting]);
  const noteSuccess = useCallback(() => {
    failRef.current = 0;
    nextTryRef.current = 0;
    setState((s) => ({ ...s, error: null }));
  }, []);

  const markClean = useCallback((rev: number) => {
    revisionRef.current = rev;
    baseRevisionRef.current = rev;
    dirtyRef.current = false;
    try {
      localStorage.setItem(`${SNAPSHOT_KEY}.rev`, String(rev));
      localStorage.setItem(BASE_KEY, String(rev));
      localStorage.setItem(DIRTY_KEY, "0");
    } catch { /* ignore */ }
  }, []);

  // ---- Device storage (IndexedDB per field; localStorage only where IndexedDB is missing) ----
  const writerRef = useRef<ReturnType<typeof createFieldWriter> | null>(null);
  /** Copy whose fields were last handed to device storage; only fields that differ from it are written. */
  const persistedRef = useRef<T | null>(null);
  const migratedRef = useRef(false);
  const noteDevice = useCallback((ok: boolean, error?: string) => {
    setState((s) => (s.savedOnDevice === ok && (ok || s.deviceError === error)) ? s : { ...s, savedOnDevice: ok, deviceError: ok ? null : error ?? "Could not save on this device" });
  }, []);
  const persistLocal = useCallback((snap: T) => {
    const prev = persistedRef.current as Record<string, unknown> | null;
    persistedRef.current = snap;
    if (deviceStoreAvailable()) {
      if (!writerRef.current) {
        writerRef.current = createFieldWriter((ok, error) => {
        noteDevice(ok, error);
        if (ok && !migratedRef.current) {
          // First good write: move old single-copy saves out of the way (kept once as the recovery copy).
          migratedRef.current = true;
          void (async () => {
            try {
              const old = localStorage.getItem(RECOVERY_KEY) ?? localStorage.getItem(SNAPSHOT_KEY) ?? (await deviceGet(SNAPSHOT_KEY));
              if (old && !(await deviceGet(RECOVERY_KEY))) await devicePut(RECOVERY_KEY, old);
              localStorage.removeItem(RECOVERY_KEY);
              localStorage.removeItem(SNAPSHOT_KEY);
              await deviceDelete(SNAPSHOT_KEY);
            } catch { /* keep the old copies; nothing is lost */ }
          })();
        }
        });
        // Keep fields already stored (from boot) in the saved field list.
        writerRef.current.remember(Object.keys(prev ?? {}));
      }
      const changed: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(snap as Record<string, unknown>)) if (!prev || prev[k] !== v) changed[k] = v;
      if (Object.keys(changed).length) writerRef.current.write(changed);
      return;
    }
    try { localStorage.setItem(SNAPSHOT_KEY, serialize(snap)); noteDevice(true); }
    catch (e) { noteDevice(false, e instanceof Error ? e.message : "Phone storage is full"); }
  }, [noteDevice, serialize]);
  /** Keep the copy the device had before its first server refresh, once, for recovery. */
  const keepRecoveryCopy = useCallback(() => {
    if (!deviceStoreAvailable()) return;
    try { if (localStorage.getItem(`${RECOVERY_KEY}.kept`) === "1") return; localStorage.setItem(`${RECOVERY_KEY}.kept`, "1"); } catch { return; }
    const current = snapshotRef.current as Record<string, unknown>;
    if (!current || !Object.values(current).some((v) => Array.isArray(v) && v.length)) return;
    const old = JSON.stringify(current);
    void deviceGet(RECOVERY_KEY).then((has) => (has ? undefined : devicePut(RECOVERY_KEY, old))).catch(() => { /* database versions remain the primary backup */ });
  }, []);

  /** The server view the device holds (matching etagRef); change-only downloads are applied to it. */
  const etagViewRef = useRef<T | null>(null);
  /** Turn a download (whole view or change set) into the current server view, or null if it cannot be rebuilt. */
  const viewFrom = useCallback((res: { payload?: string | null; delta?: string | null }): T | null => {
    if (res.payload) return JSON.parse(res.payload) as T;
    if (res.delta && etagViewRef.current) return applyViewDelta(etagViewRef.current as Record<string, unknown>, JSON.parse(res.delta) as ViewDelta) as T;
    return null;
  }, []);
  const rememberView = useCallback((view: T | null, etag: string | null | undefined) => {
    etagViewRef.current = view && etag ? view : null;
    saveEtag(view && etag ? etag : null);
  }, [saveEtag]);

  /** Adopt a server view as the new local truth without re-triggering a push. */
  const adopt = useCallback((view: T, revision: number, etag?: string | null) => {
    // Preserve the pre-refresh device copy for recovery, including old offline history.
    keepRecoveryCopy();
    const parsed = retainDeviceState(view, snapshotRef.current);
    suppressedRef.current = parsed;
    syncedRef.current = parsed;
    snapshotRef.current = parsed;
    applyRef.current(parsed);
    persistLocal(parsed);
    rememberView(view, etag);
    markClean(revision);
  }, [markClean, persistLocal, keepRecoveryCopy, rememberView]);

  /**
   * Upload a change set in pieces (~400 KB each, dependency order). Each piece
   * is committed on its own; only the last asks for the updated view back.
   */
  const sendChanges = useCallback(async (delta: SnapshotData, base: number, revision: number) => {
    const pieces = chunkDelta(delta);
    let res: Awaited<ReturnType<typeof pushSnapshot>> | null = null;
    for (let i = 0; i < pieces.length; i++) {
      const payload = JSON.stringify(pieces[i]);
      const last = i === pieces.length - 1;
      res = await withTimeout(pushView({ data: { key, revision, baseRevision: base, payload, delta: true, view: last, etag: last && etagViewRef.current ? etagRef.current ?? undefined : undefined } }), "Database upload", payload.length > LARGE_PAYLOAD ? LONG_SYNC_TIMEOUT_MS : SYNC_TIMEOUT_MS);
      if (!res.ok) return res;
      base = res.revision;
      baseRevisionRef.current = res.revision;
      try { localStorage.setItem(BASE_KEY, String(res.revision)); } catch { /* retry */ }
      if (!last) setState((s) => ({ ...s, status: "pushing", waiting: s.waiting === null ? null : Math.max(0, s.waiting - Object.values(pieces[i]).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0)) }));
    }
    return res;
  }, [key]);

  /**
   * Merge the remote payload with local edits, adopt it, then upload only what
   * the server does not have yet (never other businesses' leftovers), in pieces.
   */
  const mergeAndPublish = useCallback(async (remote: T, remoteRevision: number, remoteEtag?: string | null) => {
    setState((s) => ({ ...s, status: "merging" }));
    rememberView(remote, remoteEtag);
    let merged: T;
    try {
      merged = mergeSnapshots(snapshotRef.current, remote);
    } catch {
      merged = snapshotRef.current;
    }
    const revision = remoteRevision + 1;
    dirtyRef.current = true;
    baseRevisionRef.current = remoteRevision;
    suppressedRef.current = merged;
    snapshotRef.current = merged;
    applyRef.current(merged);
    persistLocal(merged);
    try {
      localStorage.setItem(BASE_KEY, String(remoteRevision));
      localStorage.setItem(DIRTY_KEY, "1");
    } catch { /* retry from memory */ }
    const delta = limitToView(changedRows(merged as SnapshotData, remote as SnapshotData).delta, remote as SnapshotData);
    const count = Object.values(delta).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
    if (count === 0) {
      // Nothing of ours is missing on the server: take its copy (drops stale other-business leftovers).
      if (snapshotRef.current === merged) adopt(remote, remoteRevision, remoteEtag);
      noteSuccess();
      setState((s) => ({ ...s, status: "synced", pendingPush: dirtyRef.current, revision: revisionRef.current, lastSyncedAt: Date.now(), error: null, waiting: 0 }));
      return;
    }
    setState((s) => ({ ...s, status: "pushing", waiting: count }));
    try {
      const res = await sendChanges(delta, remoteRevision, revision);
      if (res?.ok) {
        // Acknowledge only the exact copy sent: any edit since replaced the snapshot object.
        const view = viewFrom(res);
        if (snapshotRef.current === merged && view) adopt(view, res.revision, res.etag);
        else { syncedRef.current = merged; rememberView(view, res.etag); }
        noteSuccess();
        setState((s) => ({ ...s, status: "synced", pendingPush: dirtyRef.current, revision: revisionRef.current, lastSyncedAt: Date.now(), error: null, waiting: countWaiting() }));
        return;
      }
    } catch (err) {
      noteFailure(err, true);
      return;
    }
    // Someone published again mid-upload — the next tick fetches and sends what is still missing.
    revisionRef.current = revision;
    dirtyRef.current = true;
    setState((s) => ({ ...s, status: "pushing", pendingPush: true, revision }));
  }, [adopt, noteFailure, noteSuccess, persistLocal, sendChanges, countWaiting, rememberView, viewFrom]);

  const remotePull = useCallback(async (force = false) => {
    if (activeDbProfile() !== "postgres") return;
    if (busyRef.current) return;
    busyRef.current = true;
    setState((s) => ({ ...s, status: "pulling", error: null }));
    try {
      const etag = force ? undefined : etagRef.current ?? undefined;
      const res = await withTimeout(pullView({ data: { key, etag, acceptDelta: !!etag && !!etagViewRef.current } }), "Database refresh", etag ? SYNC_TIMEOUT_MS : LONG_SYNC_TIMEOUT_MS);
      readyRef.current = true;
      if (res.found && res.notModified) {
        // Other businesses changed, ours did not: our copy is current at this revision.
        if (res.revision > baseRevisionRef.current) {
          baseRevisionRef.current = res.revision;
          if (!dirtyRef.current) revisionRef.current = res.revision;
          try { localStorage.setItem(BASE_KEY, String(res.revision)); } catch { /* retry */ }
        }
      } else if (res.found && (res.payload || res.delta) && (force || res.revision > baseRevisionRef.current || res.etag !== etagRef.current)) {
        const view = viewFrom(res);
        if (!view) { rememberView(null, null); return; }
        if (dirtyRef.current) {
          if (isLocalSyncHost(window.location.host)) {
            // Keep test/offline data local, never publish it during a refresh.
            setState((s) => ({ ...s, status: "idle", pendingPush: true }));
            return;
          }
          await mergeAndPublish(view, res.revision, res.etag);
          return;
        }
        adopt(view, res.revision, res.etag);
      }
      noteSuccess();
      setState((s) => ({
        ...s,
        status: "synced",
        pendingPush: dirtyRef.current,
        revision: revisionRef.current,
        lastSyncedAt: Date.now(),
      }));
    } catch (err) {
      noteFailure(err, false);
    } finally {
      busyRef.current = false;
    }
  }, [key, adopt, mergeAndPublish, noteFailure, noteSuccess, viewFrom, rememberView]);

  const remotePush = useCallback(async () => {
    if (activeDbProfile() !== "postgres") return;
    if (isLocalSyncHost(window.location.host)) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setState((s) => ({ ...s, status: "offline", pendingPush: true }));
      return;
    }
    if (busyRef.current) return;
    if (!readyRef.current) {
      await remotePull(false);
      return;
    }
    busyRef.current = true;
    setState((s) => ({ ...s, status: "pushing", error: null }));
    try {
      const sent = snapshotRef.current;
      const revision = revisionRef.current;
      if (!syncedRef.current) {
        // Unsent work with no agreed copy (e.g. saved before an update): fetch the
        // server copy, merge, and send only the difference — never the whole store.
        const remote = await withTimeout(pullView({ data: { key } }), "Database recovery", LONG_SYNC_TIMEOUT_MS);
        const remoteView = remote.found ? viewFrom(remote) : null;
        if (remote.found && remoteView) await mergeAndPublish(remoteView, remote.revision, remote.etag);
        else if (!remote.found) {
          const first = await sendChanges(sent as SnapshotData, 0, revision);
          const view = first?.ok ? viewFrom(first) : null;
          if (first?.ok && view && snapshotRef.current === sent) adopt(view, first.revision, first.etag);
        }
        return;
      }
      const upload = async (base: number) => {
        // Safety net for small stores: a periodic full copy converges even if an edit ever changed a row in place.
        const fullDue = Date.now() - lastFullRef.current > FULL_UPLOAD_EVERY_MS && serialize(sent).length < LARGE_PAYLOAD;
        if (fullDue) {
          lastFullRef.current = Date.now();
          return withTimeout(pushView({ data: { key, revision, baseRevision: base, payload: serialize(sent), delta: false, etag: etagViewRef.current ? etagRef.current ?? undefined : undefined } }), "Database upload");
        }
        const diff = changedRows(sent as SnapshotData, syncedRef.current as SnapshotData);
        if (diff.count === 0) return null;
        setState((s) => ({ ...s, waiting: diff.count }));
        return sendChanges(diff.delta, base, revision);
      };
      let res = await upload(baseRevisionRef.current);
      if (res === null) {
        // Nothing differs from the server copy.
        if (snapshotRef.current === sent) markClean(baseRevisionRef.current);
        noteSuccess();
        setState((s) => ({ ...s, status: "synced", pendingPush: dirtyRef.current, revision: revisionRef.current, lastSyncedAt: Date.now(), error: null, waiting: 0 }));
        return;
      }
      if (!res.ok && res.stale) {
        // The server moved on. If our business's view is unchanged (another store saved), retry at the new revision.
        const held = etagViewRef.current ? etagRef.current ?? undefined : undefined;
        const remote = await withTimeout(pullView({ data: { key, etag: held, acceptDelta: !!held } }), "Database recovery", held ? SYNC_TIMEOUT_MS : LONG_SYNC_TIMEOUT_MS);
        if (remote.found && remote.notModified && syncedRef.current) {
          baseRevisionRef.current = remote.revision;
          res = await upload(remote.revision);
          if (res === null) { noteSuccess(); return; }
        } else {
          const remoteView = remote.found ? viewFrom(remote) : null;
          if (remote.found && remoteView) await mergeAndPublish(remoteView, remote.revision, remote.etag);
          else rememberView(null, null);
          return;
        }
        if (!res.ok) { revisionRef.current = revision; setState((s) => ({ ...s, status: "pushing", pendingPush: true })); return; }
      }
      if (!res.ok) return;
      baseRevisionRef.current = res.revision;
      try { localStorage.setItem(BASE_KEY, String(res.revision)); } catch { /* retry */ }
      // Acknowledge only the exact copy sent: any edit since replaced the snapshot object.
      const view = viewFrom(res);
      if (snapshotRef.current === sent && view) adopt(view, res.revision, res.etag);
      else { syncedRef.current = sent; rememberView(view, res.etag); }
      noteSuccess();
      setState((s) => ({ ...s, status: "synced", pendingPush: dirtyRef.current, revision: revisionRef.current, lastSyncedAt: Date.now(), error: null, waiting: countWaiting() }));
    } catch (err) {
      noteFailure(err, true);
    } finally {
      busyRef.current = false;
    }
  }, [key, adopt, mergeAndPublish, noteFailure, noteSuccess, remotePull, serialize, sendChanges, markClean, countWaiting, viewFrom, rememberView]);

  /** Retained for API compatibility: merging happens automatically. */
  const resolveConflict = useCallback(async (_choice: "local" | "remote") => {
    await remotePull(false);
  }, [remotePull]);

  // Boot: local first (instant + offline safe), then remote.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    void (async () => {
      // Device storage first (per-field copy), then older single-copy saves (migrated on first save).
      let cached: T | null = null;
      let fromFields = false;
      try {
        if (deviceStoreAvailable()) {
          const fields = await deviceLoadFields();
          if (fields && Object.keys(fields).length) { cached = fields as T; fromFields = true; }
          if (!cached) { const raw = await deviceGet(SNAPSHOT_KEY); if (raw) cached = JSON.parse(raw) as T; }
        }
      } catch { /* fall back */ }
      if (!cached) { try { const raw = localStorage.getItem(SNAPSHOT_KEY); if (raw) cached = JSON.parse(raw) as T; } catch { /* corrupt — start fresh */ } }
      if (cancelled) return;
      try {
        if (cached) {
          suppressedRef.current = cached;
          snapshotRef.current = cached;
          applyRef.current(cached);
        }
        revisionRef.current = Number(localStorage.getItem(`${SNAPSHOT_KEY}.rev`) ?? 0);
        baseRevisionRef.current = Number(localStorage.getItem(BASE_KEY) ?? 0);
        dirtyRef.current = localStorage.getItem(DIRTY_KEY) === "1";
        // A clean cached copy is the server view it was downloaded as; unsent work is reconciled by recovery upload.
        if (cached && !dirtyRef.current) {
          syncedRef.current = cached;
          const etag = localStorage.getItem(ETAG_KEY);
          if (etag && fromFields) { etagRef.current = etag; etagViewRef.current = cached; }
        }
      } catch { /* start fresh */ }
      if (!cached) suppressedRef.current = snapshotRef.current;
      if (fromFields && cached) {
        persistedRef.current = cached;
        writerRef.current = null;
      } else if (cached) persistLocal(cached);
      setHydrated(true);
      setState((s) => ({ ...s, revision: revisionRef.current, pendingPush: dirtyRef.current }));
      // No unpushed local edits → the database is the source of truth. A copy with a known
      // view tag only needs "not modified" or a change set; otherwise download it whole.
      if (navigator.onLine) void remotePull(!dirtyRef.current && !etagViewRef.current);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist locally on every change + push almost immediately.
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const echo = suppressedRef.current;
    suppressedRef.current = null;
    if (echo && (sameFields(snapshot, echo) || canonicalStringify(snapshot) === canonicalStringify(echo))) {
      // The state now holds the applied copy: keep it as the upload baseline.
      if (syncedRef.current === echo) syncedRef.current = snapshot;
      return;
    }
    revisionRef.current += 1;
    changeRef.current += 1;
    const rev = revisionRef.current;
    dirtyRef.current = true;
    persistLocal(snapshot);
    try {
      localStorage.setItem(`${SNAPSHOT_KEY}.rev`, String(rev));
      localStorage.setItem(DIRTY_KEY, "1");
    } catch { /* small flags; the snapshot itself is in device storage */ }
    setState((s) => ({ ...s, revision: rev, pendingPush: true }));
    // The 250ms window only coalesces the burst of updates a single user
    // action produces, so every data injection lands in Postgres right away.
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { void remotePush(); }, 250);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [snapshot, hydrated, remotePush, persistLocal]);

  // Flush the queue as soon as connectivity returns.
  useEffect(() => {
    if (isOnline) nextTryRef.current = 0;
    if (isOnline && hydrated && state.pendingPush) void remotePush();
    if (!isOnline) setState((s) => ({ ...s, status: "offline" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, hydrated]);

  // Keep dashboards live: poll for newer revisions and retry queued uploads.
  const pendingRef = useRef(state.pendingPush);
  pendingRef.current = state.pendingPush;
  useEffect(() => {
    if (!hydrated) return;
    // Visible screens (incl. untouched kitchen boards) check every ~5 s; a hidden tab or a
    // phone in a pocket checks once a minute. Waiting uploads always retry on schedule.
    let lastCheck = 0;
    const id = setInterval(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (Date.now() < nextTryRef.current) return;
      if (pendingRef.current) { void remotePush(); return; }
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      if (Date.now() - lastCheck < (hidden ? HIDDEN_CHECK_MS : 0)) return;
      lastCheck = Date.now();
      void remotePull(false);
    }, 5000 + Math.floor(Math.random() * 700));
    return () => clearInterval(id);
  }, [hydrated, remotePull, remotePush]);

  // Refresh when the tab regains focus / becomes visible; flush before it hides.
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const refresh = () => {
      if (pendingRef.current) void remotePush(); else void remotePull(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
      else if (pendingRef.current) void remotePush();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onVisibility);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onVisibility);
    };
  }, [hydrated, remotePull, remotePush]);

  return useMemo(() => ({
    ...state,
    hydrated,
    pushNow: () => remotePush(),
    pullNow: () => remotePull(true),
    resolveConflict,
  }), [state, hydrated, remotePush, remotePull, resolveConflict]);
}
