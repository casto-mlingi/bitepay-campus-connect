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
import { mergeSnapshots } from "@/lib/snapshot-merge";
import { isLocalSyncHost } from "@/lib/snapshot-safety";
import { canonicalStringify, retainDeviceState } from "@/lib/sync-checkpoint";
import { changedRows, type SnapshotData } from "@/lib/snapshot-scope";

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
  /** Kept for API compatibility — conflicts are merged automatically now. */
  conflict: null;
};

/** Routine calls; first downloads and large uploads get the long limit (big catalogs on slow links). */
const SYNC_TIMEOUT_MS = 20_000;
const LONG_SYNC_TIMEOUT_MS = 60_000;
const LARGE_PAYLOAD = 1_000_000;
const FULL_UPLOAD_EVERY_MS = 30 * 60_000;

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
    setState((s) => ({ ...s, status: "error", pendingPush: pendingPush || s.pendingPush, error: message }));
  }, []);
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

  /** Adopt a payload as the new local truth without re-triggering a push. */
  const adopt = useCallback((payload: string, revision: number, etag?: string | null) => {
    // Preserve the pre-refresh device copy for recovery, including old offline history.
    try {
      const old = localStorage.getItem(SNAPSHOT_KEY);
      if (old && old !== payload && !localStorage.getItem(`${SNAPSHOT_KEY}.recovery`)) localStorage.setItem(`${SNAPSHOT_KEY}.recovery`, old);
    } catch { /* Database versions remain the primary backup. */ }
    const parsed = retainDeviceState(JSON.parse(payload) as T, snapshotRef.current);
    suppressedRef.current = parsed;
    syncedRef.current = parsed;
    snapshotRef.current = parsed;
    applyRef.current(parsed);
    try { localStorage.setItem(SNAPSHOT_KEY, serialize(parsed)); } catch { /* ignore */ }
    saveEtag(etag);
    markClean(revision);
  }, [markClean, serialize, saveEtag]);

  /** Merge the remote payload with local edits, adopt it and publish the result. */
  const mergeAndPublish = useCallback(async (remotePayload: string, remoteRevision: number) => {
    setState((s) => ({ ...s, status: "merging" }));
    let merged: T;
    try {
      merged = mergeSnapshots(snapshotRef.current, JSON.parse(remotePayload) as T);
    } catch {
      merged = snapshotRef.current;
    }
    const payload = JSON.stringify(merged);
    const revision = remoteRevision + 1;
    dirtyRef.current = true;
    baseRevisionRef.current = remoteRevision;
    suppressedRef.current = merged;
    snapshotRef.current = merged;
    applyRef.current(merged);
    try {
      localStorage.setItem(SNAPSHOT_KEY, payload);
      localStorage.setItem(BASE_KEY, String(remoteRevision));
      localStorage.setItem(DIRTY_KEY, "1");
    } catch { /* retry from memory */ }
    try {
      const res = await withTimeout(pushSnapshot({ data: { key, revision, baseRevision: remoteRevision, payload } }), "Database upload", payload.length > LARGE_PAYLOAD ? LONG_SYNC_TIMEOUT_MS : SYNC_TIMEOUT_MS);
      if (res.ok) {
        baseRevisionRef.current = res.revision;
        try { localStorage.setItem(BASE_KEY, String(res.revision)); } catch { /* retry */ }
        // Acknowledge only the exact copy sent: any edit since replaced the snapshot object.
        if (snapshotRef.current === merged) adopt(res.payload, res.revision, res.etag);
        else syncedRef.current = merged;
        noteSuccess();
        setState((s) => ({ ...s, status: "synced", pendingPush: dirtyRef.current, revision: revisionRef.current, lastSyncedAt: Date.now(), error: null }));
        return;
      }
    } catch (err) {
      noteFailure(err, true);
      return;
    }
    // Someone published again mid-merge — the next tick will merge that too.
    revisionRef.current = revision;
    dirtyRef.current = true;
    setState((s) => ({ ...s, status: "pushing", pendingPush: true, revision }));
  }, [key, adopt, noteFailure, noteSuccess]);

  const remotePull = useCallback(async (force = false) => {
    if (activeDbProfile() !== "postgres") return;
    if (busyRef.current) return;
    busyRef.current = true;
    setState((s) => ({ ...s, status: "pulling", error: null }));
    try {
      const etag = force ? undefined : etagRef.current ?? undefined;
      const res = await withTimeout(pullSnapshot({ data: { key, etag } }), "Database refresh", etag ? SYNC_TIMEOUT_MS : LONG_SYNC_TIMEOUT_MS);
      readyRef.current = true;
      if (res.found && res.notModified) {
        // Other businesses changed, ours did not: our copy is current at this revision.
        if (res.revision > baseRevisionRef.current) {
          baseRevisionRef.current = res.revision;
          if (!dirtyRef.current) revisionRef.current = res.revision;
          try { localStorage.setItem(BASE_KEY, String(res.revision)); } catch { /* retry */ }
        }
      } else if (res.found && res.payload && (force || res.revision > baseRevisionRef.current || res.etag !== etagRef.current)) {
        if (dirtyRef.current) {
          if (isLocalSyncHost(window.location.host)) {
            // Keep test/offline data local, never publish it during a refresh.
            setState((s) => ({ ...s, status: "idle", pendingPush: true }));
            return;
          }
          saveEtag(res.etag);
          await mergeAndPublish(res.payload, res.revision);
          return;
        }
        adopt(res.payload, res.revision, res.etag);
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
  }, [key, adopt, mergeAndPublish, noteFailure, noteSuccess, saveEtag]);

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
      const upload = (base: number) => {
        // Only rows added or edited since the last agreed copy; a full copy when that copy is unknown.
        // Safety net: a periodic full copy converges even if some edit ever changed a row in place.
        const fullDue = Date.now() - lastFullRef.current > FULL_UPLOAD_EVERY_MS;
        const diff = syncedRef.current && !fullDue ? changedRows(sent as SnapshotData, syncedRef.current as SnapshotData) : null;
        if (!diff) lastFullRef.current = Date.now();
        const payload = diff ? JSON.stringify(diff.delta) : serialize(sent);
        return withTimeout(pushSnapshot({ data: { key, revision, baseRevision: base, payload, delta: !!diff } }), "Database upload", payload.length > LARGE_PAYLOAD ? LONG_SYNC_TIMEOUT_MS : SYNC_TIMEOUT_MS);
      };
      let res = await upload(baseRevisionRef.current);
      if (!res.ok && res.stale) {
        // The server moved on. If our business's view is unchanged (another store saved), retry at the new revision.
        const remote = await withTimeout(pullSnapshot({ data: { key, etag: etagRef.current ?? undefined } }), "Database recovery", etagRef.current ? SYNC_TIMEOUT_MS : LONG_SYNC_TIMEOUT_MS);
        if (remote.found && remote.notModified && syncedRef.current) {
          baseRevisionRef.current = remote.revision;
          res = await upload(remote.revision);
        } else {
          if (remote.found && remote.payload) { saveEtag(remote.etag); await mergeAndPublish(remote.payload, remote.revision); }
          return;
        }
        if (!res.ok) { revisionRef.current = revision; setState((s) => ({ ...s, status: "pushing", pendingPush: true })); return; }
      }
      if (!res.ok) return;
      baseRevisionRef.current = res.revision;
      try { localStorage.setItem(BASE_KEY, String(res.revision)); } catch { /* retry */ }
      // Acknowledge only the exact copy sent: any edit since replaced the snapshot object.
      if (snapshotRef.current === sent) adopt(res.payload, res.revision, res.etag);
      else syncedRef.current = sent;
      noteSuccess();
      setState((s) => ({ ...s, status: "synced", pendingPush: dirtyRef.current, revision: revisionRef.current, lastSyncedAt: Date.now(), error: null }));
    } catch (err) {
      noteFailure(err, true);
    } finally {
      busyRef.current = false;
    }
  }, [key, adopt, mergeAndPublish, noteFailure, noteSuccess, remotePull, serialize, saveEtag]);

  /** Retained for API compatibility: merging happens automatically. */
  const resolveConflict = useCallback(async (_choice: "local" | "remote") => {
    await remotePull(false);
  }, [remotePull]);

  // Boot: local first (instant + offline safe), then remote.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(SNAPSHOT_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as T;
        suppressedRef.current = cached;
        snapshotRef.current = cached;
        applyRef.current(cached);
      }
      revisionRef.current = Number(localStorage.getItem(`${SNAPSHOT_KEY}.rev`) ?? 0);
      baseRevisionRef.current = Number(localStorage.getItem(BASE_KEY) ?? 0);
      dirtyRef.current = localStorage.getItem(DIRTY_KEY) === "1";
      // A clean cached copy is the server view it was downloaded as; a dirty one is uploaded in full once.
      if (raw && !dirtyRef.current) { syncedRef.current = snapshotRef.current; etagRef.current = localStorage.getItem(ETAG_KEY); }
    } catch {
      /* corrupt snapshot — start fresh */
    }
    if (!localStorage.getItem(SNAPSHOT_KEY)) suppressedRef.current = snapshotRef.current;
    setHydrated(true);
    setState((s) => ({ ...s, revision: revisionRef.current, pendingPush: dirtyRef.current }));
    // No unpushed local edits → the database is the source of truth.
    if (navigator.onLine) void remotePull(!dirtyRef.current);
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
    const payload = serialize(snapshot);
    revisionRef.current += 1;
    changeRef.current += 1;
    const rev = revisionRef.current;
    dirtyRef.current = true;
    try {
      localStorage.setItem(SNAPSHOT_KEY, payload);
      localStorage.setItem(`${SNAPSHOT_KEY}.rev`, String(rev));
      localStorage.setItem(DIRTY_KEY, "1");
    } catch {
      /* quota exceeded — remote push still carries the data */
    }
    setState((s) => ({ ...s, revision: rev, pendingPush: true }));
    // The 250ms window only coalesces the burst of updates a single user
    // action produces, so every data injection lands in Postgres right away.
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { void remotePush(); }, 250);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [snapshot, hydrated, remotePush, serialize]);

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
    const id = setInterval(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (Date.now() < nextTryRef.current) return;
      if (pendingRef.current) { void remotePush(); return; }
      void remotePull(false);
    }, 5000);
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
