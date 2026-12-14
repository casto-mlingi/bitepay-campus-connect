/**
 * Change-only downloads.
 *
 * The server remembers a fingerprint (hash per row) of the last few views it
 * sent each viewer. When a device asks with the etag of a view it holds, the
 * server sends only the rows that are new or changed, the ids that left the
 * view, and any non-list fields that changed — instead of the whole store.
 * The device rebuilds the current view from its copy plus this change set.
 */
export type ViewIndex = { rows: Map<string, Map<string, string>>; other: Map<string, string> };
export type ViewDelta = {
  changed: Record<string, unknown[]>;
  removed: Record<string, string[]>;
  set: Record<string, unknown>;
  unset: string[];
};
type Data = Record<string, unknown>;
type Hasher = (text: string) => string;

const keyed = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) && v.every((r) => r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string");

export function indexView(view: Data, hash: Hasher): ViewIndex {
  const rows = new Map<string, Map<string, string>>();
  const other = new Map<string, string>();
  for (const [field, value] of Object.entries(view)) {
    if (keyed(value)) {
      const m = new Map<string, string>();
      for (const r of value) m.set(r.id, hash(JSON.stringify(r)));
      rows.set(field, m);
    } else {
      other.set(field, hash(JSON.stringify(value) ?? "undefined"));
    }
  }
  return { rows, other };
}

export function diffViews(before: ViewIndex, now: Data, nowIndex: ViewIndex): ViewDelta {
  const delta: ViewDelta = { changed: {}, removed: {}, set: {}, unset: [] };
  for (const [field, value] of Object.entries(now)) {
    const oldRows = before.rows.get(field);
    const newRows = nowIndex.rows.get(field);
    if (newRows && oldRows) {
      const changed = (value as { id: string }[]).filter((r) => oldRows.get(r.id) !== newRows.get(r.id));
      if (changed.length) delta.changed[field] = changed;
      const removed = [...oldRows.keys()].filter((id) => !newRows.has(id));
      if (removed.length) delta.removed[field] = removed;
    } else if (before.other.get(field) !== nowIndex.other.get(field) || (newRows && !oldRows)) {
      delta.set[field] = value;
    }
  }
  for (const field of [...before.rows.keys(), ...before.other.keys()]) if (!(field in now)) delta.unset.push(field);
  return delta;
}

/** Device side: the current view = held view + change set. Unchanged rows keep their object identity. */
export function applyViewDelta<T extends Data>(base: T, delta: ViewDelta): T {
  const out: Data = { ...base };
  for (const field of delta.unset) delete out[field];
  for (const [field, value] of Object.entries(delta.set)) out[field] = value;
  const fields = new Set([...Object.keys(delta.changed), ...Object.keys(delta.removed)]);
  for (const field of fields) {
    const current = Array.isArray(out[field]) ? (out[field] as { id: string }[]) : [];
    const removed = new Set(delta.removed[field] ?? []);
    const changed = new Map(((delta.changed[field] ?? []) as { id: string }[]).map((r) => [r.id, r]));
    const next: unknown[] = [];
    for (const r of current) {
      if (removed.has(r.id)) continue;
      const c = changed.get(r.id);
      if (c) { next.push(c); changed.delete(r.id); } else next.push(r);
    }
    for (const r of changed.values()) next.push(r);
    out[field] = next;
  }
  return out as T;
}

export const deltaSize = (d: ViewDelta) =>
  Object.values(d.changed).reduce((n, v) => n + v.length, 0) + Object.values(d.removed).reduce((n, v) => n + v.length, 0) + Object.keys(d.set).length + d.unset.length;
