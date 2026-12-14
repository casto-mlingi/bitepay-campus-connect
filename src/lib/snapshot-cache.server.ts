/**
 * Server memory cache for the shared snapshot.
 *
 * Every write raises `app_snapshots.revision` by exactly one (the database
 * guard enforces it), so a cheap `select revision` tells whether the decoded
 * copy in memory is current. Each viewer's scoped view, its etag and a row
 * fingerprint are built once per revision and shared by all devices with the
 * same scope; the last few fingerprints per viewer let devices download only
 * what changed (view-delta).
 */
import { createHash } from "node:crypto";
import { clientView, type SnapshotData, type Viewer } from "./snapshot-scope";
import { indexView, diffViews, deltaSize, type ViewIndex, type ViewDelta } from "./view-delta";

type View = { data: SnapshotData; payload: string; etag: string; index?: ViewIndex };
type Entry = { revision: number; updatedAt: string; snapshot: SnapshotData; views: Map<string, View> };

const entries = new Map<string, Entry>();
/** Recent view fingerprints per viewer (newest last), for change-only downloads. */
const history = new Map<string, { etag: string; index: ViewIndex }[]>();
const HISTORY_PER_VIEWER = 4;
const MAX_VIEWERS = 500;

const sha = (text: string) => createHash("sha1").update(text).digest("base64url");

export function viewerKey(viewer: Viewer): string {
  if (!viewer) return "public";
  if (viewer.role === "super_admin") return "admin";
  if (viewer.role === "customer") return `customer:${viewer.uid}`;
  return `staff:${[...viewer.storeIds].sort().join(",")}`;
}

export function cachedSnapshot(key: string, revision: number, updatedAt: string): Entry | null {
  const e = entries.get(key);
  return e && e.revision === revision && e.updatedAt === updatedAt ? e : null;
}

/** Remember a decoded snapshot as the copy for this revision (after a read or a successful write). */
export function rememberSnapshot(key: string, revision: number, updatedAt: string, snapshot: SnapshotData): Entry {
  const e: Entry = { revision, updatedAt, snapshot, views: new Map() };
  entries.set(key, e);
  return e;
}

export function forgetSnapshot(key: string) { entries.delete(key); }

export function viewFor(entry: Entry, viewer: Viewer): View {
  const k = viewerKey(viewer);
  let v = entry.views.get(k);
  if (!v) {
    const data = clientView(entry.snapshot, viewer);
    const payload = JSON.stringify(data);
    v = { data, payload, etag: createHash("sha256").update(payload).digest("base64url").slice(0, 32) };
    entry.views.set(k, v);
  }
  return v;
}

/**
 * Change set from the view the device holds (by etag) to the current one, or
 * null when that view is unknown here or the change set would not be smaller.
 */
export function deltaSince(viewer: Viewer, view: View, heldEtag: string | undefined): ViewDelta | null {
  const k = viewerKey(viewer);
  view.index ??= indexView(view.data, sha);
  const list = history.get(k) ?? [];
  if (!list.some((h) => h.etag === view.etag)) {
    list.push({ etag: view.etag, index: view.index });
    while (list.length > HISTORY_PER_VIEWER) list.shift();
    history.delete(k);
    history.set(k, list);
    while (history.size > MAX_VIEWERS) history.delete(history.keys().next().value as string);
  }
  const held = heldEtag ? list.find((h) => h.etag === heldEtag) : undefined;
  if (!held) return null;
  const delta = diffViews(held.index, view.data, view.index);
  const rows = deltaSize(delta);
  const total = [...view.index.rows.values()].reduce((n, m) => n + m.size, 0) + view.index.other.size;
  return rows <= total / 2 ? delta : null;
}
